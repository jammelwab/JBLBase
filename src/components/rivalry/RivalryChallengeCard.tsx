import type { Key } from "@lichess-org/chessground/types";
import { Alert, Badge, Button, Group, Modal, Paper, Progress, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconFlame, IconTrophy } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { Chessground } from "@/chessground/Chessground";
import { isoWeek } from "@/components/coach/coachProgress";
import { coachXpAtom, today } from "@/components/coach/coachState";
import { selectedPuzzleDbAtom } from "@/state/atoms";
import { cloudFirestoreLive } from "@/utils/cloud/auth";
import {
  getOrCreateChallenge,
  listenChallenge,
  readChallenge,
  saveChallengeResult,
} from "@/utils/cloud/challengeCloud";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import { boardMoves } from "@/utils/gamesTree";
import { getPuzzleDatabases } from "@/utils/puzzles";
import {
  boardUci,
  CHALLENGE_SIZE,
  CHALLENGE_XP,
  type Challenge,
  type ChallengePuzzle,
  challengeId,
  checkPuzzleMove,
  ladderRating,
  type PuzzleState,
  sanOf,
  standings,
  startPuzzle,
} from "./rivalryChallenge";
import type { RivalPlayer } from "./rivalryGames";
import { ScalableBoardBox, useScaledBoardSize } from "../boards/BoardResize";

/** Woche vor `day` (YYYY-MM-DD) als ISO-Woche. */
function lastWeek(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  return isoWeek(d.toISOString().slice(0, 10));
}

/** Die Leiter aus der eigenen Puzzle-Datenbank: jede Stufe etwas schwerer. */
async function makeLadder(db: string): Promise<ChallengePuzzle[]> {
  const out: ChallengePuzzle[] = [];
  for (let i = 0; i < CHALLENGE_SIZE; i++) {
    const r = ladderRating(i);
    let res = await commands.getPuzzle(db, r - 40, r + 40, null);
    if (res.status !== "ok") res = await commands.getPuzzle(db, r - 150, r + 150, null);
    if (res.status !== "ok") break;
    out.push({ fen: res.data.fen, moves: res.data.moves, rating: res.data.rating });
  }
  return out;
}

/**
 * Wochen-Challenge (1.2.51): beide bekommen dieselben Puzzles, immer schwerer.
 * Ein Fehler beendet den Lauf, wer weiter kommt, gewinnt die Woche.
 */
