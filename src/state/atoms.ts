import type { DrawShape } from "@lichess-org/chessground/draw";
import type { MantineColor } from "@mantine/core";
import { resolve } from "@tauri-apps/api/path";
import { exists, mkdir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { parseUci } from "chessops";
import { INITIAL_FEN, makeFen } from "chessops/fen";
import equal from "fast-deep-equal";
import { atom, getDefaultStore, type PrimitiveAtom, type SetStateAction } from "jotai";
import {
    atomFamily,
    atomWithDefault,
    atomWithStorage,
    createJSONStorage,
    unwrap,
} from "jotai/utils";
import type { AtomFamily } from "jotai/vanilla/utils/atomFamily";
import type { AsyncStorage, AsyncStringStorage } from "jotai/vanilla/utils/atomWithStorage";
import type { ReviewLog } from "ts-fsrs";
import { z } from "zod";
import type { BestMoves, GoMode } from "@/bindings";
import { DEFAULT_TIME_CONTROL, type OpponentSettings } from "@/components/boards/OpponentForm";
import type { Position } from "@/components/files/opening";
import type { LocalOptions } from "@/components/panels/database/DatabasePanel";
import { positionFromFen, swapMove } from "@/utils/chessops";
import type { SuccessDatabaseInfo } from "@/utils/db";
import { type Engine, type EngineSettings, engineSchema } from "@/utils/engines";
import {
    type LichessGamesOptions,
    lichessGamesOptionsSchema,
    type LichessPlayerOptions,
    lichessPlayerOptionsSchema,
    type MasterGamesOptions,
    masterOptionsSchema,
} from "@/utils/lichess/explorer";
import { getWinChance, normalizeScore } from "@/utils/score";
import { notifyLocalChange } from "@/utils/cloud/syncSignal";
import { deckId, loadDeck, repertoireId, saveDeck, tauriTrainingBackend } from "@/utils/training";
import { genID, type Tab, tabSchema } from "@/utils/tabs";
import { getEnginesDir } from "../utils/directories";
import type { PlayerDatabase } from "@/utils/playerDatabases";
import type { PracticeAutoDifficulty } from "@/utils/practiceGrade";
import type { Session } from "../utils/session";
import { createAsyncZodStorage, createZodStorage } from "./utils";

const zodArray = <Input, Output>(itemSchema: z.ZodType<Output, z.ZodTypeDef, Input>) => {
    const catchValue = {} as never;

    const res = z
        .array(itemSchema.catch(catchValue))
        .transform((a) => a.filter((o): o is Output => o !== catchValue))
        .catch([]);

    return res as z.ZodType<Output[], z.ZodTypeDef, Input[]>;
};

// Tabs

const firstTab: Tab = {
    name: "Tab.NewTab",
    value: genID(),
    type: "new",
    gameOrigin: {
        kind: "none",
    },
};

export const tabsAtom = atomWithStorage<Tab[]>(
    "tabs",
    [firstTab],
    createZodStorage(z.array(tabSchema), sessionStorage),
);

export const activeTabAtom = atomWithStorage<string | null>(
    "activeTab",
    firstTab.value,
    createJSONStorage(() => sessionStorage),
);

export const expandedDirectoriesAtom = atomWithStorage<string[]>(
    "expanded-directories",
    [],
    createZodStorage(z.array(z.string()), sessionStorage),
);

export const currentTabAtom = atom(
    (get) => {
        const tabs = get(tabsAtom);
        const activeTab = get(activeTabAtom);
        return tabs.find((tab) => tab.value === activeTab);
    },
    (get, set, newValue: Tab | ((currentTab: Tab) => Tab)) => {
        const tabs = get(tabsAtom);
        const activeTab = get(activeTabAtom);
        const nextValue =
            typeof newValue === "function" ? newValue(get(currentTabAtom)!) : newValue;
        const newTabs = tabs.map((tab) => {
            if (tab.value === activeTab) {
                return nextValue;
            }
            return tab;
        });
        set(tabsAtom, newTabs);
    },
);

// Directories
export const storedDocumentDirAtom = atomWithStorage<string>("document-dir", "", undefined, {
    getOnInit: true,
});
export const storedDatabasesDirAtom = atomWithStorage<string>("databases-dir", "", undefined, {
    getOnInit: true,
});
export const storedEnginesDirAtom = atomWithStorage<string>("engines-dir", "", undefined, {
    getOnInit: true,
});
export const storedPuzzlesDirAtom = atomWithStorage<string>("puzzles-dir", "", undefined, {
    getOnInit: true,
});

async function ensureParentDir(path: string): Promise<void> {
    const separator = path.includes("\\") ? "\\" : "/";
    const lastSeparator = path.lastIndexOf(separator);
    if (lastSeparator === -1) return;

    const parentDir = path.slice(0, lastSeparator);
    if (!parentDir) return;

    if (!(await exists(parentDir))) {
        await mkdir(parentDir, { recursive: true });
    }
}

async function getEnginesStoragePath(key: string): Promise<string> {
    const enginesDir = await getEnginesDir();
    const filename = key.replace(/^engines[\\/]/, "");
    return resolve(enginesDir, filename);
}

const enginesFileStorage: AsyncStringStorage = {
    async getItem(key) {
        try {
            return await readTextFile(await getEnginesStoragePath(key));
        } catch {
            return null;
        }
    },
    async setItem(key, newValue) {
        const path = await getEnginesStoragePath(key);
        await ensureParentDir(path);
        await writeTextFile(path, newValue);
    },
    async removeItem(key) {
        const path = await getEnginesStoragePath(key);
        try {
            await writeTextFile(path, "[]");
        } catch {
            // no-op
        }
    },
};

const enginesSchema = zodArray(engineSchema).transform((engines) => {
    const ids = new Set<string>();

    return engines.map((engine) => {
        if (ids.has(engine.id)) {
            return { ...engine, id: crypto.randomUUID() };
        }
        ids.add(engine.id);
        return engine;
    });
});

export const enginesAtom = unwrap(
    atomWithStorage<Engine[]>(
        "engines/engines.json",
        [],
        createAsyncZodStorage(enginesSchema, enginesFileStorage) as AsyncStorage<Engine[]>,
    ),
    (prev) => prev,
);

// Settings

export const tableViewAtom = atomWithStorage<boolean>("table-view", false);

export const fontSizeAtom = atomWithStorage(
    "font-size",
    Number.parseInt(document.documentElement.style.fontSize) || 100,
);

export const moveNotationTypeAtom = atomWithStorage<"letters" | "symbols" | "lan">(
    "letters",
    "symbols",
);
export const moveMethodAtom = atomWithStorage<"drag" | "select" | "both">("move-method", "both");
export const pieceAnimationAtom = atomWithStorage<"none" | "fast" | "normal" | "slow">(
    "piece-animation",
    "normal",
);
export const spellCheckAtom = atomWithStorage<boolean>("spell-check", false);
/** Anonymous usage statistics, off unless switched on (see utils/usageStats.ts). */
export const usageStatsAtom = atomWithStorage<boolean>("usage-stats", false, undefined, {
    getOnInit: true,
});
/** Cloud sync of the position store (see utils/cloud/evalSync.ts). */
export type EvalCloudSyncSettings = {
    enabled: boolean;
    /** Upload results from this depth on. */
    minDepth: number;
    /** Also download the shared store the admins fill. */
    shared: boolean;
};
export const evalCloudSyncAtom = atomWithStorage<EvalCloudSyncSettings>(
    "eval-cloud-sync",
    { enabled: true, minDepth: 20, shared: true },
    undefined,
    { getOnInit: true },
);
/** The one-time question about the usage statistics was answered. */
export const usageStatsAskedAtom = atomWithStorage<boolean>("usage-stats-asked", false, undefined, {
    getOnInit: true,
});
export const moveInputAtom = atomWithStorage<boolean>("move-input", false);
export const showDestsAtom = atomWithStorage<boolean>("show-dests", true);
export const moveHighlightAtom = atomWithStorage<boolean>("move-highlight", true);
export const snapArrowsAtom = atomWithStorage<boolean>("snap-dests", true);
export const showArrowsAtom = atomWithStorage<boolean>("show-arrows", true);
export const showConsecutiveArrowsAtom = atomWithStorage<boolean>("show-consecutive-arrows", false);
export const showVariationArrowsAtom = atomWithStorage<boolean>("show-variation-arrows", true);
export const eraseDrawablesOnClickAtom = atomWithStorage<boolean>(
    "erase-drawables-on-click",
    false,
);
// Ein Rechtsklick ohne Ziehen entfernt alle gezeichneten Pfeile und Kreise (wie das
// Linksklick-Löschen bei Lichess, nur mit der rechten Taste). Kreise malt man dann mit
// Umschalt + Klick oder Rechtsklick mit Umschalt/Alt/Strg.
export const rightClickClearsDrawingsAtom = atomWithStorage<boolean>(
    "right-click-clears-drawings",
    true,
);
export const autoPromoteAtom = atomWithStorage<boolean>("auto-promote", true);
export const autoSaveAtom = atomWithStorage<boolean>("auto-save", true);
export const previewBoardOnHoverAtom = atomWithStorage<boolean>("preview-board-on-hover", true);
export const flipBoardAfterMoveAtom = atomWithStorage<boolean>("flip-board-after-move", true);
export const enableBoardScrollAtom = atomWithStorage<boolean>("board-scroll", true);
export const materialDisplayAtom = atomWithStorage<"diff" | "all" | "none">(
    "material-display",
    "diff",
);
export const defaultPanelTabAtom = atomWithStorage<"analysis" | "database" | "annotate" | "info">(
    "default-panel-tab",
    "info",
    undefined,
    { getOnInit: true },
);
export const forcedEnPassantAtom = atomWithStorage<boolean>("forced-ep", false);
export const showCoordinatesAtom = atomWithStorage<"no" | "edge" | "all">(
    "show-coordinates-v2",
    "no",
    undefined,
    { getOnInit: true },
);
// Brettbeschriftung (a-h, 1-8) in Partien gegen den Coach, unabhängig von
// der allgemeinen Einstellung; standardmäßig an (1.2.14)
export const coachCoordinatesAtom = atomWithStorage<"no" | "edge" | "all">(
    "coach-coordinates",
    "edge",
    undefined,
    { getOnInit: true },
);
export const soundCollectionAtom = atomWithStorage<string>(
    "sound-collection",
    "standard",
    undefined,
    {
        getOnInit: true,
    },
);

export const soundVolumeAtom = atomWithStorage<number>("sound-volume", 0.8, undefined, {
    getOnInit: true,
});

export const pieceSetAtom = atomWithStorage<string>("piece-set", "staunty");
export const boardImageAtom = atomWithStorage<string>("board-image", "gray.svg");
export const is3dAtom = atomWithStorage<boolean>("is-3d", false);
export const primaryColorAtom = atomWithStorage<MantineColor>("mantine-primary-color", "orange");
export const sessionsAtom = atomWithStorage<Session[]>("sessions", []);
export const nativeBarAtom = atomWithStorage<boolean>("native-bar", false);
export const isCompactLayoutAtom = atom<boolean>(false);
export const showSidebarAtom = atomWithStorage<boolean>("show-sidebar", true);
export const showTabBarAtom = atomWithStorage<boolean>("show-tabbar", true);
export const telemetryEnabledAtom = atomWithStorage<boolean>(
    "telemetry-enabled",
    false,
    undefined,
    {
        getOnInit: true,
    },
);

// Recent Files

export type RecentFile = {
    name: string;
    path: string;
    type: "game" | "repertoire" | "tournament" | "puzzle" | "other";
    lastOpened: number;
};

const MAX_RECENT_FILES = 10;

export const recentFilesAtom = atomWithStorage<RecentFile[]>("recent-files", []);

// Paths can reach the list spelled differently (slashes, drive letter case).
export function recentPathKey(path: string) {
    return path.replace(/[\\/]+/g, "/").toLowerCase();
}

function isSameOrInside(path: string, base: string) {
    const p = recentPathKey(path);
    const b = recentPathKey(base);
    return p === b || p.startsWith(b.endsWith("/") ? b : `${b}/`);
}

export const addRecentFileAtom = atom(null, (get, set, file: Omit<RecentFile, "lastOpened">) => {
    const current = get(recentFilesAtom);
    const key = recentPathKey(file.path);
    const filtered = current.filter((f) => recentPathKey(f.path) !== key);
    const updated = [{ ...file, lastOpened: Date.now() }, ...filtered].slice(0, MAX_RECENT_FILES);
    set(recentFilesAtom, updated);
});

/** Keep entries pointing at a file (or a folder's files) after it was renamed or moved. */
export const moveRecentFilesAtom = atom(null, (get, set, move: { from: string; to: string }) => {
    const current = get(recentFilesAtom);
    if (!current.some((f) => isSameOrInside(f.path, move.from))) return;
    const fromLength = move.from.replace(/[\\/]+$/, "").length;
    const updated = current.map((f) => {
        if (!isSameOrInside(f.path, move.from)) return f;
        const path = move.to.replace(/[\\/]+$/, "") + f.path.slice(fromLength);
        const fileName = path.split(/[\\/]/).pop() ?? path;
        return { ...f, path, name: fileName.replace(/\.pgn$/i, "") };
    });
    // A move onto a path that was already in the list must not leave two rows.
    const seen = new Set<string>();
    set(
        recentFilesAtom,
        updated.filter((f) => {
            const key = recentPathKey(f.path);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        }),
    );
});

/** Drop entries for a deleted file, or for every file inside a deleted folder. */
export const removeRecentFilesAtom = atom(null, (get, set, path: string) => {
    const current = get(recentFilesAtom);
    const updated = current.filter((f) => !isSameOrInside(f.path, path));
    if (updated.length !== current.length) set(recentFilesAtom, updated);
});

// Database

export const referenceDbAtom = atomWithStorage<string | null>("reference-database", null);

export const selectedPuzzleDbAtom = atomWithStorage<string | null>("puzzle-db", null);

export type DatabaseConversionState = {
    inProgress: boolean;
    totalGames: number;
    elapsedSeconds: number;
    targetDatabasePath: string | null;
    targetDatabaseTitle: string | null;
    sourceFileName: string | null;
};

export const databaseConversionStateAtom = atomWithStorage<DatabaseConversionState>(
    "database-conversion-state",
    {
        inProgress: false,
        totalGames: 0,
        elapsedSeconds: 0,
        targetDatabasePath: null,
        targetDatabaseTitle: null,
        sourceFileName: null,
    },
    createJSONStorage(() => sessionStorage),
);

export const selectedDatabaseAtom = atomWithStorage<SuccessDatabaseInfo | null>(
    "database-view",
    null,
    createJSONStorage(() => sessionStorage),
);

// Game Settings

export type GameInputColor = "white" | "random" | "black";

export const gameInputColorAtom = atomWithStorage<GameInputColor>("game-input-color", "white");

const defaultPlayerSettings: OpponentSettings = {
    type: "human",
    name: "Player",
    timeControl: DEFAULT_TIME_CONTROL,
    timeUnit: "m",
    incrementUnit: "s",
};
export const gamePlayer1SettingsAtom = atomWithStorage<OpponentSettings>(
    "game-player1-settings",
    defaultPlayerSettings,
);

export const gamePlayer2SettingsAtom = atomWithStorage<OpponentSettings>(
    "game-player2-settings",
    defaultPlayerSettings,
);

export const gameSameTimeControlAtom = atomWithStorage<boolean>("game-same-time-control", true);

export const gameOpeningBookPathAtom = atomWithStorage<string | null>(
    "game-opening-book-path",
    null,
);

export const gameOpeningBookEnabledAtom = atomWithStorage<boolean>(
    "game-opening-book-enabled",
    false,
);

export const gameOpeningBookMaxPlyAtom = atomWithStorage<number>("game-opening-book-max-ply", 40);

function tabValue<T extends object | string | boolean | number | null | undefined>(
    family: AtomFamily<string, PrimitiveAtom<T>>,
) {
    return atom(
        (get) => {
            const tab = get(currentTabAtom);
            if (!tab) throw new Error("No tab selected");
            const atom = family(tab.value);
            return get(atom);
        },
        (get, set, newValue: T | ((currentValue: T) => T)) => {
            const tab = get(currentTabAtom);
            if (!tab) throw new Error("No tab selected");
            const nextValue =
                typeof newValue === "function" ? newValue(get(tabValue(family))) : newValue;
            const atom = family(tab.value);
            set(atom, nextValue);
        },
    );
}

// Puzzles
export const hidePuzzleRatingAtom = atomWithStorage<boolean>("hide-puzzle-rating", false);
export const progressivePuzzlesAtom = atomWithStorage<boolean>("progressive-puzzles", false);
export const jumpToNextPuzzleAtom = atomWithStorage<boolean>("puzzle-jump-immediately", true);
export const trackPuzzleTimeAtom = atomWithStorage<boolean>("track-puzzle-time", true);
export const puzzleRatingRangeAtom = atomWithStorage<[number, number]>(
    "puzzle-ratings",
    [1000, 1500],
);

export const puzzleModeAtom = atomWithStorage<"normal" | "streak">("puzzle-mode", "normal");

// Blind puzzles: seconds the position stays visible before the pieces vanish (0 = off)
export const puzzleBlindSecondsAtom = atomWithStorage<number>(
    "puzzle-blind-seconds",
    0,
    undefined,
    {
        getOnInit: true,
    },
);
export const puzzleBlindSquareNamesAtom = atomWithStorage<boolean>(
    "puzzle-blind-square-names",
    false,
    undefined,
    { getOnInit: true },
);
export const puzzleBlindTextInputAtom = atomWithStorage<boolean>(
    "puzzle-blind-text-input",
    false,
    undefined,
    {
        getOnInit: true,
    },
);

export const puzzleThemeAtom = atomWithStorage<string | null>("puzzle-theme", null);

export const coverageMinGamesAtom = atomWithStorage<number>("coverage-min-games", 50);

// The user's own name for their repertoires. It only lives in the local settings, never in code.
export const mainOwnerAtom = atomWithStorage<string>("repertoire-main-owner", "");

// Which parts of the repertoire page are open: the folder area of each player and color
// and each folder in it. Everything not listed here starts closed.
export const repertoireOpenAtom = atomWithStorage<Record<string, boolean>>(
    "repertoire-page-open",
    {},
);

// Further databases with games of a player (e.g. imported tournament games), each with the
// name the player has there. They count together with the player's accounts.
export const playerDatabasesAtom = atomWithStorage<PlayerDatabase[]>("player-databases", []);

// The player marked "This is me": your own repertoires are compared with their games.
export const myPlayerAtom = atomWithStorage<string>("my-player", "");

export const puzzleTimerFamily = atomFamily((_tab: string) => atom<number | null>(null));
export const currentPuzzleTimerAtom = tabValue(puzzleTimerFamily);

// CP / WDL

export const reportTypeAtom = atom<"CP" | "WDL">("CP");

export const scoreTypeFamily = atomFamily((_engine: string) => atom<"cp" | "wdl">("cp"));

// Per tab settings

export const boardEditingFamily = atomFamily((_tab: string) => atom(false));
export const currentBoardEditingAtom = tabValue(boardEditingFamily);

const threatFamily = atomFamily((_tab: string) => atom(false));
export const currentThreatAtom = tabValue(threatFamily);

const evalOpenFamily = atomFamily((_tab: string) => atom(true));
export const currentEvalOpenAtom = tabValue(evalOpenFamily);

const evalBarDisplayFamily = atomFamily((_tab: string) => atom<"cp" | "wdl">("cp"));
export const currentEvalBarDisplayAtom = tabValue(evalBarDisplayFamily);

const invisibleFamily = atomFamily((_tab: string) => atom(false));
export const currentInvisibleAtom = tabValue(invisibleFamily);

const showCommentsFamily = atomFamily((_tab: string) => atom(true));
export const currentShowCommentsAtom = tabValue(showCommentsFamily);

const showVariationsFamily = atomFamily((_tab: string) => atom(true));
export const currentShowVariationsAtom = tabValue(showVariationsFamily);

// A board shows the tab chosen in Settings until another one is picked (repertoires open
// on "practice")
export const tabFamily = atomFamily((_tab: string) =>
    atomWithDefault<string>((get) => get(defaultPanelTabAtom)),
);
export const currentTabSelectedAtom = tabValue(tabFamily);

const reportModalOpenFamily = atomFamily((_tab: string) => atom(false));
export const currentReportModalOpenAtom = tabValue(reportModalOpenFamily);

const localOptionsFamily = atomFamily((_tab: string) =>
    atom<LocalOptions>({
        path: null,
    }),
);
export const currentLocalOptionsAtom = tabValue(localOptionsFamily);

export const lichessOptionsAtom = atomWithStorage<LichessGamesOptions>(
    "lichess-all-options",
    {
        ratings: [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500],
        speeds: ["bullet", "blitz", "rapid", "classical", "correspondence"],
        color: "white",
    },
    createZodStorage(lichessGamesOptionsSchema, localStorage),
    {
        getOnInit: true,
    },
);

export const masterOptionsAtom = atomWithStorage<MasterGamesOptions>(
    "lichess-master-options",
    {},
    createZodStorage(masterOptionsSchema, localStorage),
    {
        getOnInit: true,
    },
);

// One Lichess player's games (player explorer): name, colour and filters
export const lichessPlayerOptionsAtom = atomWithStorage<LichessPlayerOptions>(
    "lichess-player-options",
    {
        player: "",
        color: "white",
        speeds: ["bullet", "blitz", "rapid", "classical", "correspondence"],
        modes: ["casual", "rated"],
    },
    createZodStorage(lichessPlayerOptionsSchema, localStorage),
    {
        getOnInit: true,
    },
);

// Lichess players looked up in the database panel, newest first
export const recentLichessPlayersAtom = atomWithStorage<string[]>(
    "recent-lichess-players",
    [],
    createJSONStorage(() => localStorage),
    { getOnInit: true },
);

// "rep": your repertoires as a source, their moves in the current position
// "lch_player": the games of one Lichess player
export type DbType = "local" | "lch_all" | "lch_master" | "lch_player" | "rep";
const dbTypeFamily = atomFamily((_tab: string) => atom<DbType>("local"));
export const currentDbTypeAtom = tabValue(dbTypeFamily);

// Which of your own games the analysis board counts when the reference database is one of
// your Chess.com or Lichess accounts: all of them, the ones you had White or Black, or only
// your own moves (your White games where White moves, your Black games where Black moves)
export type OwnGamesFilter = "all" | "white" | "black" | "mine";
export const ownGamesFilterAtom = atomWithStorage<OwnGamesFilter>("own-games-filter", "mine");

// Arrows on the analysis board for the most played Lichess moves (blue) and the repertoire
// moves with the most lines (green), top 3 each
export const explorerArrowsAtom = atomWithStorage<{ lichess: boolean; repertoire: boolean }>(
    "explorer-arrows",
    { lichess: false, repertoire: false },
    createJSONStorage(() => localStorage),
    { getOnInit: true },
);

// Which repertoire the database panel shows with "rep": "mine" (all of your own) or a file path
export const repertoireDbSourceAtom = atomWithStorage<string>(
    "repertoire-db-source",
    "mine",
    createJSONStorage(() => localStorage),
    { getOnInit: true },
);

const dbTabFamily = atomFamily((_tab: string) => atom("stats"));
export const currentDbTabAtom = tabValue(dbTabFamily);

export const analysisTabFamily = atomFamily((_tab: string) => atom("engines"));
export const currentAnalysisTabAtom = tabValue(analysisTabFamily);

const practiceTabFamily = atomFamily((_tab: string) => atom("train"));
export const currentPracticeTabAtom = tabValue(practiceTabFamily);

// Line training talks to the board through this: while it runs, the board hands moves to
// `onMove` instead of adding them to the tree (null = not your turn) and draws `shapes`.
export type LineTrainerBoard = {
    active: boolean;
    onMove: ((san: string) => void) | null;
    shapes: DrawShape[];
};
const lineTrainerBoardFamily = atomFamily((_tab: string) =>
    atom<LineTrainerBoard>({ active: false, onMove: null, shapes: [] }),
);
export const currentLineTrainerBoardAtom = tabValue(lineTrainerBoardFamily);

// Engines whose lines the user folded away in this tab. Stored as the folded ones (not the
// open ones) so an engine that loads later always starts with its lines visible.
const collapsedEnginesFamily = atomFamily((_tab: string) => atom<string[]>([]));
export const currentCollapsedEnginesAtom = tabValue(collapsedEnginesFamily);

export const currentDetachedEngineAtom = atomWithStorage<string | null>("detached-engine", null);

const pgnOptionsFamily = atomFamily((_tab: string) =>
    atom({
        comments: true,
        glyphs: true,
        variations: true,
        extraMarkups: true,
    }),
);
export const currentPgnOptionsAtom = tabValue(pgnOptionsFamily);

const currentPuzzleFamily = atomFamily((_tab: string) => atom(0));
export const currentPuzzleAtom = tabValue(currentPuzzleFamily);

// Game

type GameState = "settingUp" | "playing" | "gameOver";
const gameStateFamily = atomFamily((_tab: string) => atom<GameState>("settingUp"));
export const currentGameStateAtom = tabValue(gameStateFamily);

const playersFamily = atomFamily((_tab: string) =>
    atom<{
        white: OpponentSettings;
        black: OpponentSettings;
    }>({ white: {} as OpponentSettings, black: {} as OpponentSettings }),
);
export const currentPlayersAtom = tabValue(playersFamily);

const gameIdFamily = atomFamily((_tab: string) => atom<string | null>(null));
export const currentGameIdAtom = tabValue(gameIdFamily);

// Practice

export type PracticeData = {
    positions: Position[];
    logs: (ReviewLog & { fen: string })[];
};

type DeckKey = { file: string; game: number };
const sameDeck = (a: DeckKey, b: DeckKey) => a.file === b.file && a.game === b.game;
const emptyDeck = (): PracticeData => ({ positions: [], logs: [] });

type DeckState = { data: PracticeData; loaded: boolean };

// Saves of one deck run one after another, so the review log stays in order.
const deckSaveQueues = new Map<string, Promise<number>>();
// Decks shown right now, so the cloud sync can reload them after a download.
const mountedDecks = new Map<string, DeckKey>();

const deckStateFamily = atomFamily(({ file, game }: DeckKey) => {
    const state = atom<DeckState>({ data: emptyDeck(), loaded: !file });
    state.onMount = (set) => {
        if (!file) return;
        let active = true;
        const key = `${file}\u0000${game}`;
        const loading = loadDeck(tauriTrainingBackend, file, game)
            .catch((e) => {
                console.error("Loading training deck failed", e);
                return null;
            })
            .then((data) => {
                if (active)
                    set((prev) => (prev.loaded ? prev : { data: data ?? prev.data, loaded: true }));
                return data?.logs.length ?? 0;
            });
        if (!deckSaveQueues.has(key)) deckSaveQueues.set(key, loading);
        mountedDecks.set(key, { file, game });
        return () => {
            active = false;
            mountedDecks.delete(key);
        };
    };
    return state;
}, sameDeck);

/** True once the saved deck has been loaded (or there is none). */
export const deckLoadedFamily = atomFamily(
    (key: DeckKey) => atom((get) => get(deckStateFamily(key)).loaded),
    sameDeck,
);

export const deckAtomFamily = atomFamily(
    (key: DeckKey) =>
        atom(
            (get) => get(deckStateFamily(key)).data,
            (get, set, update: SetStateAction<PracticeData>) => {
                const prev = get(deckStateFamily(key));
                const next = typeof update === "function" ? update(prev.data) : update;
                set(deckStateFamily(key), { data: next, loaded: true });
                if (!key.file) return;
                const queueKey = `${key.file}\u0000${key.game}`;
                const queue = deckSaveQueues.get(queueKey) ?? Promise.resolve(0);
                deckSaveQueues.set(
                    queueKey,
                    queue.then((persisted) =>
                        saveDeck(
                            tauriTrainingBackend,
                            key.file,
                            key.game,
                            prev.data,
                            next,
                            persisted,
                        ).then(
                            (count) => {
                                notifyLocalChange();
                                return count;
                            },
                            (e) => {
                                console.error("Saving training deck failed", e);
                                return persisted;
                            },
                        ),
                    ),
                );
            },
        ),
    sameDeck,
);

/**
 * Loads the given decks again from the training store, after the cloud sync
 * changed them. Runs after pending saves of the same deck.
 */
export async function reloadTrainingDecks(deckIds: string[]) {
    const changed = new Set(deckIds);
    const store = getDefaultStore();
    for (const [queueKey, key] of mountedDecks) {
        const id = await repertoireId(tauriTrainingBackend, key.file, false);
        if (!id || !changed.has(deckId(id, key.game))) continue;
        const queue = deckSaveQueues.get(queueKey) ?? Promise.resolve(0);
        deckSaveQueues.set(
            queueKey,
            queue.then(async (persisted) => {
                const data = await loadDeck(tauriTrainingBackend, key.file, key.game).catch(
                    () => null,
                );
                if (!data) return persisted;
                store.set(deckStateFamily(key), { data, loaded: true });
                return data.logs.length;
            }),
        );
    }
}

export type PracticePhase =
    | "idle" // Not practicing
    | "waiting" // Waiting for user to make a move
    | "correct" // Move was correct, waiting for quality rating
    | "incorrect"; // Move was incorrect, showing feedback

export type PracticeState = {
    phase: PracticePhase;
    currentFen?: string;
    answer?: string;
    playedMove?: string;
    timeTaken?: number;
    positionIndex?: number;
    /** Wrong tries on the current card (a second wrong try shows the solution). */
    wrongTries?: number;
    /** Square of the piece to move, shown after the first wrong try. */
    hintSquare?: string;
};

export const practiceStateFamily = atomFamily((_tab: string) =>
    atom<PracticeState>({ phase: "idle" }),
);
export const practiceStateAtom = tabValue(practiceStateFamily);

export type PracticeSessionStats = {
    mode: "anki" | "full";
    remainingPositions: number[];
    correct: number;
    incorrect: number;
    streak: number;
    bestStreak: number;
};

const practiceSessionStatsFamily = atomFamily((_tab: string) =>
    atom<PracticeSessionStats>({
        mode: "anki",
        remainingPositions: [],
        correct: 0,
        incorrect: 0,
        streak: 0,
        bestStreak: 0,
    }),
);
export const practiceSessionStatsAtom = tabValue(practiceSessionStatsFamily);

// New key so the time-based grading is on for everyone after the update.
export const practiceAutoDifficultyAtom = atomWithStorage<PracticeAutoDifficulty>(
    "practice-auto-difficulty-v2",
    "time",
);

/** Pause after a correct move before the next position comes, in ms. */
export const practiceAdvanceDelayAtom = atomWithStorage<number>("practice-advance-delay", 2000);

const practiceCardStartTimeFamily = atomFamily((_tab: string) => atom<number>(0));
export const practiceCardStartTimeAtom = tabValue(practiceCardStartTimeFamily);

export const engineMovesFamily = atomFamily(
    ({ tab: _tab, engine: _engine }: { tab: string; engine: string }) =>
        atom<Map<string, BestMoves[]>>(new Map()),
    (a, b) => a.tab === b.tab && a.engine === b.engine,
);

export const engineProgressFamily = atomFamily(
    ({ tab: _tab, engine: _engine }: { tab: string; engine: string }) => atom<number>(0),
    (a, b) => a.tab === b.tab && a.engine === b.engine,
);

// returns the best moves of each engine for the current position
export const bestMovesFamily = atomFamily(
    ({ fen, gameMoves }: { fen: string; gameMoves: string[] }) =>
        atom<Map<number, { pv: string[]; winChance: number }[]>>((get) => {
            const tab = get(activeTabAtom);
            if (!tab) return new Map();
            const engines = get(enginesAtom);
            if (!engines) return new Map();
            const bestMoves = new Map<number, { pv: string[]; winChance: number }[]>();
            let n = 0;
            for (const engine of engines.filter((e) => e.loaded)) {
                const engineMoves = get(engineMovesFamily({ tab, engine: engine.id }));
                const [pos] = positionFromFen(fen);
                let finalFen = INITIAL_FEN;
                if (pos) {
                    for (const move of gameMoves) {
                        const m = parseUci(move);
                        pos.play(m!);
                    }
                    finalFen = makeFen(pos.toSetup());
                }
                const moves =
                    engineMoves.get(`${swapMove(finalFen)}:`) ||
                    engineMoves.get(`${fen}:${gameMoves.join(",")}`);
                if (moves && moves.length > 0) {
                    const bestWinChange = getWinChance(
                        normalizeScore(moves[0].score.value, pos?.turn || "white"),
                    );
                    bestMoves.set(
                        n,
                        moves.reduce<{ pv: string[]; winChance: number }[]>((acc, m) => {
                            const winChance = getWinChance(
                                normalizeScore(m.score.value, pos?.turn || "white"),
                            );
                            if (bestWinChange - winChance < 10) {
                                acc.push({ pv: m.uciMoves, winChance });
                            }
                            return acc;
                        }, []),
                    );
                }
                n++;
            }
            return bestMoves;
        }),
    (a, b) => a.fen === b.fen && equal(a.gameMoves, b.gameMoves),
);

export const firstEngineWithLinesFamily = atomFamily(
    ({ fen, gameMoves }: { fen: string; gameMoves: string[] }) =>
        atom<string | null>((get) => {
            const tab = get(activeTabAtom);
            if (!tab) return null;
            const engines = get(enginesAtom);
            if (!engines) return null;

            const [pos] = positionFromFen(fen);
            let finalFen = INITIAL_FEN;
            if (pos) {
                for (const move of gameMoves) {
                    const m = parseUci(move);
                    if (m) pos.play(m);
                }
                finalFen = makeFen(pos.toSetup());
            }

            for (const engine of engines.filter((e) => e.loaded)) {
                const engineMoves = get(engineMovesFamily({ tab, engine: engine.id }));
                const moves =
                    engineMoves.get(`${swapMove(finalFen)}:`) ||
                    engineMoves.get(`${fen}:${gameMoves.join(",")}`);

                if (moves && moves.length > 0) {
                    return engine.id;
                }
            }
            return null;
        }),
    (a, b) => a.fen === b.fen && equal(a.gameMoves, b.gameMoves),
);

export const tabEngineSettingsFamily = atomFamily(
    ({
        tab: _tab,
        engineId: _engineId,
        defaultSettings,
        defaultGo,
    }: {
        tab: string;
        engineId: string;
        defaultSettings?: EngineSettings;
        defaultGo?: GoMode;
    }) => {
        return atom<{
            enabled: boolean;
            settings: EngineSettings;
            go: GoMode;
            synced: boolean;
        }>({
            enabled: false,
            settings: defaultSettings || [],
            go: defaultGo || { t: "Infinite" },
            synced: true,
        });
    },
    (a, b) => a.tab === b.tab && a.engineId === b.engineId,
);

export const allEnabledAtom = atom((get) => {
    const engines = get(enginesAtom);
    if (!engines) return false;

    const v = engines
        .filter((e) => e.loaded)
        .every((engine) => {
            const atom = tabEngineSettingsFamily({
                tab: get(activeTabAtom)!,
                engineId: engine.id,
                defaultSettings: engine.type === "local" ? engine.settings || [] : undefined,
                defaultGo: engine.go ?? undefined,
            });
            return get(atom).enabled;
        });

    return v;
});

export const enableAllAtom = atom(null, (get, set, value: boolean) => {
    const engines = get(enginesAtom);
    if (!engines) return;

    for (const engine of engines.filter((e) => e.loaded)) {
        const atom = tabEngineSettingsFamily({
            tab: get(activeTabAtom)!,
            engineId: engine.id,
            defaultSettings: engine.type === "local" ? engine.settings || [] : undefined,
            defaultGo: engine.go ?? undefined,
        });
        set(atom, { ...get(atom), enabled: value });
    }
});
