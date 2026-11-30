import { Alert, Box, Button, Group, Paper, Progress, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconBulb, IconPlayerPlay } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { TFunction } from "i18next";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import CoachFigure from "@/components/coach/CoachFigure";
import { checkEngineOptions, findStockfish } from "@/components/coach/coachGame";
import { enginesAtom } from "@/state/atoms";
import { enginePowerAtom, engineOptions } from "@/utils/enginePower";
import { lineText } from "@/utils/gamesTree";
import { START_FEN } from "./RivalryBoard";
import { useRivalRepertoire } from "./useRivalRepertoire";
import {
  findMistakes,
  overlooked,
  rivalryTips,
  SCAN_DEPTH,
  type ScanMistake,
  scanQueue,
  type Tip,
} from "./rivalryTips";
import {
  otherRival,
  repertoireGaps,
  type RivalGame,
  type RivalId,
  rivalPlayer,
  uciMoves,
} from "./rivalryGames";

// Ergebnisse des Fehler-Checks je Partie (Link -> Fehler), bleiben auf dem Gerät
const rivalryScansAtom = atomWithStorage<Record<string, ScanMistake[]>>("jbl-rivalry-scans", {});
const SCAN_ID = "rivalry_scan";
// So viele Partien prüft ein Klick
const SCAN_BATCH = 20;
// Längere Partien werden nur bis hierhin geprüft
const SCAN_PLIES = 100;
const MAX_STORED = 600;

function tipText(t: TFunction, tip: Tip, me: string, opp: string): string {
  switch (tip.kind) {
    case "record":
      return (
        t("Rivalry.Coach.Tip.record", {
          me,
          opp,
          wins: tip.wins,
          draws: tip.draws,
          losses: tip.losses,
        }) +
        (tip.streak >= 2
          ? ` ${t("Rivalry.Coach.Tip.streakWin", { count: tip.streak })}`
          : tip.streak <= -2
            ? ` ${t("Rivalry.Coach.Tip.streakLoss", { count: -tip.streak, opp })}`
            : "")
      );
    case "favorite":
      return t(`Rivalry.Coach.Tip.favorite.${tip.color}`, {
        opp,
        line: lineText(tip.line, 0, "..."),
        count: tip.count,
        total: tip.total,
      });
    case "gap":
      return t("Rivalry.Coach.Tip.gap", {
        opp,
        line: lineText([...tip.line, tip.san], 0, "..."),
        count: tip.count,
      });
    case "weakLine":
      return t("Rivalry.Coach.Tip.weakLine", {
        opp,
        line: lineText(tip.line, 0, "..."),
        score: tip.score,
        count: tip.games,
      });
    case "oppWeakLine":
      return t("Rivalry.Coach.Tip.oppWeakLine", {
        opp,
        line: lineText(tip.line, 0, "..."),
        share: Math.round((tip.score / tip.games) * 100),
        count: tip.games,
      });
    case "ending":
      return t(`Rivalry.Coach.Tip.ending.${tip.reason}`, {
        opp,
        share: Math.round(tip.share * 100),
      });
    case "overlooks":
      return t(`Rivalry.Coach.Tip.overlooks.${tip.who}`, {
        opp,
        motif: t(`Rivalry.Motif.${tip.motif}`),
        count: tip.count,
        games: tip.games,
      });
  }
}

export default function RivalryCoach({ games, me }: { games: RivalGame[]; me: RivalId }) {
  const { t } = useTranslation();
  const meP = rivalPlayer(me);
  const opp = rivalPlayer(otherRival(me));
  const mine = meP.chesscom.toLowerCase();
  const theirs = opp.chesscom.toLowerCase();
  const white = useRivalRepertoire("white");
  const black = useRivalRepertoire("black");
  const [scans, setScans] = useAtom(rivalryScansAtom);

  const gaps = useMemo(
    () =>
      [
        ...(white ? repertoireGaps(games, mine, theirs, "white", white.index) : []),
        ...(black ? repertoireGaps(games, mine, theirs, "black", black.index) : []),
      ].sort((a, b) => b.count - a.count),
    [games, mine, theirs, white, black],
  );
  const tips = useMemo(
    () => rivalryTips(games, mine, theirs, gaps, scans),
    [games, mine, theirs, gaps, scans],
  );
  const oppOverlooks = useMemo(() => overlooked(scans, theirs), [scans, theirs]);
  const myOverlooks = useMemo(() => overlooked(scans, mine), [scans, mine]);

  return (
    <Stack>
      <Paper withBorder p="md">
        <Group align="flex-start" wrap="nowrap" gap="md">
          <Box style={{ flexShrink: 0 }}>
            <CoachFigure size={90} />
          </Box>
          <Stack gap="xs" style={{ flex: 1 }}>
            <Text fw={700}>{t("Rivalry.Coach.Title", { opp: opp.name })}</Text>
            {tips.length === 0 ? (
              <Text size="sm" c="dimmed">
                {t("Rivalry.Coach.NoTips")}
              </Text>
            ) : (
              tips.map((tip, i) => (
                <Group key={i} gap={8} wrap="nowrap" align="flex-start">
                  <IconBulb size="1rem" style={{ flexShrink: 0, marginTop: 3 }} />
                  <Text size="sm">{tipText(t, tip, meP.name, opp.name)}</Text>
                </Group>
              ))
            )}
          </Stack>
        </Group>
      </Paper>
      <MistakeScan games={games} a={mine} b={theirs} scans={scans} setScans={setScans} />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <OverlookCard
          title={t("Rivalry.Coach.OverlooksOpp", { opp: opp.name })}
          data={oppOverlooks}
        />
        <OverlookCard title={t("Rivalry.Coach.OverlooksMe")} data={myOverlooks} />
      </SimpleGrid>
    </Stack>
  );
}