export default function ChallengeCard({ me, opp }: { me: RivalPlayer; opp: RivalPlayer }) {
  const { t } = useTranslation();
  const account = useAtomValue(cloudAccountAtom);
  const selectedDb = useAtomValue(selectedPuzzleDbAtom);
  const day = today();
  const week = isoWeek(day);
  const id = challengeId(week, me.chesscom, opp.chesscom);
  const prevId = challengeId(lastWeek(day), me.chesscom, opp.chesscom);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [previous, setPrevious] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // Mithören, sobald es die Challenge gibt (der Rivale spielt vielleicht gerade)
  useEffect(() => {
    if (!account) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void cloudFirestoreLive().then((lf) => {
      if (cancelled) return;
      stop = listenChallenge(lf, id, (c) => c && setChallenge(c));
      void readChallenge(lf, prevId)
        .then((c) => !cancelled && setPrevious(c))
        .catch(() => {});
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [account, id, prevId]);

  async function open() {
    setLoading(true);
    setError(null);
    try {
      const lf = await cloudFirestoreLive();
      const c = await getOrCreateChallenge(lf, id, async () => {
        const db = selectedDb ?? (await getPuzzleDatabases())[0]?.path;
        if (!db) throw new Error(t("Rivalry.Challenge.NoPuzzleDb"));
        return makeLadder(db);
      });
      if (!c) throw new Error(t("Rivalry.Challenge.NoPuzzleDb"));
      setChallenge(c);
      setRunning(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  if (!account)
    return (
      <Paper withBorder p="md">
        <Text fw={600}>{t("Rivalry.Challenge.Title")}</Text>
        <Text size="sm" c="dimmed">
          {t("Rivalry.Challenge.SignIn")}
        </Text>
      </Paper>
    );

  const mine = challenge?.results[account.uid];
  const table = challenge ? standings(challenge) : [];
  const prevTable = previous ? standings(previous) : [];

  return (
    <Paper withBorder p="md">
      <Group justify="space-between" mb={4}>
        <Group gap="xs">
          <IconFlame size="1.1rem" />
          <Text fw={600}>{t("Rivalry.Challenge.Title")}</Text>
        </Group>
        {mine?.done ? (
          <Badge variant="light" tt="none">
            {t("Rivalry.Challenge.YourResult", { count: mine.reached })}
          </Badge>
        ) : (
          <Button size="xs" color="orange" loading={loading} onClick={() => void open()}>
            {mine ? t("Rivalry.Challenge.Continue") : t("Rivalry.Challenge.Start")}
          </Button>
        )}
      </Group>
      <Text size="sm" c="dimmed" mb="xs">
        {t("Rivalry.Challenge.Desc", { opp: opp.name, size: CHALLENGE_SIZE, xp: CHALLENGE_XP })}
      </Text>
      {table.length > 0 && (
        <Stack gap={2}>
          {table.map((r, i) => (
            <Group key={r.uid} gap="xs">
              {i === 0 && r.reached > 0 && (
                <IconTrophy size="0.9rem" color="var(--mantine-color-yellow-6)" />
              )}
              <Text size="sm">
                {t("Rivalry.Challenge.Row", { name: r.name, count: r.reached })}
                {!r.done && ` ${t("Rivalry.Challenge.Running")}`}
              </Text>
            </Group>
          ))}
        </Stack>
      )}
      {prevTable.length > 0 && (
        <Text size="xs" c="dimmed" mt={6}>
          {t("Rivalry.Challenge.LastWeek", {
            result: prevTable.map((r) => `${r.name} ${r.reached}`).join(" : "),
          })}
        </Text>
      )}
      {error && (
        <Alert mt="sm" color="red" icon={<IconAlertCircle size="1rem" />}>
          {error}
        </Alert>
      )}
      {challenge && running && (
        <ChallengeRun
          challenge={challenge}
          start={mine?.reached ?? 0}
          name={me.name}
          uid={account.uid}
          onClose={() => setRunning(false)}
        />
      )}
    </Paper>
  );
}

export function ChallengeRun({
  challenge,
  start,
  name,
  uid,
  onClose,
}: {
  challenge: Challenge;
  start: number;
  name: string;
  uid: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [xp, setXp] = useAtom(coachXpAtom);
  const { size: boardSize } = useScaledBoardSize("rivalryChallenge", 440, 260);
  const [index, setIndex] = useState(start);
  const puzzle = challenge.puzzles[index] as ChallengePuzzle | undefined;
  const [state, setState] = useState<PuzzleState | null>(() =>
    puzzle ? startPuzzle(puzzle) : null,
  );
  const [result, setResult] = useState<"wrong" | "finished" | null>(puzzle ? null : "finished");
  const [solution, setSolution] = useState<string | null>(null);
  const { turn, dests } = useMemo(
    () => (state ? boardMoves(state.fen) : { turn: "white" as const, dests: new Map() }),
    [state],
  );

  // Der Start zählt schon: wer die Aufgaben gesehen hat, kann nicht neu anfangen
  useEffect(() => {
    void cloudFirestoreLive().then((lf) =>
      saveChallengeResult(lf, challenge.id, uid, name, start, false).catch(() => {}),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(reached: number, done: boolean) {
    const lf = await cloudFirestoreLive();
    await saveChallengeResult(lf, challenge.id, uid, name, reached, done).catch(() => {});
  }

  function onMove(orig: string, dest: string) {
    if (!puzzle || !state || result) return;
    const expected = puzzle.moves.split(" ")[state.step];
    const piece = state.fen.split(" ")[0];
    const pawnToLast = isPawnToLast(piece, orig, dest);
    const uci = boardUci(orig, dest, expected, pawnToLast);
    const check = checkPuzzleMove(puzzle, state, uci);
    if (check.kind === "wrong") {
      setSolution(sanOf(state.fen, expected) ?? expected);
      setResult("wrong");
      void save(index, true);
      return;
    }
    if (check.kind === "continue") {
      setState(check.state);
      return;
    }
    // Gelöst: XP, Stand speichern, nächste Stufe
    setXp(xp + CHALLENGE_XP);
    const next = index + 1;
    const nextPuzzle = challenge.puzzles[next];
    void save(next, !nextPuzzle);
    if (!nextPuzzle) {
      setIndex(next);
      setResult("finished");
      return;
    }
    setIndex(next);
    setState(startPuzzle(nextPuzzle));
  }

  return (
    <Modal opened onClose={onClose} title={t("Rivalry.Challenge.Title")} size="auto">
      <Stack gap="xs" w={boardSize}>
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            {t("Rivalry.Challenge.Step", {
              step: Math.min(index + 1, challenge.puzzles.length),
              total: challenge.puzzles.length,
            })}
          </Text>
          {puzzle && (
            <Badge variant="light" tt="none">
              {t("Rivalry.Challenge.Rating", { rating: puzzle.rating })}
            </Badge>
          )}
        </Group>
        <Progress value={(index / challenge.puzzles.length) * 100} size="sm" color="orange" />
        {state && !result && (
          <>
            <Text size="sm" c="dimmed">
              {t(`Rivalry.Challenge.ToMove.${turn}`)}
            </Text>
            <ScalableBoardBox view="rivalryChallenge" base={440} reserve={260}>
              <Chessground
                coordinates
                fen={state.fen}
                orientation={turn}
                turnColor={turn}
                lastMove={
                  state.lastMove
                    ? ([state.lastMove.slice(0, 2), state.lastMove.slice(2, 4)] as Key[])
                    : undefined
                }
                movable={{
                  free: false,
                  color: turn,
                  dests: dests as never,
                  showDests: true,
                  events: { after: (orig, dest) => onMove(orig, dest) },
                }}
              />
            </ScalableBoardBox>
          </>
        )}
        {result === "wrong" && (
          <Alert color="red" title={t("Rivalry.Challenge.WrongTitle")}>
            {t("Rivalry.Challenge.Wrong", { count: index, solution: solution ?? "?" })}
          </Alert>
        )}
        {result === "finished" && (
          <Alert color="teal" title={t("Rivalry.Challenge.AllTitle")}>
            {t("Rivalry.Challenge.All", { count: challenge.puzzles.length })}
          </Alert>
        )}
        {result && (
          <Button onClick={onClose} variant="default">
            {t("Rivalry.Challenge.Close")}
          </Button>
        )}
      </Stack>
    </Modal>
  );
}

/** Zieht ein Bauer auf die letzte Reihe? (Brett aus dem FEN-Feldteil) */
function isPawnToLast(board: string, orig: string, dest: string): boolean {
  if (dest[1] !== "8" && dest[1] !== "1") return false;
  const rows = board.split("/");
  const row = rows[8 - Number(orig[1])];
  let file = 0;
  for (const c of row) {
    if (/\d/.test(c)) file += Number(c);
    else {
      if (file === orig.charCodeAt(0) - 97) return c === "P" || c === "p";
      file++;
    }
  }
  return false;
}
