import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Chip,
  Group,
  Loader,
  Paper,
  Progress,
  ScrollArea,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import type { Key } from "@lichess-org/chessground/types";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import {
  IconBolt,
  IconBook2,
  IconChess,
  IconExternalLink,
  IconFlame,
  IconLock,
  IconRefresh,
  IconSchool,
  IconTelescope,
} from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { Chessground } from "@/chessground/Chessground";
import { ScalableBoardBox } from "@/components/boards/BoardResize";
import { checkEngineOptions, findStockfish } from "@/components/coach/coachGame";
import { findLichessPlayer } from "@/components/coach/coachOpeningReference";
import { allOpenings } from "@/components/coach/coachOpenings";
import { uciMoves } from "@/components/rivalry/rivalryGames";
import { enginesAtom } from "@/state/atoms";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import { can } from "@/utils/cloud/permissions";
import { enginePowerAtom, engineOptions } from "@/utils/enginePower";
import { boardMoves, sanToSquares, squaresToSan } from "@/utils/gamesTree";
import { fetchIdolGames, type IdolGame, idolAccountAtom, idolGamesAtom } from "./idolGames";
import {
  HORIZON,
  IDOLS,
  type Idol,
  type IdolId,
  type IdolOpening,
  openingMoves,
  openingOfTheWeek,
} from "./idolsData";
import {
  addMoments,
  EMPTY_SCAN,
  findMoments,
  type IdolMoment,
  isAnswer,
  MOMENT_KINDS,
  type MomentKind,
  scanQueue,
  TACTIC_DEPTH,
  TACTIC_PLIES,
  idolScanAtom,
} from "./idolTactics";
import { VERDICT_COLORS, verdictKey } from "./idolVerdict";
import { useLearnWithCoach, useOpenOnBoard, useVerdict } from "./useIdolActions";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const SCAN_ID = "idol_scan";
const SCAN_BATCH = 10;

type View = IdolId | "horizon";

/** Gambit-Ecke (1.2.65): private Seite mit den Schach-Idolen, nur mit dem Recht "idols". */
export default function IdolsPage() {
  const { t } = useTranslation();
  const account = useAtomValue(cloudAccountAtom);
  const [view, setView] = useState<View>("rosen");
  if (!can(account, "idols"))
    return (
      <Box p="md">
        <Alert icon={<IconLock size="1rem" />} color="gray">
          {t("Idols.NoAccess")}
        </Alert>
      </Box>
    );
  return (
    <ScrollArea h="100%" px="md" py="sm">
      <Stack maw={1200} mx="auto" gap="md">
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <div>
            <Title order={2}>
              <Group gap={8}>
                <IconFlame size={28} color="var(--mantine-color-orange-6)" />
                {t("Idols.Title")}
              </Group>
            </Title>
            <Text c="dimmed" size="sm">
              {t("Idols.Subtitle")}
            </Text>
          </div>
          <SegmentedControl
            value={view}
            onChange={(v) => setView(v as View)}
            data={[
              ...IDOLS.map((i) => ({ value: i.id, label: i.name })),
              { value: "horizon", label: t("Idols.Horizon.Tab") },
            ]}
          />
        </Group>
        {view === "horizon" ? (
          <HorizonView />
        ) : (
          <IdolView key={view} idol={IDOLS.find((i) => i.id === view) ?? IDOLS[0]} />
        )}
      </Stack>
    </ScrollArea>
  );
}

// ---------- Ein Idol ----------

function useIdolAccount(idol: Idol): string | null {
  const accounts = useAtomValue(idolAccountAtom);
  return idol.lichess ?? accounts[idol.id] ?? null;
}

