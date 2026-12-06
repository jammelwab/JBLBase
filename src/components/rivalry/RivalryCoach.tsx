import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Collapse,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconArrowLeft,
  IconArrowRight,
  IconBulb,
  IconCheck,
  IconLock,
  IconPlayerPlay,
  IconTarget,
} from "@tabler/icons-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import type { TFunction } from "i18next";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import CoachFigure from "@/components/coach/CoachFigure";
import { checkEngineOptions, findStockfish } from "@/components/coach/coachGame";
import { coachXpAtom, today } from "@/components/coach/coachState";
import { enginesAtom } from "@/state/atoms";
import { enginePowerAtom, engineOptions } from "@/utils/enginePower";
import { lineText } from "@/utils/gamesTree";
import { START_FEN } from "./RivalryBoard";
import { useRivalRepertoire } from "./useRivalRepertoire";
import { isUnlocked, RIVALRY_UNLOCKS, type RivalryFeature } from "./rivalryStats";
import { Unlockable, useRivalryLevel } from "./RivalryStatsView";
import SurpriseCard from "./RivalrySurpriseCard";
import ChallengeCard from "./RivalryChallengeCard";
import {
  findMistakes,
  overlooked,
  PREP_XP,
  prepTarget,
  rivalryTips,
  SCAN_DEPTH,
  type ScanMistake,
  scanQueue,
  type Tip,
  walkthroughSteps,
} from "./rivalryTips";
import {
  rivalryPlayersAtom,
  rivalryPrepTargetAtom,
  rivalryScanFailedAtom,
  rivalryScansAtom,
  rivalryPrepXpDayAtom,
  rivalryTabAtom,
  rivalryWalkStepAtom,
} from "./rivalryStore";
import {
  otherRival,
  repertoireGaps,
  type RivalGame,
  type RivalId,
  rivalPlayer,
  uciMoves,
} from "./rivalryGames";

const SCAN_ID = "rivalry_scan";
// So viele Partien prüft ein Klick
const SCAN_BATCH = 20;
// Längere Partien werden nur bis hierhin geprüft
const SCAN_PLIES = 100;
// Seit 1.2.51 in einer Datei statt im Browser-Speicher, daher mehr Platz
const MAX_STORED = 2000;

