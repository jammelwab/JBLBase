import {
  Alert,
  Autocomplete,
  Group,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Tabs,
  Text,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Link } from "@tanstack/react-router";
import { useAtom, useAtomValue } from "jotai";
import { memo, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr/immutable";
import { match } from "ts-pattern";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  currentDbTabAtom,
  currentDbTypeAtom,
  type DbType,
  currentLocalOptionsAtom,
  currentTabAtom,
  lichessOptionsAtom,
  lichessPlayerOptionsAtom,
  masterOptionsAtom,
  type OwnGamesFilter,
  ownGamesFilterAtom,
  recentLichessPlayersAtom,
  referenceDbAtom,
  sessionsAtom,
} from "@/state/atoms";
import { getDatabases, type Opening, query_games, searchPosition } from "@/utils/db";
import { formatNumber } from "@/utils/format";
import {
  convertToNormalized,
  getLichessGames,
  getLichessPlayerGames,
  getMasterGames,
  type PositionData,
} from "@/utils/lichess/api";
import type {
  LichessGamesOptions,
  LichessPlayerOptions,
  MasterGamesOptions,
} from "@/utils/lichess/explorer";
import { findLichessPlayer } from "@/components/coach/coachOpeningReference";
import type { GameQuery } from "@/bindings";
import { useAccountPlayer } from "@/components/databases/useAccountPlayer";
import { ownGamesOptions } from "@/utils/ownGames";
import DatabaseLoader from "./DatabaseLoader";
import GamesTable from "./GamesTable";
import NoDatabaseWarning from "./NoDatabaseWarning";
import OpeningsTable from "./OpeningsTable";
import RepertoireMovesTable, {
  RepertoireSourceSelect,
  useRepertoireMoves,
} from "./RepertoireMovesTable";

// The match count of the repertoire, like the other databases show theirs
function RepertoireMatches({ fen }: { fen: string }) {
  const { t } = useTranslation();
  const { rows } = useRepertoireMoves(fen);
  return (
    <Text style={{ whiteSpace: "nowrap" }}>
      {t("Board.Database.Matches", {
        matches: formatNumber(rows.reduce((sum, r) => sum + r.lines, 0)),
      })}
    </Text>
  );
}
import LichessOptionsPanel from "./options/LichessOptionsPanel";
import LichessPlayerOptionsPanel from "./options/LichessPlayerOptionsPanel";
import LocalOptionsPanel from "./options/LocalOptionsPanel";
import MasterOptionsPanel from "./options/MastersOptionsPanel";

type DBType =
  | { type: "local"; options: LocalOptions }
  | {
      type: "lch_all";
      options: LichessGamesOptions;
      fen: string;
      token: string;
    }
  | {
      type: "lch_master";
      options: MasterGamesOptions;
      fen: string;
      token: string;
    }
  | {
      type: "lch_player";
      options: LichessPlayerOptions;
      fen: string;
      token: string;
    };

export type LocalOptions = Omit<GameQuery, "options"> & {
  path: string | null;
};

function sortOpenings(openings: Opening[]) {
  return openings.sort((a, b) => b.total - a.total);
}

function explorerMoves(data: PositionData) {
  return data.moves.map((move) => ({
    move: move.san,
    total: move.white + move.black + move.draws,
    white: move.white,
    black: move.black,
    draw: move.draws,
  }));
}

async function fetchOpening(db: DBType, tab: string, onProgress?: (openings: Opening[]) => void) {
  return match(db)
    .with({ type: "lch_player" }, async ({ fen, options, token }) => {
      const data = await getLichessPlayerGames(fen, options, token, (partial) =>
        onProgress?.(explorerMoves(partial)),
      );
      return {
        openings: explorerMoves(data),
        games: await convertToNormalized(data.recentGames || []),
      };
    })
    .with({ type: "lch_all" }, async ({ fen, options, token }) => {
      const data = await getLichessGames(fen, options, token);
      return {
        openings: data.moves.map((move) => ({
          move: move.san,
          total: move.white + move.black + move.draws,
          white: move.white,
          black: move.black,
          draw: move.draws,
        })),
        games: await convertToNormalized(data.topGames || data.recentGames || []),
      };
    })
    .with({ type: "lch_master" }, async ({ fen, options, token }) => {
      const data = await getMasterGames(fen, options, token);
      return {
        openings: data.moves.map((move) => ({
          move: move.san,
          total: move.white + move.black + move.draws,
          white: move.white,
          black: move.black,
          draw: move.draws,
        })),
        games: await convertToNormalized(data.topGames || data.recentGames || []),
      };
    })
    .with({ type: "local" }, async ({ options }) => {
      if (!options.path) throw Error("Missing reference database");
      const positionData = await searchPosition(options, tab);
      return {
        openings: sortOpenings(positionData[0]),
        games: positionData[1],
      };
    })
    .exhaustive();
}