function IdolView({ idol }: { idol: Idol }) {
  const { t } = useTranslation();
  const account = useIdolAccount(idol);
  const [all, setAll] = useAtom(idolGamesAtom);
  const state = all[idol.id] && all[idol.id]?.account === account ? all[idol.id] : undefined;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!account) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchIdolGames(account, idol.openings);
      setAll((prev) => ({ ...prev, [idol.id]: next }));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack gap="md">
      <IdolHeader idol={idol} account={account} />
      <Paper withBorder p="md">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <div>
            <Text fw={600}>{t("Idols.Games.Title")}</Text>
            <Text size="sm" c="dimmed">
              {account
                ? state
                  ? t("Idols.Games.Loaded", {
                      seen: state.seen.white + state.seen.black,
                      kept: state.games.length,
                      date: new Date(state.fetched).toLocaleDateString(),
                    })
                  : t("Idols.Games.NotLoaded", { account })
                : t("Idols.Games.NoAccount", { name: idol.name })}
            </Text>
          </div>
          {account && (
            <Button
              leftSection={loading ? <Loader size={14} /> : <IconRefresh size={16} />}
              variant="light"
              color="orange"
              disabled={loading}
              onClick={() => void load()}
            >
              {state ? t("Idols.Games.Reload") : t("Idols.Games.Load")}
            </Button>
          )}
        </Group>
        {error && (
          <Text size="sm" c="red" mt="xs">
            {t("Idols.Games.Failed")}
          </Text>
        )}
      </Paper>
      <OpeningsSection idol={idol} account={account} counts={state?.counts} seen={state?.seen} />
      {state && state.topGambits.length > 0 && (
        <TopGambits idol={idol} account={account} list={state.topGambits} />
      )}
      {state && <GamesList games={state.games} />}
      {state && <TacticsSection idol={idol} games={state.games} />}
    </Stack>
  );
}

function IdolHeader({ idol, account }: { idol: Idol; account: string | null }) {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useAtom(idolAccountAtom);
  const [name, setName] = useState("");
  const [check, setCheck] = useState<"idle" | "checking" | "missing" | "failed">("idle");

  const save = async () => {
    setCheck("checking");
    try {
      const player = await findLichessPlayer(name);
      if (!player) {
        setCheck("missing");
        return;
      }
      setAccounts({ ...accounts, [idol.id]: player.username });
      setCheck("idle");
      setName("");
    } catch {
      setCheck("failed");
    }
  };

  return (
    <Card withBorder radius="md" p="lg">
      <Group align="flex-start" wrap="nowrap" gap="lg">
        <Box
          w={72}
          h={72}
          style={{
            borderRadius: "50%",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--mantine-color-orange-light)",
            color: "var(--mantine-color-orange-light-color)",
            fontWeight: 800,
            fontSize: 26,
          }}
        >
          {idol.name
            .split(" ")
            .map((p) => p[0])
            .join("")}
        </Box>
        <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
          <Group gap="xs">
            <Badge color="orange" variant="filled">
              {idol.title}
            </Badge>
            <Title order={3}>{idol.name}</Title>
          </Group>
          <Text size="sm">{idol.tagline}</Text>
          <Group gap="xs" wrap="wrap">
            {idol.links.map((l) => (
              <Anchor key={l.url} href={l.url} target="_blank" size="sm">
                <Group gap={4} wrap="nowrap">
                  {l.label}
                  <IconExternalLink size={12} />
                </Group>
              </Anchor>
            ))}
          </Group>
          {idol.owned.length > 0 && (
            <Group gap={6}>
              <IconBook2 size={16} />
              <Text size="sm" c="dimmed">
                {t("Idols.Owned", { list: idol.owned.join(", ") })}
              </Text>
            </Group>
          )}
          {!idol.lichess && (
            <Group gap="xs" align="flex-end" wrap="wrap" mt={4}>
              <TextInput
                size="xs"
                label={t("Idols.Account.Label")}
                description={
                  account
                    ? t("Idols.Account.Current", { account })
                    : t("Idols.Account.Desc", { name: idol.name })
                }
                placeholder="Lichess-Name"
                value={name}
                onChange={(e) => setName(e.currentTarget.value)}
                error={
                  check === "missing"
                    ? t("Idols.Account.Missing")
                    : check === "failed"
                      ? t("Idols.Account.Failed")
                      : undefined
                }
              />
              <Button
                size="xs"
                variant="default"
                disabled={!name.trim() || check === "checking"}
                onClick={() => void save()}
              >
                {t("Idols.Account.Save")}
              </Button>
              {account && (
                <Button
                  size="xs"
                  variant="subtle"
                  color="gray"
                  onClick={() => {
                    const { [idol.id]: _, ...rest } = accounts;
                    setAccounts(rest);
                  }}
                >
                  {t("Idols.Account.Remove")}
                </Button>
              )}
            </Group>
          )}
        </Stack>
      </Group>
    </Card>
  );
}