function tipText(t: TFunction, tip: Tip, me: string, opp: string): string {
  switch (tip.kind) {
    case "record":
      return (
        // Der Führende steht immer vorne (1.2.58): „11 : 5 für Aaron“, nie „5 : 11 für Ben“
        (tip.wins === tip.losses
          ? t("Rivalry.Coach.Tip.recordEven", { score: tip.wins, draws: tip.draws })
          : t("Rivalry.Coach.Tip.record", {
              leader: tip.wins > tip.losses ? me : opp,
              high: Math.max(tip.wins, tip.losses),
              low: Math.min(tip.wins, tip.losses),
              draws: tip.draws,
            })) +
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
  const players = useAtomValue(rivalryPlayersAtom);
  const meP = rivalPlayer(players, me);
  const opp = rivalPlayer(players, otherRival(me));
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
      <Box data-tour="riv-coach-tips">
        <Walkthrough tips={tips} me={meP.name} opp={opp.name} />
      </Box>
      <Box data-tour="riv-coach-unlocks">
        <UnlockList />
      </Box>
      <Box data-tour="riv-challenge">
        <Unlockable feature="challenge">
          <ChallengeCard me={meP} opp={opp} />
        </Unlockable>
      </Box>
      <Box data-tour="riv-surprise">
        <Unlockable feature="surprise">
          <SurpriseCard games={games} opp={opp} />
        </Unlockable>
      </Box>
      <Box data-tour="riv-mistakes">
        <MistakeScan games={games} a={mine} b={theirs} scans={scans} setScans={setScans} />
      </Box>
      <SimpleGrid cols={{ base: 1, sm: 2 }} data-tour="riv-overlooks">
        <OverlookCard
          title={t("Rivalry.Coach.OverlooksOpp", { opp: opp.name })}
          data={oppOverlooks}
        />
        <OverlookCard title={t("Rivalry.Coach.OverlooksMe")} data={myOverlooks} />
      </SimpleGrid>
    </Stack>
  );
}

/**
 * Geführte Vorbereitung: der Coach zeigt einen Tipp nach dem anderen, mit
 * „Zeig mir das“ auf dem Brett. Am Ende gibt es einmal am Tag XP. Die ganze
 * Liste bleibt über „Alle Tipps“ erreichbar.
 */
function Walkthrough({ tips, me, opp }: { tips: Tip[]; me: string; opp: string }) {
  const { t } = useTranslation();
  const steps = useMemo(() => walkthroughSteps(tips), [tips]);
  // -1: Start, steps.length: geschafft. Bleibt je Rivalität gespeichert, damit
  // „Zeig mir das“ und der Weg zurück nicht wieder bei Schritt 1 beginnen.
  const [stepByRival, setStepByRival] = useAtom(rivalryWalkStepAtom);
  const walkKey = `${me}|${opp}`;
  const saved = stepByRival[walkKey] ?? -1;
  const step = Math.min(Math.max(saved, -1), steps.length);
  const setStep = (next: number) => setStepByRival((m) => ({ ...m, [walkKey]: next }));
  const [showAll, setShowAll] = useState(false);
  const [xp, setXp] = useAtom(coachXpAtom);
  const [xpDay, setXpDay] = useAtom(rivalryPrepXpDayAtom);
  const [earned, setEarned] = useState(false);
  const setTab = useSetAtom(rivalryTabAtom);
  const setTarget = useSetAtom(rivalryPrepTargetAtom);
  const current = step >= 0 && step < steps.length ? steps[step] : null;
  const target = current ? prepTarget(current) : null;

  function show(to: NonNullable<ReturnType<typeof prepTarget>>) {
    setTarget(to);
    setTab("prepare");
  }

  function finish() {
    setStep(steps.length);
    if (xpDay !== today()) {
      setXp(xp + PREP_XP);
      setXpDay(today());
      setEarned(true);
    } else setEarned(false);
  }

  let say: string;
  if (tips.length === 0) say = t("Rivalry.Coach.NoTips");
  else if (step < 0) say = t("Rivalry.Coach.Walk.Intro", { opp, count: steps.length });
  else if (current) say = tipText(t, current, me, opp);
  else
    say = earned
      ? t("Rivalry.Coach.Walk.DoneXp", { opp, xp: PREP_XP })
      : t("Rivalry.Coach.Walk.Done", { opp });

  return (
    <Paper withBorder p="md">
      <Group align="flex-start" wrap="nowrap" gap="md">
        <Box style={{ flexShrink: 0 }}>
          <CoachFigure size={90} />
        </Box>
        <Stack gap="sm" style={{ flex: 1 }}>
          <Group justify="space-between" wrap="nowrap">
            <Text fw={700}>
              {current
                ? t(`Rivalry.Coach.Step.${current.kind}`, { opp })
                : t("Rivalry.Coach.Title", { opp })}
            </Text>
            {current && (
              <Badge variant="light" tt="none">
                {t("Rivalry.Coach.Walk.Step", { step: step + 1, total: steps.length })}
              </Badge>
            )}
          </Group>
          {current && <Progress value={((step + 1) / steps.length) * 100} size="xs" />}
          <Text size="sm">{say}</Text>
          {steps.length > 0 && (
            <Group gap="xs">
              {step < 0 && (
                <Button
                  size="xs"
                  leftSection={<IconPlayerPlay size="0.9rem" />}
                  onClick={() => setStep(0)}
                >
                  {t("Rivalry.Coach.Walk.Start")}
                </Button>
              )}
              {current && (
                <>
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<IconArrowLeft size="0.9rem" />}
                    onClick={() => setStep(step - 1)}
                    disabled={step === 0}
                  >
                    {t("Rivalry.Coach.Walk.Back")}
                  </Button>
                  {target && (
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<IconTarget size="0.9rem" />}
                      onClick={() => show(target)}
                    >
                      {t("Rivalry.Coach.Walk.Show")}
                    </Button>
                  )}
                  {step < steps.length - 1 ? (
                    <Button
                      size="xs"
                      rightSection={<IconArrowRight size="0.9rem" />}
                      onClick={() => setStep(step + 1)}
                    >
                      {t("Rivalry.Coach.Walk.Next")}
                    </Button>
                  ) : (
                    <Button size="xs" leftSection={<IconCheck size="0.9rem" />} onClick={finish}>
                      {t("Rivalry.Coach.Walk.Finish")}
                    </Button>
                  )}
                </>
              )}
              {step >= steps.length && (
                <Button size="xs" variant="default" onClick={() => setStep(0)}>
                  {t("Rivalry.Coach.Walk.Again")}
                </Button>
              )}
            </Group>
          )}
          {tips.length > 0 && (
            <>
              <Anchor size="xs" c="dimmed" onClick={() => setShowAll(!showAll)}>
                {showAll
                  ? t("Rivalry.Coach.Walk.HideAll")
                  : t("Rivalry.Coach.Walk.ShowAll", { count: tips.length })}
              </Anchor>
              <Collapse expanded={showAll}>
                <Stack gap={6}>
                  {tips.map((tip, i) => {
                    const to = prepTarget(tip);
                    return (
                      <Group key={i} gap={8} wrap="nowrap" align="flex-start">
                        <IconBulb size="1rem" style={{ flexShrink: 0, marginTop: 3 }} />
                        <Text size="sm">
                          {tipText(t, tip, me, opp)}
                          {to && (
                            <>
                              {" "}
                              <Anchor size="sm" onClick={() => show(to)}>
                                {t("Rivalry.Coach.Walk.Show")}
                              </Anchor>
                            </>
                          )}
                        </Text>
                      </Group>
                    );
                  })}
                </Stack>
              </Collapse>
            </>
          )}
        </Stack>
      </Group>
    </Paper>
  );
}