function DatabasePanel() {
  const { t } = useTranslation();

  const store = useContext(TreeStateContext)!;
  const fen = useStore(store, (s) => s.currentNode().fen);
  const [referenceDatabase, setReferenceDatabase] = useAtom(referenceDbAtom);
  const sessions = useAtomValue(sessionsAtom);
  const [debouncedFen] = useDebouncedValue(fen, 50);
  const [lichessOptions, setLichessOptions] = useAtom(lichessOptionsAtom);
  const [masterOptions, setMasterOptions] = useAtom(masterOptionsAtom);
  const [localOptions, setLocalOptions] = useAtom(currentLocalOptionsAtom);
  const [db, setDb] = useAtom(currentDbTypeAtom);
  const explorerToken = sessions.find((session) => session.lichess?.accessToken)?.lichess
    ?.accessToken;
  const isRep = db === "rep";
  const missingExplorerToken =
    (db === "lch_all" || db === "lch_master" || db === "lch_player") && !explorerToken;

  // One Lichess player: the name is checked on Lichess before the explorer is asked
  const [playerOptions, setPlayerOptions] = useAtom(lichessPlayerOptionsAtom);
  const [recentPlayers, setRecentPlayers] = useAtom(recentLichessPlayersAtom);
  const [playerInput, setPlayerInput] = useState(playerOptions.player);
  const [debouncedPlayer] = useDebouncedValue(playerInput.trim(), 600);
  const {
    data: lichessPlayer,
    isLoading: playerChecking,
    error: playerError,
  } = useSWR(
    db === "lch_player" && debouncedPlayer ? ["lichess-player", debouncedPlayer] : null,
    ([, name]) => findLichessPlayer(name),
  );
  useEffect(() => {
    if (db !== "lch_player") return;
    const name = lichessPlayer?.username ?? (debouncedPlayer ? null : "");
    if (name === null || name === playerOptions.player) return;
    setPlayerOptions((o) => ({ ...o, player: name }));
  }, [db, lichessPlayer, debouncedPlayer, playerOptions.player, setPlayerOptions]);
  useEffect(() => {
    const name = lichessPlayer?.username;
    if (!name) return;
    setRecentPlayers((list) =>
      list[0] === name
        ? list
        : [name, ...list.filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(0, 10),
    );
  }, [lichessPlayer, setRecentPlayers]);
  const ownLichessNames = sessions
    .map((s) => s.lichess?.account?.username ?? s.lichess?.username)
    .filter((n): n is string => Boolean(n));
  const playerSuggestions = [...new Set([...ownLichessNames, ...recentPlayers])];
  const playerReady =
    Boolean(playerOptions.player) &&
    lichessPlayer?.username === playerOptions.player &&
    debouncedPlayer === playerInput.trim();

  const { data: databases } = useSWR(db === "local" ? "databases" : null, () => getDatabases());

  const referenceInfo = (databases ?? []).find(
    (d) => d.type === "success" && d.file === referenceDatabase,
  );
  const accountPlayer = useAccountPlayer(
    db === "local" ? referenceDatabase : null,
    referenceInfo?.filename,
  );
  const [ownGamesFilter, setOwnGamesFilter] = useAtom(ownGamesFilterAtom);
  const queryOptions = ownGamesOptions(
    localOptions,
    accountPlayer,
    ownGamesFilter,
    localOptions.position?.fen ?? debouncedFen,
  );

  const dbSelectData = (databases ?? [])
    .filter((d) => d.type === "success")
    .map((d) => ({ value: d.file, label: d.title || d.filename }));

  useEffect(() => {
    if (db === "local") {
      setLocalOptions((q) => ({
        ...q,
        position: { fen: debouncedFen, type_: "exact" },
      }));
    }
  }, [debouncedFen, setLocalOptions, setMasterOptions, setLichessOptions, db]);

  useEffect(() => {
    if (db === "local") {
      setLocalOptions((q) => ({ ...q, path: referenceDatabase }));
    }
  }, [referenceDatabase, setLocalOptions, db]);

  // The repertoire is not an explorer; the explorer settings below stay as they were
  const explorerDb = isRep ? "local" : db;
  const dbType: DBType = match(explorerDb)
    .with("local", (v) => ({
      type: v,
      options: queryOptions,
    }))
    .with("lch_all", (v) => ({
      type: v,
      options: lichessOptions,
      fen: debouncedFen,
      token: explorerToken ?? "",
    }))
    .with("lch_master", (v) => ({
      type: v,
      options: masterOptions,
      fen: debouncedFen,
      token: explorerToken ?? "",
    }))
    .with("lch_player", (v) => ({
      type: v,
      options: playerOptions,
      fen: debouncedFen,
      token: explorerToken ?? "",
    }))
    .exhaustive();
  // While Lichess still reads in a player's games, the counts so far
  const [progress, setProgress] = useState<{ key: string; openings: Opening[] } | null>(null);
  const dbKey = JSON.stringify(dbType);

  const tab = useAtomValue(currentTabAtom);
  const [tabType, setTabType] = useAtom(currentDbTabAtom);
  const [gamesPagination, setGamesPagination] = useState({ key: "", page: 1 });
  const localGamesKey = JSON.stringify(queryOptions);
  const gamesPage = gamesPagination.key === localGamesKey ? gamesPagination.page : 1;
  const {
    data: localGames,
    isLoading: gamesLoading,
    error: gamesError,
  } = useSWR(
    db === "local" && tabType === "games" && queryOptions.path && queryOptions.position?.fen
      ? (["position-games", queryOptions, gamesPage] as const)
      : null,
    ([, options, page]) =>
      query_games(options.path!, {
        ...options,
        sides: options.sides ?? "WhiteBlack",
        options: { page, pageSize: 20, skipCount: false, sort: "averageElo", direction: "desc" },
      }),
  );

  const {
    data: openingData,
    isLoading,
    error,
  } = useSWR(
    !isRep &&
      tabType !== "options" &&
      (db !== "local" || tabType === "stats") &&
      !missingExplorerToken &&
      (dbType.type !== "lch_player" || playerReady) &&
      (dbType.type !== "local" || Boolean(dbType.options.path && dbType.options.position?.fen))
      ? dbType
      : null,
    async (dbType: DBType) => {
      const key = JSON.stringify(dbType);
      return fetchOpening(dbType, tab?.value || "", (openings) => setProgress({ key, openings }));
    },
  );
  const partialOpenings =
    isLoading && progress?.key === dbKey && progress.openings.length > 0 ? progress.openings : null;
  const shownOpenings = openingData?.openings ?? partialOpenings ?? [];

  const grandTotal = shownOpenings.reduce((acc, curr) => acc + curr.total, 0);

  const header = (
    <>
      <Group justify="space-between" w="100%" wrap="nowrap">
        <Group>
          <SegmentedControl
            data={[
              { label: t("Board.Database.Local"), value: "local" },
              { label: t("Board.Database.LichessAll"), value: "lch_all" },
              { label: t("Board.Database.LichessMaster"), value: "lch_master" },
              { label: t("Board.Database.LichessPlayer"), value: "lch_player" },
              { label: t("Board.Database.Repertoire.Label"), value: "rep" },
            ]}
            value={db}
            onChange={(value) => setDb(value as DbType)}
          />

          {isRep && <RepertoireSourceSelect />}

          {db === "local" && (
            <Select
              data={dbSelectData}
              value={referenceDatabase}
              onChange={(value) => {
                setReferenceDatabase(value);
              }}
              placeholder={t("Board.Database.SelectReference")}
              size="sm"
              flex={1}
              maw={200}
              allowDeselect={false}
            />
          )}
        </Group>

        {tabType !== "options" && isRep && <RepertoireMatches fen={fen} />}
        {tabType !== "options" && !isRep && (
          <Text style={{ whiteSpace: "nowrap" }}>
            {t("Board.Database.Matches", {
              matches: formatNumber(
                db === "local" && tabType === "games"
                  ? (localGames?.count ?? 0)
                  : Math.max(grandTotal || 0, openingData?.games.length || 0),
              ),
            })}
          </Text>
        )}
      </Group>
      {db === "local" && accountPlayer && (
        <Group gap="xs" mt={6} wrap="nowrap">
          <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
            {t("Board.Database.OwnGames.Label", { player: accountPlayer })}
          </Text>
          <SegmentedControl
            size="xs"
            data={[
              { label: t("Board.Database.OwnGames.Mine"), value: "mine" },
              { label: t("Board.Database.OwnGames.White"), value: "white" },
              { label: t("Board.Database.OwnGames.Black"), value: "black" },
              { label: t("Board.Database.OwnGames.All"), value: "all" },
            ]}
            value={ownGamesFilter}
            onChange={(value) => setOwnGamesFilter(value as OwnGamesFilter)}
          />
        </Group>
      )}
      {db === "lch_player" && (
        <Group gap="xs" mt={6} wrap="nowrap" align="center">
          <Autocomplete
            size="xs"
            w={200}
            data={playerSuggestions}
            value={playerInput}
            onChange={setPlayerInput}
            placeholder={t("Board.Database.Player.Placeholder")}
            aria-label={t("Board.Database.Player.Placeholder")}
          />
          <SegmentedControl
            size="xs"
            data={[
              { label: t("Board.Database.OwnGames.White"), value: "white" },
              { label: t("Board.Database.OwnGames.Black"), value: "black" },
            ]}
            value={playerOptions.color}
            onChange={(value) =>
              setPlayerOptions((o) => ({ ...o, color: value as "white" | "black" }))
            }
          />
          <Text size="xs" c={debouncedPlayer && lichessPlayer === null ? "red" : "dimmed"} truncate>
            {!playerInput.trim()
              ? t("Board.Database.Player.Hint")
              : playerChecking || debouncedPlayer !== playerInput.trim()
                ? t("Board.Database.Player.Checking")
                : playerError
                  ? t("Board.Database.Player.CheckFailed")
                  : lichessPlayer === null
                    ? t("Board.Database.Player.NotFound", { player: debouncedPlayer })
                    : lichessPlayer
                      ? isLoading
                        ? t("Board.Database.Player.Loading", { player: lichessPlayer.username })
                        : t("Board.Database.Player.Found", {
                            player: `${lichessPlayer.title ? `${lichessPlayer.title} ` : ""}${lichessPlayer.username}`,
                            games: formatNumber(lichessPlayer.games),
                          })
                      : null}
          </Text>
        </Group>
      )}
      <DatabaseLoader isLoading={isLoading || gamesLoading} tab={tab?.value ?? null} />
    </>
  );

  return (
    <Stack h="100%" gap={0}>
      <Tabs
        defaultValue="stats"
        orientation="vertical"
        placement="right"
        value={tabType}
        onChange={(v) => setTabType(v!)}
        display="flex"
        flex={1}
        style={{ overflow: "hidden" }}
      >
        <Tabs.List>
          <Tabs.Tab value="stats">{t("Board.Database.Stats")}</Tabs.Tab>
          <Tabs.Tab value="games">{t("Board.Database.Games")}</Tabs.Tab>
          <Tabs.Tab value="options">{t("Board.Database.Options")}</Tabs.Tab>
        </Tabs.List>

        <PanelWithError
          value="stats"
          error={error}
          type={db}
          header={header}
          missingExplorerToken={missingExplorerToken}
        >
          {isRep ? (
            <RepertoireMovesTable fen={fen} />
          ) : (
            <OpeningsTable
              openings={shownOpenings}
              loading={isLoading && !partialOpenings}
              fen={fen}
            />
          )}
        </PanelWithError>
        <PanelWithError
          value="games"
          error={db === "local" ? gamesError : error}
          type={db}
          header={header}
          missingExplorerToken={missingExplorerToken}
        >
          {isRep ? (
            <GamesTable games={[]} loading={false} databasePath={null} />
          ) : (
            <GamesTable
              games={db === "local" ? localGames?.data || [] : openingData?.games || []}
              loading={db === "local" ? gamesLoading : isLoading}
              databasePath={dbType.type === "local" ? dbType.options.path : null}
              pagination={
                db === "local"
                  ? {
                      page: gamesPage,
                      totalRecords: localGames?.count ?? 0,
                      onPageChange: (page) => setGamesPagination({ key: localGamesKey, page }),
                    }
                  : undefined
              }
            />
          )}
        </PanelWithError>
        <PanelWithError
          value="options"
          error={error}
          type={db}
          header={header}
          missingExplorerToken={missingExplorerToken}
        >
          <ScrollArea flex={1} offsetScrollbars pt="sm">
            {match(db)
              .with("local", () => <LocalOptionsPanel />)
              .with("lch_all", () => <LichessOptionsPanel />)
              .with("lch_master", () => <MasterOptionsPanel />)
              .with("lch_player", () => <LichessPlayerOptionsPanel />)
              .with("rep", () => null)
              .exhaustive()}
          </ScrollArea>
        </PanelWithError>
      </Tabs>
    </Stack>
  );
}

function PanelWithError(props: {
  value: string;
  error: string;
  type: string;
  header: React.ReactNode;
  children: React.ReactNode;
  missingExplorerToken: boolean;
}) {
  const referenceDatabase = useAtomValue(referenceDbAtom);
  const { t } = useTranslation();
  let children = props.children;
  if (props.type === "local" && !referenceDatabase) {
    children = <NoDatabaseWarning />;
  }
  if (props.missingExplorerToken && props.type !== "local") {
    children = (
      <Alert color="yellow">
        {t("Board.Database.ExplorerAuthRequired1")} <Link to="/accounts">Users</Link>{" "}
        {t("Board.Database.ExplorerAuthRequired2")}
      </Alert>
    );
  }
  if (props.error) {
    children = <Alert color="red">{props.error.toString()}</Alert>;
  }

  return (
    <Tabs.Panel
      py="xs"
      px="sm"
      value={props.value}
      flex={1}
      style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}
    >
      {props.header}
      {children}
    </Tabs.Panel>
  );
}

export default memo(DatabasePanel);