function OverlookCard({ title, data }: { title: string; data: ReturnType<typeof overlooked> }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...data.motifs.map((m) => m.count));
  return (
    <Paper withBorder p="md">
      <Text fw={600} mb={4}>
        {title}
      </Text>
      {data.mistakes === 0 ? (
        <Text size="sm" c="dimmed">
          {t("Rivalry.Coach.NoScan")}
        </Text>
      ) : (
        <Stack gap={6}>
          <Text size="xs" c="dimmed">
            {t("Rivalry.Coach.ScanSummary", { mistakes: data.mistakes, games: data.games })}
          </Text>
          {data.motifs.map((m) => (
            <div key={m.motif}>
              <Group justify="space-between">
                <Text size="sm">{t(`Rivalry.Motif.${m.motif}`)}</Text>
                <Text size="sm">{m.count}</Text>
              </Group>
              <Progress value={(m.count / max) * 100} size="sm" color="orange" />
            </div>
          ))}
        </Stack>
      )}
    </Paper>
  );
}

function MistakeScan({
  games,
  a,
  b,
  scans,
  setScans,
}: {
  games: RivalGame[];
  a: string;
  b: string;
  scans: Record<string, ScanMistake[]>;
  setScans: (s: Record<string, ScanMistake[]>) => void;
}) {
  const { t } = useTranslation();
  const engines = useAtomValue(enginesAtom);
  const power = useAtomValue(enginePowerAtom);
  const engine = useMemo(() => findStockfish(engines), [engines]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);
  const queue = useMemo(
    () => scanQueue(games, a, b, new Set(Object.keys(scans))),
    [games, a, b, scans],
  );
  const batch = Math.min(queue.length, SCAN_BATCH);

  useEffect(
    () => () => {
      stop.current = true;
      void commands.cancelAnalysis(SCAN_ID);
    },
    [],
  );

  async function run() {
    if (!engine) return;
    stop.current = false;
    setRunning(true);
    setError(null);
    setDone(0);
    const options = checkEngineOptions(engineOptions(engine.settings ?? undefined, power));
    let result = { ...scans };
    try {
      for (const [i, game] of queue.slice(0, SCAN_BATCH).entries()) {
        if (stop.current) break;
        const moves = uciMoves(game.moves.slice(0, SCAN_PLIES));
        const res = await commands.analyzeGame(
          SCAN_ID,
          engine.path,
          { t: "Depth", c: SCAN_DEPTH },
          { fen: START_FEN, moves, annotateNovelties: false, referenceDb: null, reversed: false },
          options,
        );
        if (stop.current) break;
        if (res.status !== "ok") {
          setError(res.error);
          break;
        }
        const short = { ...game, moves: game.moves.slice(0, moves.length) };
        result = { ...result, [game.id]: findMistakes(short, res.data, [a, b]) };
        // Älteste Einträge fallen weg, wenn es zu viele werden
        const keys = Object.keys(result);
        if (keys.length > MAX_STORED)
          for (const k of keys.slice(0, keys.length - MAX_STORED)) delete result[k];
        setScans(result);
        setDone(i + 1);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  }

  return (
    <Paper withBorder p="md">
      <Group justify="space-between" align="flex-start">
        <Box style={{ flex: 1 }}>
          <Text fw={600}>{t("Rivalry.Coach.Scan.Title")}</Text>
          <Text size="sm" c="dimmed">
            {t("Rivalry.Coach.Scan.Desc", { depth: SCAN_DEPTH })}
          </Text>
        </Box>
        {running ? (
          <Button
            variant="default"
            onClick={() => {
              stop.current = true;
              void commands.cancelAnalysis(SCAN_ID);
            }}
          >
            {t("Rivalry.Coach.Scan.Stop")}
          </Button>
        ) : (
          <Button
            leftSection={<IconPlayerPlay size="1rem" />}
            disabled={!engine || batch === 0}
            onClick={() => void run()}
          >
            {batch === 0
              ? t("Rivalry.Coach.Scan.AllDone")
              : t("Rivalry.Coach.Scan.Start", { count: batch })}
          </Button>
        )}
      </Group>
      {!engine && (
        <Alert mt="sm" color="yellow" icon={<IconAlertCircle size="1rem" />}>
          {t("Rivalry.Coach.Scan.NoEngine")}
        </Alert>
      )}
      {running && (
        <Stack gap={4} mt="sm">
          <Progress value={(done / Math.max(1, batch)) * 100} animated />
          <Text size="xs" c="dimmed">
            {t("Rivalry.Coach.Scan.Progress", { done, total: batch })}
          </Text>
        </Stack>
      )}
      {!running && queue.length > batch && (
        <Text size="xs" c="dimmed" mt="xs">
          {t("Rivalry.Coach.Scan.More", { count: queue.length - batch })}
        </Text>
      )}
      {error && (
        <Alert mt="sm" color="red" icon={<IconAlertCircle size="1rem" />}>
          {error}
        </Alert>
      )}
    </Paper>
  );
}