// Was der Rivalitäts-Coach schon kann, nach Coach-Level (1.2.50)
const BUILT: RivalryFeature[] = [
  "prep",
  "stats",
  "review",
  "blindSpots",
  "challenge",
  "bot",
  "surprise",
];

function UnlockList() {
  const { t } = useTranslation();
  const { level, admin } = useRivalryLevel();
  return (
    <Paper withBorder p="md">
      <Text fw={600} mb={4}>
        {t("Rivalry.Unlock.Title", { level })}
      </Text>
      <Stack gap={4}>
        {BUILT.map((f) => {
          const open = isUnlocked(f, level, admin);
          return (
            <Group key={f} gap="xs" wrap="nowrap">
              {open ? (
                <IconCheck size="1rem" color="var(--mantine-color-teal-6)" />
              ) : (
                <IconLock size="1rem" />
              )}
              <Text size="sm" c={open ? undefined : "dimmed"}>
                {t(`Rivalry.Unlock.${f}`)}
              </Text>
              {!open && (
                <Badge size="xs" variant="light" tt="none">
                  {t("Rivalry.Unlock.From", { level: RIVALRY_UNLOCKS[f] })}
                </Badge>
              )}
            </Group>
          );
        })}
      </Stack>
    </Paper>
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
  const [skipped, setSkipped] = useState(0);
  const [failed, setFailed] = useAtom(rivalryScanFailedAtom);
  const stop = useRef(false);
  const queue = useMemo(
    () => scanQueue(games, a, b, new Set([...Object.keys(scans), ...Object.keys(failed)])),
    [games, a, b, scans, failed],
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
    setSkipped(0);
    const options = checkEngineOptions(engineOptions(engine.settings ?? undefined, power));
    let result = { ...scans };
    let failedNow = { ...failed };
    let skips = 0;
    let lastError: string | null = null;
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
          // Eine Partie, die die Engine nicht schafft, merken und weitermachen,
          // statt den ganzen Check anzuhalten (sie käme sonst jedes Mal zuerst)
          skips++;
          lastError = res.error;
          failedNow = { ...failedNow, [game.id]: Date.now() };
          setFailed(failedNow);
          setSkipped(skips);
          setDone(i + 1);
          continue;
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
      // Ging gar nichts, liegt es eher an der Engine als an den Partien
      // (dann nichts als kaputt merken, damit es beim nächsten Mal wieder versucht wird)
      if (skips > 0 && skips === Math.min(queue.length, SCAN_BATCH)) {
        setFailed(failed);
        setError(lastError);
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
      {!running && skipped > 0 && !error && (
        <Text size="xs" c="dimmed" mt="xs">
          {t("Rivalry.Coach.Scan.Skipped", { count: skipped })}
        </Text>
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