// ---------- Eröffnungen ----------

function OpeningsSection({
  idol,
  account,
  counts,
  seen,
}: {
  idol: Idol;
  account: string | null;
  counts?: Record<string, number>;
  seen?: { white: number; black: number };
}) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Title order={4}>{t("Idols.Openings.Title")}</Title>
      <Text size="sm" c="dimmed">
        {t("Idols.Openings.Desc")}
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {idol.openings.map((o) => (
          <OpeningCard
            key={o.name}
            opening={o}
            player={account}
            count={counts?.[o.name]}
            of={seen?.[o.color]}
          />
        ))}
      </SimpleGrid>
    </Stack>
  );
}

function colorLabel(t: (k: string) => string, c: "white" | "black") {
  return c === "white" ? t("Idols.White") : t("Idols.Black");
}

export function OpeningCard({
  opening,
  player,
  count,
  of,
  highlight,
}: {
  opening: IdolOpening;
  player: string | null;
  count?: number;
  of?: number;
  highlight?: boolean;
}) {
  const { t } = useTranslation();
  const moves = openingMoves(opening);
  const { openMoves } = useOpenOnBoard();
  const learn = useLearnWithCoach();
  const verdict = useVerdict();
  const key = verdictKey(moves, opening.color);
  const v = verdict.cache[key];
  const fen = useMemo(() => {
    let f = START_FEN;
    let last: [string, string] | null = null;
    for (const san of opening.moves.split(" ")) {
      last = sanToSquares(f, san);
      const next = afterSan(f, san);
      if (!next) break;
      f = next;
    }
    return { fen: f, last };
  }, [opening.moves]);

  return (
    <Card
      withBorder
      radius="md"
      p="sm"
      style={
        highlight ? { borderColor: "var(--mantine-color-orange-6)", borderWidth: 2 } : undefined
      }
    >
      <Stack gap={8}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Text fw={600} size="sm" style={{ minWidth: 0 }}>
            {opening.name}
          </Text>
          <Badge variant="default" tt="none" style={{ flexShrink: 0 }}>
            {colorLabel(t, opening.color)}
          </Badge>
        </Group>
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <Box w={128} h={128} style={{ flexShrink: 0 }}>
            <Chessground
              fen={fen.fen}
              orientation={opening.color}
              viewOnly
              coordinates={false}
              lastMove={fen.last ? (fen.last as Key[]) : undefined}
            />
          </Box>
          <Stack gap={4} style={{ minWidth: 0 }}>
            <Text size="xs" ff="monospace">
              {moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.${m}` : m)).join(" ")}
            </Text>
            <Text size="xs" c="dimmed">
              {opening.note}
            </Text>
          </Stack>
        </Group>
        <Group gap={6} wrap="wrap">
          <Badge size="sm" variant="outline" color="gray" tt="none">
            {t(`Idols.Source.${opening.source}`)}
          </Badge>
          {count !== undefined && of !== undefined && (
            <Badge size="sm" variant="light" color={count > 0 ? "teal" : "gray"} tt="none">
              {t("Idols.Openings.Count", { n: count, of })}
            </Badge>
          )}
          {v && (
            <Badge size="sm" variant="light" color={VERDICT_COLORS[v.verdict]} tt="none">
              {t(`Idols.Verdict.${v.verdict}`)} ({v.pawns > 0 ? "+" : ""}
              {Math.abs(v.pawns) >= 99 ? "#" : v.pawns.toFixed(1)},{" "}
              {t("Idols.Verdict.Depth", { depth: v.depth })})
            </Badge>
          )}
        </Group>
        <Group gap={6} wrap="wrap">
          <Button
            size="xs"
            color="orange"
            variant="light"
            leftSection={<IconSchool size={14} />}
            onClick={() => void learn({ name: opening.name, moves }, opening.color, player)}
          >
            {t("Idols.Openings.Learn")}
          </Button>
          <Button
            size="xs"
            variant="default"
            leftSection={<IconChess size={14} />}
            onClick={() => void openMoves(opening.name, moves)}
          >
            {t("Idols.Openings.Board")}
          </Button>
          {!v && (
            <Button
              size="xs"
              variant="subtle"
              disabled={!verdict.engine || verdict.busy !== null}
              leftSection={verdict.busy === key ? <Loader size={12} /> : <IconBolt size={14} />}
              onClick={() => void verdict.run(opening)}
              title={!verdict.engine ? t("Idols.Verdict.NoEngine") : undefined}
            >
              {t("Idols.Verdict.Run")}
            </Button>
          )}
        </Group>
      </Stack>
    </Card>
  );
}

// Die Stellung nach einem SAN-Zug
function afterSan(fen: string, san: string): string | null {
  const setup = parseFen(fen);
  if (setup.isErr) return null;
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return null;
  const move = parseSan(pos.value, san);
  if (!move) return null;
  pos.value.play(move);
  return makeFen(pos.value.toSetup());
}

function TopGambits({
  idol,
  account,
  list,
}: {
  idol: Idol;
  account: string | null;
  list: { name: string; color: "white" | "black"; games: number; score: number }[];
}) {
  const { t } = useTranslation();
  const learn = useLearnWithCoach();
  const { openMoves } = useOpenOnBoard();
  const { gambitMoves } = useGambitMoves();
  return (
    <Paper withBorder p="md">
      <Text fw={600}>{t("Idols.Top.Title", { name: idol.name })}</Text>
      <Text size="sm" c="dimmed" mb="xs">
        {t("Idols.Top.Desc")}
      </Text>
      <Stack gap={6}>
        {list.map((g) => {
          const moves = gambitMoves(g.name);
          return (
            <Group key={`${g.name}-${g.color}`} justify="space-between" wrap="nowrap">
              <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                <Badge size="sm" variant="default" tt="none" style={{ flexShrink: 0 }}>
                  {colorLabel(t, g.color)}
                </Badge>
                <Text size="sm" truncate>
                  {g.name}
                </Text>
              </Group>
              <Group gap="xs" wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {t("Idols.Top.Stats", { games: g.games, score: g.score })}
                </Text>
                {moves && (
                  <>
                    <Button
                      size="compact-xs"
                      variant="light"
                      color="orange"
                      onClick={() => void learn({ name: g.name, moves }, g.color, account)}
                    >
                      {t("Idols.Openings.Learn")}
                    </Button>
                    <Button
                      size="compact-xs"
                      variant="default"
                      onClick={() => void openMoves(g.name, moves)}
                    >
                      {t("Idols.Openings.Board")}
                    </Button>
                  </>
                )}
              </Group>
            </Group>
          );
        })}
      </Stack>
    </Paper>
  );
}

// Die kürzeste Zugfolge mit genau diesem Namen aus der Eröffnungsliste
function useGambitMoves() {
  const list = useMemo(() => allOpenings(), []);
  return {
    gambitMoves: (name: string): string[] | null => {
      let best: string[] | null = null;
      for (const o of list)
        if (o.name === name && (!best || o.moves.length < best.length)) best = o.moves;
      return best;
    },
  };
}

// ---------- Partien ----------

function GamesList({ games }: { games: IdolGame[] }) {
  const { t } = useTranslation();
  const { openGame } = useOpenOnBoard();
  const [onlyGambits, setOnlyGambits] = useState(true);
  const shown = games.filter((g) => !onlyGambits || /gambit/i.test(g.opening)).slice(0, 40);
  return (
    <Paper withBorder p="md">
      <Group justify="space-between" mb="xs">
        <Text fw={600}>{t("Idols.List.Title")}</Text>
        <Chip size="xs" checked={onlyGambits} onChange={setOnlyGambits}>
          {t("Idols.List.OnlyGambits")}
        </Chip>
      </Group>
      {shown.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("Idols.List.Empty")}
        </Text>
      ) : (
        <Stack gap={4}>
          {shown.map((g) => (
            <Group key={g.id} justify="space-between" wrap="nowrap" gap="xs">
              <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                <Badge
                  size="sm"
                  w={28}
                  p={0}
                  color={g.result === "win" ? "teal" : g.result === "loss" ? "red" : "gray"}
                >
                  {g.result === "win" ? "1" : g.result === "loss" ? "0" : "½"}
                </Badge>
                <Text size="sm" truncate>
                  {g.color === "white" ? g.black : g.white} · {g.opening}
                </Text>
              </Group>
              <Group gap={4} wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {g.speed} · {new Date(g.played).toLocaleDateString()}
                </Text>
                <Button size="compact-xs" variant="default" onClick={() => void openGame(g)}>
                  {t("Idols.List.Open")}
                </Button>
                <Anchor href={`https://lichess.org/${g.id}`} target="_blank" size="xs">
                  <IconExternalLink size={14} />
                </Anchor>
              </Group>
            </Group>
          ))}
        </Stack>
      )}
    </Paper>
  );
}

