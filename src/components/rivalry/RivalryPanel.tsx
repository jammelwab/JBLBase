import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconBulb,
  IconChartLine,
  IconChess,
  IconExternalLink,
  IconRefresh,
  IconSwords,
  IconTarget,
  IconTrees,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { coachProfileAtom } from "@/components/coach/coachProfile";
import {
  tutorialVarsAtom,
  useFirstTimeTutorial,
  useTutorialStep,
} from "@/components/tutorial/tutorialState";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { lineText, playLine } from "@/utils/gamesTree";
import { createTab } from "@/utils/tabs";
import RivalryAddLine from "./RivalryAddLine";
import RivalryBoard, { ARROW_COLORS, ArrowIcon, type BoardArrow, START_FEN } from "./RivalryBoard";
import RivalryCoach from "./RivalryCoach";
import RivalryDuels from "./RivalryDuels";
import { useRivalRepertoire } from "./useRivalRepertoire";
import {
  buildRivalTree,
  colorOf,
  gamePgn,
  h2hCount,
  isHeadToHead,
  otherRival,
  prepArrows,
  repertoireGaps,
  type RivalGame,
  type RivalId,
  rivalPlayer,
  type RivalPair,
  rivalIdByName,
  scoreOf,
  treeMovesAt,
} from "./rivalryGames";
import { headToHead } from "./rivalryTips";
import {
  RIVALRY_REFRESH_MS,
  loadRivalryScans,
  refreshRivalry,
  rivalryGamesAtom,
  rivalryPrepTargetAtom,
  rivalryStatusAtom,
  rivalryPlayersAtom,
  rivalryTabAtom,
} from "./rivalryStore";
import PlayersButton from "./RivalryPlayers";
import RivalBotCard from "./RivalryBotCard";
import RivalryStatsView, { Unlockable } from "./RivalryStatsView";

// Aus wessen Sicht die Seite schaut (Platz a oder b); leer: aus dem
// Coach-Profil. Bis 1.2.47 stand hier "aaron" oder "ben".
const rivalryMeAtom = atomWithStorage<string>("jbl-rivalry-me", "");

/** Wer bin ich? Aus der Wahl auf der Seite, sonst aus dem Namen im Coach-Profil. */
export function useRivalMe(): [RivalId, (id: RivalId) => void] {
  const [stored, setStored] = useAtom(rivalryMeAtom);
  const profile = useAtomValue(coachProfileAtom);
  const players = useAtomValue(rivalryPlayersAtom);
  const legacy: Record<string, RivalId> = { a: "a", b: "b", aaron: "a", ben: "b" };
  if (legacy[stored]) return [legacy[stored], setStored];
  const id =
    rivalIdByName(players, profile.name) ??
    profile.eggs.map((e) => rivalIdByName(players, e)).find((x) => x) ??
    "a";
  return [id, setStored];
}

// Chess.com-Name (klein) -> Anzeigename
export function displayName(players: RivalPair, user: string): string {
  return players.find((p) => p.chesscom.toLowerCase() === user)?.name ?? user;
}

function useRivalryGames() {
  const games = useAtomValue(rivalryGamesAtom);
  const status = useAtomValue(rivalryStatusAtom);
  // Live: beim Öffnen und dann alle paar Minuten nach neuen Partien schauen
  useEffect(() => {
    // Gespeichertes sofort zeigen; neu geholt wird nur, wenn es länger her ist
    void loadRivalryScans();
    void refreshRivalry();
    const id = setInterval(() => void refreshRivalry(), RIVALRY_REFRESH_MS);
    return () => clearInterval(id);
  }, []);
  return { games, status };
}

export function useOpenRivalGame() {
  const setTabs = useSetAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const navigate = useNavigate();
  const players = useAtomValue(rivalryPlayersAtom);
  const name = (user: string) => displayName(players, user);
  return async (game: RivalGame) => {
    await createTab({
      tab: { name: `${name(game.white)} - ${name(game.black)}`, type: "analysis" },
      setTabs,
      setActiveTab,
      pgn: gamePgn(game, name),
    });
    void navigate({ to: "/" });
  };
}

