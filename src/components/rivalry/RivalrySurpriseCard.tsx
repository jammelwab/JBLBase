import { Alert, Button, Group, Loader, Paper, SegmentedControl, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconGift, IconTarget } from "@tabler/icons-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { checkEngineOptions, findStockfish } from "@/components/coach/coachGame";
import { isoWeek } from "@/components/coach/coachProgress";
import { today } from "@/components/coach/coachState";
import { enginesAtom } from "@/state/atoms";
import { enginePowerAtom, engineOptions } from "@/utils/enginePower";
import { lineText } from "@/utils/gamesTree";
import { getWinChance, normalizeScore } from "@/utils/score";
import type { RivalGame, RivalPlayer } from "./rivalryGames";
import { moveLabel } from "./rivalryStats";
import { rivalryPrepTargetAtom, rivalryTabAtom } from "./rivalryStore";
import {
  chooseSurprise,
  type EngineChoice,
  legalMoves,
  type Surprise,
  surpriseSpots,
  weeklySpot,
} from "./rivalrySurprise";

// Gefundene Überraschungen je Woche, Rivale und Farbe (null: keine gefunden)
// 1.2.57: neuer Schlüssel, die alten Funde lagen oft abseits der echten Linien des Rivalen
const surprisesAtom = atomWithStorage<Record<string, Surprise | null>>(
  "jbl-rivalry-surprise-2",
  {},
);
const SURPRISE_ID = "rivalry_surprise";
// Jeder mögliche Zug wird einzeln bewertet (die Engine-Analyse liefert nur
// zwei Linien je Stellung). 1.2.57: tiefer gerechnet (vorher 14), die Suche
// darf etwas länger dauern
const SURPRISE_DEPTH = 18;
// So viele Stellungen probiert die Suche höchstens (vorher 3)
const TRIES = 5;

// Die Halbzüge des Rivalen in der Zugfolge: man selbst ist am Ende am Zug,
// also gehört ihm jeder zweite Halbzug rückwärts vom letzten
function rivalPlies(line: readonly string[]): number[] {
  return line.map((_, i) => i).filter((i) => (line.length - i) % 2 === 1);
}

/** Überraschung der Woche (1.2.51): ein seltener, aber guter Zug gegen den Rivalen. */
export default function SurpriseCard({ games, opp }: { games: RivalGame[]; opp: RivalPlayer }) {
  const { t } = useTranslation();
  const [color, setColor] = useState<"white" | "black">("white");
  const [found, setFound] = useAtom(surprisesAtom);
  const engines = useAtomValue(enginesAtom);
  const power = useAtomValue(enginePowerAtom);
  const engine = useMemo(() => findStockfish(engines), [engines]);
  const setTab = useSetAtom(rivalryTabAtom);
  const setTarget = useSetAtom(rivalryPrepTargetAtom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const week = isoWeek(today());
  const rival = opp.chesscom.toLowerCase();
  const key = `${week}|${rival}|${color}`;
  const spots = useMemo(() => surpriseSpots(games, rival, color), [games, rival, color]);
  const surprise = found[key];

  async function search() {
    if (!engine || spots.length === 0) return;
    setBusy(true);
    setError(null);
    const first = spots.indexOf(weeklySpot(spots, week)!);
    const options = checkEngineOptions(engineOptions(engine.settings ?? undefined, power));
    let result: Surprise | null = null;
    try {
      for (let i = 0; i < Math.min(TRIES, spots.length) && !result; i++) {
        const spot = spots[(first + i) % spots.length];
        const choices: EngineChoice[] = [];
        for (const { uci, san } of legalMoves(spot.fen)) {
          const res = await commands.analyzeGame(
            SURPRISE_ID,
            engine.path,
            { t: "Depth", c: SURPRISE_DEPTH },
            {
              fen: spot.fen,
              moves: [uci],
              annotateNovelties: false,
              referenceDb: null,
              reversed: false,
            },
            options,
          );
          if (res.status !== "ok") {
            setError(res.error);
            return;
          }
          // Bewertung der Stellung nach dem Zug (aus Sicht von Weiß)
          const after = res.data[1]?.best[0];
          if (after)
            choices.push({
              san,
              winChance: getWinChance(normalizeScore(after.score.value, color)),
            });
        }
        choices.sort((x, y) => y.winChance - x.winChance);
        result = chooseSurprise(spot, choices, week);
      }
      setFound({ ...found, [key]: result });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Paper withBorder p="md">
      <Group justify="space-between" mb={4}>
        <Group gap="xs">
          <IconGift size="1.1rem" />
          <Text fw={600}>{t("Rivalry.Surprise.Title", { name: opp.name })}</Text>
        </Group>
        <SegmentedControl
          size="xs"
          value={color}
          onChange={(v) => setColor(v as "white" | "black")}
          data={[
            { value: "white", label: t("Rivalry.Color.white") },
            { value: "black", label: t("Rivalry.Color.black") },
          ]}
        />
      </Group>
      {!engine ? (
        <Alert color="yellow" icon={<IconAlertCircle size="1rem" />}>
          {t("Rivalry.Coach.Scan.NoEngine")}
        </Alert>
      ) : spots.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("Rivalry.Surprise.NoGames", { name: opp.name })}
        </Text>
      ) : busy ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm" c="dimmed">
            {t("Rivalry.Surprise.Searching")}
          </Text>
        </Group>
      ) : surprise === undefined ? (
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            {t("Rivalry.Surprise.Desc", { name: opp.name })}
          </Text>
          <Button size="xs" leftSection={<IconGift size="0.9rem" />} onClick={() => void search()}>
            {t("Rivalry.Surprise.Find")}
          </Button>
        </Group>
      ) : surprise === null ? (
        <Text size="sm" c="dimmed">
          {t("Rivalry.Surprise.None", { name: opp.name })}
        </Text>
      ) : (
        <Group justify="space-between" align="flex-end" wrap="nowrap">
          <Stack gap={4}>
            <Text size="sm">
              {t("Rivalry.Surprise.Text", {
                name: opp.name,
                line: lineText(surprise.line, 0, "..."),
                move: moveLabel(surprise.line.length, surprise.san),
                count: surprise.count,
                seen: surprise.seen,
                usual: surprise.usual ? moveLabel(surprise.line.length, surprise.usual) : "?",
                usualSeen: surprise.usualSeen,
                win: surprise.winChance,
                best: surprise.bestWinChance,
              })}
            </Text>
            <Text size="sm" ff="monospace">
              {t("Rivalry.Surprise.Line", {
                line: `${lineText(surprise.line, 0, "...")} ${moveLabel(surprise.line.length, surprise.san)}!?`,
              })}
            </Text>
            {surprise.shares.length > 0 && (
              <Text size="xs" c="dimmed">
                {t("Rivalry.Surprise.RivalMoves", {
                  name: opp.name,
                  moves: rivalPlies(surprise.line)
                    .map(
                      (ply, i) =>
                        `${moveLabel(ply, surprise.line[ply])} (${Math.round((surprise.shares[i] ?? 0) * 100)} %)`,
                    )
                    .join(", "),
                })}
              </Text>
            )}
          </Stack>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconTarget size="0.9rem" />}
            onClick={() => {
              setTarget({ color, line: [...surprise.line, surprise.san] });
              setTab("prepare");
            }}
          >
            {t("Rivalry.Coach.Walk.Show")}
          </Button>
        </Group>
      )}
      {error && (
        <Alert mt="sm" color="red" icon={<IconAlertCircle size="1rem" />}>
          {error}
        </Alert>
      )}
    </Paper>
  );
}