// ---------- Kuriose Taktiken ----------

const KIND_COLORS: Record<MomentKind, string> = {
  sac: "teal",
  wild: "grape",
  missed: "red",
  trap: "orange",
};

function TacticsSection({ idol, games }: { idol: Idol; games: IdolGame[] }) {
  const { t } = useTranslation();
  const engines = useAtomValue(enginesAtom);
  const power = useAtomValue(enginePowerAtom);
  const engine = useMemo(() => findStockfish(engines), [engines]);
  const [scans, setScans] = useAtom(idolScanAtom);
  const scan = scans[idol.id] ?? EMPTY_SCAN;
  const queue = useMemo(() => scanQueue(games, scan), [games, scan]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [kinds, setKinds] = useState<MomentKind[]>([...MOMENT_KINDS]);
  const [index, setIndex] = useState(0);
  const stop = useRef(false);

  useEffect(
    () => () => {
      stop.current = true;
      void commands.cancelAnalysis(SCAN_ID);
    },
    [],
  );

  const batch = Math.min(queue.length, SCAN_BATCH);

  async function run() {
    if (!engine) return;
    stop.current = false;
    setRunning(true);
    setDone(0);
    setError(null);
    const options = checkEngineOptions(engineOptions(engine.settings ?? undefined, power));
    let current = scan;
    let failures = 0;
    try {
      for (const [i, game] of queue.slice(0, SCAN_BATCH).entries()) {
        if (stop.current) break;
        const moves = uciMoves(game.moves.slice(0, TACTIC_PLIES));
        const res = await commands.analyzeGame(
          SCAN_ID,
          engine.path,
          { t: "Depth", c: TACTIC_DEPTH },
          { fen: START_FEN, moves, annotateNovelties: false, referenceDb: null, reversed: false },
          options,
        );
        if (stop.current) break;
        const found =
          res.status === "ok"
            ? findMoments({ ...game, moves: game.moves.slice(0, moves.length) }, res.data)
            : [];
        if (res.status !== "ok") {
          failures++;
          setError(res.error);
        }
        current = addMoments(current, game.id, found, Date.now());
        setScans((prev) => ({ ...prev, [idol.id]: current }));
        setDone(i + 1);
      }
      if (failures === 0) setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  }

  const moments = scan.moments.filter((m) => kinds.includes(m.kind));
  const counts = Object.fromEntries(
    MOMENT_KINDS.map((k) => [k, scan.moments.filter((m) => m.kind === k).length]),
  ) as Record<MomentKind, number>;
  const current = moments.length > 0 ? moments[index % moments.length] : null;
  const game = current ? games.find((g) => g.id === current.gameId) : undefined;

  return (
    <Paper withBorder p="md">
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
        <Box style={{ flex: "1 1 320px" }}>
          <Text fw={600}>{t("Idols.Tactics.Title")}</Text>
          <Text size="sm" c="dimmed">
            {t("Idols.Tactics.Desc", { name: idol.name, depth: TACTIC_DEPTH })}
          </Text>
          <Text size="xs" c="dimmed" mt={4}>
            {t("Idols.Tactics.Progress", {
              scanned: Object.keys(scan.scanned).length,
              total: games.length,
            })}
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
            {t("Idols.Tactics.Stop")}
          </Button>
        ) : (
          <Button
            color="orange"
            disabled={!engine || batch === 0}
            leftSection={<IconBolt size={16} />}
            onClick={() => void run()}
          >
            {t("Idols.Tactics.Run", { n: batch })}
          </Button>
        )}
      </Group>
      {running && <Progress mt="sm" value={(done / Math.max(1, batch)) * 100} color="orange" />}
      {!engine && (
        <Text size="sm" c="dimmed" mt="xs">
          {t("Idols.Tactics.NoEngine")}
        </Text>
      )}
      {error && (
        <Text size="sm" c="red" mt="xs">
          {t("Idols.Tactics.Failed")}
        </Text>
      )}
      <Group gap={6} mt="sm">
        <Chip.Group
          multiple
          value={kinds}
          onChange={(v) => {
            setKinds(v as MomentKind[]);
            setIndex(0);
          }}
        >
          {MOMENT_KINDS.map((k) => (
            <Chip key={k} value={k} size="xs" color={KIND_COLORS[k]}>
              {t(`Idols.Kind.${k}`)} ({counts[k]})
            </Chip>
          ))}
        </Chip.Group>
      </Group>
      {current ? (
        <MomentTask
          key={current.id}
          idol={idol}
          moment={current}
          game={game}
          position={`${(index % moments.length) + 1} / ${moments.length}`}
          solved={current.id in scan.solved}
          onSolved={() =>
            setScans((prev) => {
              const s = prev[idol.id] ?? EMPTY_SCAN;
              return {
                ...prev,
                [idol.id]: { ...s, solved: { ...s.solved, [current.id]: Date.now() } },
              };
            })
          }
          onNext={() => setIndex((i) => i + 1)}
        />
      ) : (
        Object.keys(scan.scanned).length > 0 && (
          <Text size="sm" c="dimmed" mt="sm">
            {t("Idols.Tactics.None")}
          </Text>
        )
      )}
    </Paper>
  );
}