function formatDate(seconds: number, lang: string) {
  return new Date(seconds * 1000).toLocaleDateString(lang, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Die Rivalität (Standard Aaron gegen Ben), als eigener Bereich unter Insights. */
export default function RivalryPanel() {
  const { t } = useTranslation();
  const { games, status } = useRivalryGames();
  const [me, setMe] = useRivalMe();
  const [tab, setTab] = useAtom(rivalryTabAtom);
  const players = useAtomValue(rivalryPlayersAtom);
  const meP = rivalPlayer(players, me);
  const opp = rivalPlayer(players, otherRival(me));

  // Tutorial (1.2.65): beim ersten Öffnen führt der Coach durch die Seite. Jeder Schritt sagt,
  // welcher Reiter dazu offen sein soll; die Namen landen in seinen Texten.
  // Ab 1.2.65 beginnt es mit dem Einrichten, danach geht es mit der Vorbereitung weiter.
  useFirstTimeTutorial("RivalrySetup", status.loaded);
  const setupStep = useTutorialStep("RivalrySetup");
  const tourStep = useTutorialStep("Rivalry") ?? setupStep;
  useEffect(() => {
    if (tourStep?.view) setTab(tourStep.view);
  }, [tourStep, setTab]);
  const setTourVars = useSetAtom(tutorialVarsAtom);
  useEffect(() => {
    setTourVars({ me: meP.name, opp: opp.name });
  }, [meP.name, opp.name, setTourVars]);

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Group gap="xs">
          <IconSwords size="1.6rem" className="jbl-page-icon" />
          <Title order={3}>{t("Rivalry.Title", { a: players[0].name, b: players[1].name })}</Title>
        </Group>
        <Group align="flex-end">
          <Box data-tour="riv-me">
            <Select
              w={200}
              allowDeselect={false}
              label={t("Rivalry.Me")}
              data={players.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.chesscom})`,
              }))}
              value={me}
              onChange={(v) => v && setMe(v as RivalId)}
            />
          </Box>
          <PlayersButton />
          <UpdateStatus />
        </Group>
      </Group>
      {status.updating && status.total > 3 && (
        <Stack gap={4}>
          <Progress value={(status.done / status.total) * 100} animated />
          <Text size="xs" c="dimmed">
            {t("Rivalry.Loading", { done: status.done, total: status.total })}
          </Text>
        </Stack>
      )}
      {status.error && (
        <Alert color="yellow" icon={<IconAlertCircle size="1rem" />}>
          {t("Rivalry.LoadFailed")}
        </Alert>
      )}

      <Tabs value={tab} onChange={(v) => setTab(v ?? "overview")} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab
            value="overview"
            data-tour="riv-tab-overview"
            leftSection={<IconSwords size="1rem" />}
          >
            {t("Rivalry.Tab.Overview")}
          </Tabs.Tab>
          <Tabs.Tab value="tree" data-tour="riv-tab-tree" leftSection={<IconTrees size="1rem" />}>
            {t("Rivalry.Tab.Tree")}
          </Tabs.Tab>
          <Tabs.Tab
            value="prepare"
            data-tour="riv-tab-prepare"
            leftSection={<IconTarget size="1rem" />}
          >
            {t("Rivalry.Tab.Prepare", { name: opp.name })}
          </Tabs.Tab>
          <Tabs.Tab value="coach" data-tour="riv-tab-coach" leftSection={<IconBulb size="1rem" />}>
            {t("Rivalry.Tab.Coach")}
          </Tabs.Tab>
          <Tabs.Tab
            value="stats"
            data-tour="riv-tab-stats"
            leftSection={<IconChartLine size="1rem" />}
          >
            {t("Rivalry.Tab.Stats")}
          </Tabs.Tab>
        </Tabs.List>
        <Box pt="md">
          {tab === "overview" && <Overview games={games} me={me} />}
          {tab === "tree" && <HeadToHeadTree games={games} />}
          {tab === "prepare" && <Prepare games={games} me={me} />}
          {tab === "coach" && <RivalryCoach games={games} me={me} />}
          {tab === "stats" && (
            <Box data-tour="riv-stats">
              <RivalryStatsView games={games} me={me} />
            </Box>
          )}
        </Box>
      </Tabs>
      {games.length === 0 && status.loaded && !status.updating && (
        <Text c="dimmed" ta="center">
          {t("Rivalry.NoGames", { a: meP.chesscom, b: opp.chesscom })}
        </Text>
      )}
    </Stack>
  );
}

function UpdateStatus() {
  const { t, i18n } = useTranslation();
  const status = useAtomValue(rivalryStatusAtom);
  const time = status.updatedAt
    ? new Date(status.updatedAt).toLocaleTimeString(i18n.language, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  return (
    <Group gap="xs" align="center" data-tour="riv-refresh">
      <Text size="xs" c="dimmed">
        {time ? t("Rivalry.UpdatedAt", { time }) : t("Rivalry.NeverUpdated")}
      </Text>
      <Button
        variant="default"
        size="xs"
        data-tour="riv-refresh-button"
        leftSection={<IconRefresh size="0.9rem" />}
        loading={status.updating}
        onClick={() => void refreshRivalry({ force: true })}
      >
        {t("Rivalry.Refresh")}
      </Button>
    </Group>
  );
}

// ---------- Überblick ----------

function ResultChip({ game, me }: { game: RivalGame; me: string }) {
  const s = scoreOf(game, me);
  const color = s === 1 ? "teal" : s === 0 ? "red" : "gray";
  return (
    <Badge color={color} variant="light" size="sm" w={26} px={0}>
      {s === 1 ? "+" : s === 0 ? "−" : "½"}
    </Badge>
  );
}

function Overview({ games, me }: { games: RivalGame[]; me: RivalId }) {
  const { t, i18n } = useTranslation();
  const num = (n: number) => n.toLocaleString(i18n.language);
  const players = useAtomValue(rivalryPlayersAtom);
  const meP = rivalPlayer(players, me);
  const opp = rivalPlayer(players, otherRival(me));
  const mine = meP.chesscom.toLowerCase();
  const theirs = opp.chesscom.toLowerCase();
  const record = useMemo(() => headToHead(games, mine, theirs), [games, mine, theirs]);
  const byColor = (color: "white" | "black") => {
    const list = record.games.filter((g) => colorOf(g, mine) === color);
    return { games: list.length, points: list.reduce((s, g) => s + scoreOf(g, mine), 0) };
  };
  const white = byColor("white");
  const black = byColor("black");
  return (
    <Stack>
      <Paper withBorder p="md" data-tour="riv-overview">
        <Text fw={600} mb="xs">
          {t("Rivalry.Overview.ChessCom", { me: meP.name, opp: opp.name })}
        </Text>
        {record.games.length === 0 ? (
          <Text c="dimmed" size="sm">
            {t("Rivalry.Overview.NoH2H")}
          </Text>
        ) : (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 2, sm: 4 }}>
              <Stat label={t("Rivalry.Overview.Games")} value={record.games.length} />
              <Stat label={t("Rivalry.Overview.Wins", { name: meP.name })} value={record.wins} />
              <Stat label={t("Rivalry.Overview.Draws")} value={record.draws} />
              <Stat label={t("Rivalry.Overview.Wins", { name: opp.name })} value={record.losses} />
            </SimpleGrid>
            <Text size="sm">
              {t("Rivalry.Overview.ByColor", {
                name: meP.name,
                white: num(white.points),
                whiteGames: white.games,
                black: num(black.points),
                blackGames: black.games,
              })}
            </Text>
            <Group gap={4}>
              <Text size="xs" c="dimmed" mr={4}>
                {t("Rivalry.Overview.Last")}
              </Text>
              {record.games.slice(-10).map((g) => (
                <ResultChip key={g.id} game={g} me={mine} />
              ))}
            </Group>
          </Stack>
        )}
      </Paper>
      <Box data-tour="riv-duels">
        <RivalryDuels />
      </Box>
    </Stack>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Paper withBorder p="sm">
      <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
        {label}
      </Text>
      <Text fz={26} fw={700} lh={1.2}>
        {value}
      </Text>
    </Paper>
  );
}

// ---------- Gemeinsamer Baum ----------

type TreeFilter = "all" | "aWhite" | "bWhite";

function HeadToHeadTree({ games }: { games: RivalGame[] }) {
  const { t, i18n } = useTranslation();
  const players = useAtomValue(rivalryPlayersAtom);
  const [pa, pb] = players.map((p) => p.chesscom.toLowerCase());
  const [filter, setFilter] = useState<TreeFilter>("all");
  const [line, setLine] = useState<string[]>([]);
  const openGame = useOpenRivalGame();
  const h2h = useMemo(
    () =>
      games.filter(
        (g) =>
          isHeadToHead(g, pa, pb) &&
          (filter === "all" || (filter === "aWhite" ? g.white === pa : g.white === pb)),
      ),
    [games, pa, pb, filter],
  );
  const tree = useMemo(() => buildRivalTree(h2h, pa, pb), [h2h, pa, pb]);
  const { fen } = useMemo(() => playLine(START_FEN, line), [line]);
  const moves = useMemo(
    () =>
      treeMovesAt(tree, fen)
        .filter((m) => h2hCount(m) > 0)
        .sort((a, b) => h2hCount(b) - h2hCount(a)),
    [tree, fen],
  );
  const turn = fen.split(" ")[1] === "b" ? "black" : "white";
  const arrows: BoardArrow[] = moves.flatMap((m) =>
    players
      .filter((p) => h2hCount(m, p.chesscom) > 0)
      .map((p) => ({
        san: m.san,
        brush: p.id,
      })),
  );
  // Die Partien, die durch diese Stellung gingen
  const atPosition = useMemo(() => {
    const ids = new Set(moves.flatMap((m) => m.h2hGames));
    return h2h.filter((g) => ids.has(g.id)).sort((a, b) => b.end - a.end);
  }, [moves, h2h]);

  return (
    <Stack>
      <Group justify="space-between">
        <SegmentedControl
          value={filter}
          onChange={(v) => setFilter(v as TreeFilter)}
          data={[
            { value: "all", label: t("Rivalry.Tree.All", { count: h2h.length }) },
            { value: "aWhite", label: t("Rivalry.Tree.WhiteIs", { name: players[0].name }) },
            { value: "bWhite", label: t("Rivalry.Tree.WhiteIs", { name: players[1].name }) },
          ]}
        />
        <Group gap="md">
          {players.map((p) => (
            <Group key={p.id} gap={6}>
              <ArrowIcon color={ARROW_COLORS[p.id]} />
              <Text size="xs">{t("Rivalry.Tree.PlayedBy", { name: p.name })}</Text>
            </Group>
          ))}
        </Group>
      </Group>
      <Group align="flex-start" wrap="wrap" gap="lg" data-tour="riv-tree">
        <RivalryBoard line={line} orientation="white" arrows={arrows} onLine={setLine} />
        <Stack style={{ flex: 1, minWidth: 320 }} gap="sm">
          <Paper withBorder p="sm">
            <Text fw={600} size="sm" mb={6}>
              {t(turn === "white" ? "Rivalry.Tree.WhiteToMove" : "Rivalry.Tree.BlackToMove")}
            </Text>
            {moves.length === 0 ? (
              <Text size="sm" c="dimmed">
                {t("Rivalry.Tree.NoMoves")}
              </Text>
            ) : (
              <Table verticalSpacing={4} fz="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t("Rivalry.Tree.Move")}</Table.Th>
                    <Table.Th>{t("Rivalry.Tree.Games")}</Table.Th>
                    <Table.Th>{t("Rivalry.Tree.Who")}</Table.Th>
                    <Table.Th>{t("Rivalry.Tree.Score")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {moves.map((m) => {
                    const total = h2hCount(m);
                    const points = Object.values(m.h2hScore).reduce((s, n) => s + n, 0);
                    return (
                      <Table.Tr
                        key={m.san}
                        style={{ cursor: "pointer" }}
                        onClick={() => setLine([...line, m.san])}
                      >
                        <Table.Td fw={600}>{m.san}</Table.Td>
                        <Table.Td>{total}</Table.Td>
                        <Table.Td>
                          <Group gap={4}>
                            {players
                              .filter((p) => h2hCount(m, p.chesscom) > 0)
                              .map((p) => (
                                <Badge
                                  key={p.id}
                                  size="sm"
                                  variant="light"
                                  color={p.id === "a" ? "blue" : "orange"}
                                  tt="none"
                                >
                                  {t("Rivalry.Tree.Times", {
                                    name: p.name,
                                    color: t(`Rivalry.Color.${turn}`),
                                    count: h2hCount(m, p.chesscom),
                                  })}
                                </Badge>
                              ))}
                          </Group>
                        </Table.Td>
                        <Table.Td>{Math.round((points / total) * 100)} %</Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            )}
            <Text size="xs" c="dimmed" mt={6}>
              {t("Rivalry.Tree.ScoreHint")}
            </Text>
          </Paper>
          {atPosition.length > 0 && (
            <Paper withBorder p="sm">
              <Text fw={600} size="sm" mb={6}>
                {t("Rivalry.Tree.GamesHere", { count: atPosition.length })}
              </Text>
              <Stack gap={4}>
                {atPosition.slice(0, 12).map((g) => (
                  <GameRow
                    key={g.id}
                    game={g}
                    lang={i18n.language}
                    onOpen={() => void openGame(g)}
                  />
                ))}
              </Stack>
            </Paper>
          )}
        </Stack>
      </Group>
    </Stack>
  );
}

export function GameRow({
  game,
  lang,
  onOpen,
}: {
  game: RivalGame;
  lang: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const players = useAtomValue(rivalryPlayersAtom);
  return (
    <Group gap="xs" wrap="nowrap" justify="space-between">
      <Text size="sm" style={{ whiteSpace: "nowrap" }}>
        <Text span c="dimmed" size="xs" mr={6}>
          {formatDate(game.end, lang)}
        </Text>
        {displayName(players, game.white)} – {displayName(players, game.black)}{" "}
        <Text span fw={600}>
          {game.result.replace("1/2-1/2", "½-½")}
        </Text>
        <Text span c="dimmed" size="xs" ml={6}>
          {t(
            `Rivalry.Speed.${["bullet", "blitz", "rapid", "daily"].includes(game.speed) ? game.speed : "other"}`,
          )}
        </Text>
      </Text>
      <Group gap={4} wrap="nowrap">
        <Button
          size="compact-xs"
          variant="light"
          leftSection={<IconChess size="0.8rem" />}
          onClick={onOpen}
        >
          {t("Rivalry.OpenGame")}
        </Button>
        <Button
          size="compact-xs"
          variant="subtle"
          color="gray"
          leftSection={<IconExternalLink size="0.8rem" />}
          onClick={() => void openUrl(game.id).catch(() => {})}
        >
          Chess.com
        </Button>
      </Group>
    </Group>
  );
}

// ---------- Auf Spieler vorbereiten ----------

function Prepare({ games, me }: { games: RivalGame[]; me: RivalId }) {
  const { t } = useTranslation();
  const players = useAtomValue(rivalryPlayersAtom);
  const meP = rivalPlayer(players, me);
  const opp = rivalPlayer(players, otherRival(me));
  const mine = meP.chesscom.toLowerCase();
  const theirs = opp.chesscom.toLowerCase();
  // „Zeig mir das“ aus der geführten Vorbereitung: einmal übernehmen
  const [target, setTarget] = useAtom(rivalryPrepTargetAtom);
  const [color, setColor] = useState<"white" | "black">(target?.color ?? "white");
  const [line, setLine] = useState<string[]>(target?.line ?? []);
  useEffect(() => {
    if (target) setTarget(null);
  }, [target, setTarget]);
  const repertoire = useRivalRepertoire(color);
  const tree = useMemo(() => buildRivalTree(games, mine, theirs), [games, mine, theirs]);
  const { fen } = useMemo(() => playLine(START_FEN, line), [line]);
  const repMoves = repertoire?.index.get(fen.split(" ").slice(0, 4).join(" "));
  const arrows = useMemo(
    () => prepArrows(tree, fen, color, theirs, repMoves),
    [tree, fen, color, theirs, repMoves],
  );
  const gaps = useMemo(
    () =>
      repertoire ? repertoireGaps(games, mine, theirs, color, repertoire.index).slice(0, 8) : [],
    [games, mine, theirs, color, repertoire],
  );
  const turn = fen.split(" ")[1] === "b" ? "black" : "white";
  // Grün, dann Rot, Lila schmal obendrauf: spielt der Gegner gegen andere
  // denselben Zug, sieht man beide Farben
  const order = { repertoire: 0, deviation: 1, others: 2 } as const;
  const boardArrows: BoardArrow[] = [...arrows]
    .sort((a, b) => order[a.kind] - order[b.kind])
    .map((a) => ({ san: a.san, brush: a.kind }));
  const byKind = (kind: (typeof arrows)[number]["kind"]) => arrows.filter((a) => a.kind === kind);

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t("Rivalry.Prepare.Desc", { me: meP.name, opp: opp.name })}
      </Text>
      <Group data-tour="riv-prep-color">
        <SegmentedControl
          value={color}
          onChange={(v) => {
            setColor(v as "white" | "black");
            setLine([]);
          }}
          data={[
            { value: "white", label: t("Rivalry.Prepare.IPlay.white") },
            { value: "black", label: t("Rivalry.Prepare.IPlay.black") },
          ]}
        />
        <Text size="sm" c="dimmed">
          {repertoire
            ? t("Rivalry.Prepare.Repertoire", { name: repertoire.name })
            : t("Rivalry.Prepare.NoRepertoire")}
        </Text>
      </Group>
      <Group align="flex-start" wrap="wrap" gap="lg">
        <Stack gap="xs" align="flex-start">
          <RivalryBoard line={line} orientation={color} arrows={boardArrows} onLine={setLine} />
          <RivalryAddLine line={line} color={color} />
        </Stack>
        <Stack style={{ flex: 1, minWidth: 320 }} gap="sm">
          <Paper withBorder p="sm" data-tour="riv-prep-arrows">
            <Text fw={600} size="sm" mb={6}>
              {turn === color
                ? t("Rivalry.Prepare.YourMove")
                : t("Rivalry.Prepare.TheirMove", { name: opp.name })}
            </Text>
            <Stack gap={6}>
              <ArrowRow
                color={ARROW_COLORS.repertoire}
                title={t("Rivalry.Prepare.Arrow.repertoire")}
                moves={byKind("repertoire")}
                empty={t("Rivalry.Prepare.Arrow.repertoireNone")}
                onPick={(san) => setLine([...line, san])}
                countText={(n) =>
                  turn === color ? "" : t("Rivalry.Prepare.TimesVsYou", { count: n })
                }
              />
              {turn !== color && (
                <>
                  <ArrowRow
                    color={ARROW_COLORS.deviation}
                    title={t("Rivalry.Prepare.Arrow.deviation", { name: opp.name })}
                    moves={byKind("deviation")}
                    empty={t("Rivalry.Prepare.Arrow.deviationNone", { name: opp.name })}
                    onPick={(san) => setLine([...line, san])}
                    countText={(n) => t("Rivalry.Prepare.TimesVsYou", { count: n })}
                  />
                  <ArrowRow
                    color={ARROW_COLORS.others}
                    title={t("Rivalry.Prepare.Arrow.others", { name: opp.name })}
                    moves={byKind("others")}
                    empty={t("Rivalry.Prepare.Arrow.othersNone")}
                    onPick={(san) => setLine([...line, san])}
                    countText={(n) => t("Rivalry.Prepare.TimesVsOthers", { count: n })}
                  />
                </>
              )}
            </Stack>
            {byKind("deviation").length > 0 && (
              <Alert mt="sm" color="red" variant="light" icon={<IconTarget size="1rem" />}>
                {t("Rivalry.Prepare.ThinkAbout", { name: opp.name })}
              </Alert>
            )}
          </Paper>
          <Paper withBorder p="sm" data-tour="riv-prep-gaps">
            <Text fw={600} size="sm" mb={4}>
              {t("Rivalry.Prepare.Gaps", { name: opp.name })}
            </Text>
            {gaps.length === 0 ? (
              <Text size="sm" c="dimmed">
                {repertoire
                  ? t("Rivalry.Prepare.NoGaps", { name: opp.name })
                  : t("Rivalry.Prepare.NoRepertoire")}
              </Text>
            ) : (
              <Stack gap={2}>
                {gaps.map((g) => (
                  <UnstyledButton
                    key={`${g.line.join(" ")} ${g.san}`}
                    onClick={() => setLine(g.line)}
                  >
                    <Text size="sm">
                      {lineText([...g.line, g.san], 0, "...")}{" "}
                      <Text span size="xs" c="dimmed">
                        {t("Rivalry.Prepare.TimesVsYou", { count: g.count })}
                      </Text>
                    </Text>
                  </UnstyledButton>
                ))}
              </Stack>
            )}
          </Paper>
          <Box data-tour="riv-bot">
            <Unlockable feature="bot">
              <RivalBotCard games={games} me={meP} opp={opp} color={color} />
            </Unlockable>
          </Box>
        </Stack>
      </Group>
    </Stack>
  );
}

function ArrowRow({
  color,
  title,
  moves,
  empty,
  onPick,
  countText,
}: {
  color: string;
  title: string;
  moves: { san: string; count: number }[];
  empty: string;
  onPick: (san: string) => void;
  countText: (n: number) => string;
}) {
  return (
    <Group gap={8} wrap="nowrap" align="flex-start">
      <Box pt={4}>
        <ArrowIcon color={color} />
      </Box>
      <Box>
        <Text size="sm" fw={500}>
          {title}
        </Text>
        {moves.length === 0 ? (
          <Text size="xs" c="dimmed">
            {empty}
          </Text>
        ) : (
          <Group gap={6}>
            {moves.map((m) => (
              <Button
                key={m.san}
                size="compact-xs"
                variant="light"
                color="gray"
                onClick={() => onPick(m.san)}
              >
                {m.san}
                {m.count > 0 && countText(m.count) ? ` · ${countText(m.count)}` : ""}
              </Button>
            ))}
          </Group>
        )}
      </Box>
    </Group>
  );
}