function MomentTask({
  idol,
  moment,
  game,
  position,
  solved,
  onSolved,
  onNext,
}: {
  idol: Idol;
  moment: IdolMoment;
  game?: IdolGame;
  position: string;
  solved: boolean;
  onSolved: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const { openGame } = useOpenOnBoard();
  const [state, setState] = useState<"try" | "wrong" | "right" | "shown">("try");
  const [tried, setTried] = useState<string | null>(null);
  const { dests } = useMemo(() => boardMoves(moment.fen), [moment.fen]);
  const done = state === "right" || state === "shown";
  const solution = moment.answers[0];
  const arrow = done ? sanToSquares(moment.fen, solution) : null;
  const playedArrow =
    done && moment.played !== solution ? sanToSquares(moment.fen, moment.played) : null;
  const opponent = game ? (game.color === "white" ? game.black : game.white) : "";
  const moveNo = `${Math.floor(moment.ply / 2) + 1}${moment.ply % 2 === 0 ? "." : "..."}`;

  const onMove = (orig: string, dest: string) => {
    const san = squaresToSan(moment.fen, orig, dest);
    if (!san) return;
    setTried(san);
    if (isAnswer(moment, san)) {
      setState("right");
      onSolved();
    } else setState("wrong");
  };

  return (
    <Group mt="md" align="flex-start" gap="lg" wrap="wrap">
      <ScalableBoardBox view="idols" base={400} reserve={240}>
        <Chessground
          key={`${moment.id}-${state === "wrong" ? tried : ""}`}
          coordinates
          fen={moment.fen}
          orientation={moment.solver}
          turnColor={moment.solver}
          viewOnly={done}
          movable={{
            free: false,
            color: done ? undefined : moment.solver,
            dests: dests as never,
            showDests: true,
            events: { after: (o, d) => onMove(o, d) },
          }}
          drawable={{
            enabled: true,
            visible: true,
            autoShapes: [
              ...(arrow ? [{ orig: arrow[0] as Key, dest: arrow[1] as Key, brush: "green" }] : []),
              ...(playedArrow
                ? [{ orig: playedArrow[0] as Key, dest: playedArrow[1] as Key, brush: "red" }]
                : []),
            ],
          }}
        />
      </ScalableBoardBox>
      <Stack gap="xs" style={{ flex: "1 1 260px", minWidth: 0 }}>
        <Group gap="xs">
          <Badge color={KIND_COLORS[moment.kind]}>{t(`Idols.Kind.${moment.kind}`)}</Badge>
          <Text size="xs" c="dimmed">
            {position}
          </Text>
          {solved && (
            <Badge size="xs" variant="light" color="teal">
              {t("Idols.Task.SolvedBefore")}
            </Badge>
          )}
        </Group>
        <Text size="sm">
          {t(`Idols.Task.Story.${moment.kind}`, {
            name: idol.name,
            opponent,
            move: `${moveNo}${moment.played}`,
            moveNo: moveNo.replace(/\.+$/, ""),
          })}
        </Text>
        <Text size="sm" fw={600}>
          {t(`Idols.Task.Ask.${moment.kind}`, {
            name: idol.name,
            color: colorLabel(t, moment.solver),
          })}
        </Text>
        {state === "wrong" && (
          <Text size="sm" c="red">
            {t("Idols.Task.Wrong", { move: tried })}
          </Text>
        )}
        {done && (
          <>
            <Text size="sm" c={state === "right" ? "teal" : undefined}>
              {state === "right" ? t("Idols.Task.Right") : t("Idols.Task.Shown")}
            </Text>
            <Text size="sm">
              {t(`Idols.Task.After.${moment.kind}`, {
                name: idol.name,
                played: moment.played,
                best: solution,
                swing: Math.abs(moment.swing),
              })}
            </Text>
            <Text size="xs" ff="monospace" c="dimmed">
              {t("Idols.Task.Line")}: {moment.line.join(" ")}
            </Text>
          </>
        )}
        <Group gap="xs">
          {!done && (
            <Button size="xs" variant="default" onClick={() => setState("shown")}>
              {t("Idols.Task.Show")}
            </Button>
          )}
          <Button size="xs" color="orange" variant={done ? "filled" : "light"} onClick={onNext}>
            {t("Idols.Task.Next")}
          </Button>
          {game && (
            <Button size="xs" variant="subtle" onClick={() => void openGame(game)}>
              {t("Idols.Task.Game")}
            </Button>
          )}
        </Group>
      </Stack>
    </Group>
  );
}

// ---------- Horizont ----------

function HorizonView() {
  const { t } = useTranslation();
  const [week] = useState(() => openingOfTheWeek(new Date()));
  const rest = HORIZON.filter((o) => o.name !== week.name);
  return (
    <Stack gap="md">
      <Paper withBorder p="md">
        <Group gap="xs" mb={4}>
          <IconTelescope size={20} color="var(--mantine-color-orange-6)" />
          <Text fw={600}>{t("Idols.Horizon.Week")}</Text>
        </Group>
        <Text size="sm" c="dimmed" mb="sm">
          {t("Idols.Horizon.WeekDesc")}
        </Text>
        <Box maw={420}>
          <OpeningCard opening={week} player={null} highlight />
        </Box>
      </Paper>
      <Title order={4}>{t("Idols.Horizon.More")}</Title>
      <Text size="sm" c="dimmed">
        {t("Idols.Horizon.MoreDesc")}
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {rest.map((o) => (
          <OpeningCard key={o.name} opening={o} player={null} />
        ))}
      </SimpleGrid>
    </Stack>
  );
}
