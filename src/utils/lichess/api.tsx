import type { Color } from "@lichess-org/chessground/types";
import { notifications } from "@mantine/notifications";
import { IconX } from "@tabler/icons-react";
import { resolve } from "@tauri-apps/api/path";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { fetch } from "@tauri-apps/plugin-http";
import { error } from "@tauri-apps/plugin-log";
import { parseUci } from "chessops";
import { makeFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import i18n from "i18next";
import {
  type BestMoves,
  commands,
  type EngineOptions,
  type GoMode,
  type NormalizedGame,
} from "@/bindings";
import { isRejectedToken } from "@/utils/accountSync";
import { parsePGN, uciNormalize } from "@/utils/chess";
import { positionFromFen } from "@/utils/chessops";
import { apiHeaders } from "@/utils/http";
import {
  getLichessGamesQueryParams,
  getLichessPlayerQueryParams,
  getMasterGamesQueryParams,
  type LichessGamesOptions,
  type LichessPlayerOptions,
  type MasterGamesOptions,
} from "@/utils/lichess/explorer";
import { countMainPly } from "@/utils/treeReducer";
import { getDatabasesDir } from "../directories";

const baseURL = "https://lichess.org/api";
const explorerURL = "https://explorer.lichess.org";
const tablebaseURL = "https://tablebase.lichess.org";

export const MIN_DATE = new Date(1952, 0, 1);

export type TablebaseCategory =
  | "win"
  | "unknown"
  | "maybe-win"
  | "cursed-win"
  | "draw"
  | "blessed-loss"
  | "maybe-loss"
  | "loss";

type TablebaseData = {
  checkmate: boolean;
  stalemate: boolean;
  variant_win: boolean;
  variant_loss: boolean;
  insufficient_material: boolean;
  dtz: number;
  precise_dtz: number;
  dtm: number;
  category: TablebaseCategory;
  moves: TablebaseMove[];
};

export type TablebaseMove = {
  uci: string;
  san: string;
  zeroing: boolean;
  checkmate: boolean;
  stalemate: boolean;
  variant_win: boolean;
  variant_loss: boolean;
  insufficient_material: boolean;
  dtz: number;
  precise_dtz: number;
  dtm: number;
  category: TablebaseCategory;
};

type LichessPerf = {
  games: number;
  rating: number;
  rd: number;
  prog: number;
  prov: boolean;
};

export type LichessAccount = {
  id: string;
  username: string;
  perfs?: {
    chess960?: LichessPerf;
    atomic?: LichessPerf;
    racingKings?: LichessPerf;
    ultraBullet?: LichessPerf;
    blitz?: LichessPerf;
    kingOfTheHill?: LichessPerf;
    bullet?: LichessPerf;
    correspondence?: LichessPerf;
    horde?: LichessPerf;
    puzzle?: LichessPerf;
    classical?: LichessPerf;
    rapid?: LichessPerf;
    storm?: {
      runs: number;
      score: number;
    };
  };
  createdAt: number;
  disabled: boolean;
  tosViolation: boolean;
  profile: {
    country: string;
    location: string;
    bio: string;
    firstName: string;
    lastName: string;
    fideRating: number;
    uscfRating: number;
    ecfRating: number;
    links: string;
  };
  seenAt: number;
  patron: boolean;
  verified: boolean;
  playTime: {
    total: number;
    tv: number;
  };
  title: string;
  url: string;
  playing: string;
  completionRate: number;
  count: {
    all: number;
    rated: number;
    ai: number;
    draw: number;
    drawH: number;
    loss: number;
    lossH: number;
    win: number;
    winH: number;
    bookmark: number;
    playing: number;
    import: number;
    me: number;
  };
  streaming: boolean;
  followable: boolean;
  following: boolean;
  blocking: boolean;
  followsYou: boolean;
};

type PositionGames = {
  uci: string;
  id: string;
  winner: string | null;
  speed: string;
  mode: string;
  black: {
    name: string;
    rating: number;
  };
  white: {
    name: string;
    rating: number;
  };
  year: number;
  month: string;
}[];

export async function convertToNormalized(data: PositionGames): Promise<NormalizedGame[]> {
  const results = await Promise.allSettled(
    data.map(async (game, i) => {
      const pgn = await getLichessGame(game.id);
      const { headers, root } = await parsePGN(pgn);
      const normalized: NormalizedGame = {
        ...headers,
        id: i,
        moves: pgn,
        ply_count: countMainPly(root),
        // ply_count: root,
      };
      return normalized;
    }),
  );
  return results
    .filter((r) => r.status === "fulfilled")
    .map((r) => (r as PromiseFulfilledResult<NormalizedGame>).value);
}

export type PositionData = {
  white: number;
  black: number;
  draws: number;
  moves: {
    uci: string;
    san: string;
    averageRating: number;
    white: number;
    black: number;
    draws: number;
  }[];
  recentGames?: PositionGames;
  topGames?: PositionGames;
};

export async function getLichessAccount({
  token,
  username,
}: {
  token?: string;
  username?: string;
}): Promise<LichessAccount | null> {
  let response: Response;
  if (token) {
    response = await fetch(`${baseURL}/account`, {
      method: "GET",
      headers: apiHeaders({ Authorization: `Bearer ${token}` }),
    });
    if (response.status === 401 && username) {
      // Expired or revoked login: the public profile has the same numbers.
      response = await fetch(`${baseURL}/user/${username}`, { headers: apiHeaders() });
    }
  } else {
    const url = `${baseURL}/user/${username}`;
    response = await fetch(url, { headers: apiHeaders() });
  }
  if (!response.ok) {
    error(`Failed to fetch Lichess account: ${response.status} ${response.url}`);
    notifications.show({
      title: "Failed to fetch Lichess account",
      message: `Could not find account "${username}" on lichess.org`,
      color: "red",
      icon: <IconX />,
    });
    return null;
  }
  return response.json();
}

export async function getBestMoves(
  _tab: string,
  _goMode: GoMode,
  options: EngineOptions,
): Promise<[number, BestMoves[]] | null> {
  const [pos] = positionFromFen(options.fen);
  if (!pos) {
    return null;
  }
  for (const uci of options.moves) {
    const m = parseUci(uci);
    if (!m) {
      return null;
    }
    pos.play(m);
  }
  const data = await getCloudEvaluation(
    makeFen(pos.toSetup()),
    Number.parseInt(options.extraOptions.find((o) => o.name === "MultiPV")?.value ?? "1"),
  );
  return [
    100,
    data.pvs?.map((m, i) => {
      const uciMoves = m.moves.split(" ");
      const posCopy = pos.clone();
      const normalizedUciMoves: string[] = [];

      const sanMoves = uciMoves.map((m) => {
        const move = parseUci(m)!;
        const san = makeSan(posCopy, move);
        normalizedUciMoves.push(uciNormalize(posCopy, move));
        posCopy.play(move);
        return san;
      });

      return {
        score: {
          value: "cp" in m ? { type: "cp", value: m.cp } : { type: "mate", value: m.mate },
          wdl: null,
        },
        nodes: data.knodes * 1000,
        depth: data.depth,
        multipv: i + 1,
        nps: 0,
        sanMoves,
        uciMoves: normalizedUciMoves,
      };
    }) ?? [],
  ];
}

const cache = new Map<string, LichessCloudData>();

type LichessCloudData = {
  fen: string;
  knodes: number;
  depth: number;
  pvs: (LichessCp | LichessMate)[];
};

type LichessCp = {
  cp: number;
  moves: string;
};

type LichessMate = {
  mate: number;
  moves: string;
};

async function getCloudEvaluation(fen: string, multipv: number): Promise<LichessCloudData> {
  if (cache.has(`${fen}-${multipv}`)) {
    return cache.get(`${fen}-${multipv}`)!;
  }
  const url = new URL(`${baseURL}/cloud-eval`);
  url.searchParams.append("fen", fen);
  url.searchParams.append("multiPv", multipv.toString());

  const response = await fetch(url.toString(), { headers: apiHeaders() });
  const data = (await response.json()) as LichessCloudData;
  cache.set(`${fen}-${multipv}`, data);
  return data;
}

export async function getLichessGames(
  fen: string,
  options: LichessGamesOptions,
  token?: string,
): Promise<PositionData> {
  // Always the whole Lichess database: one player's games are getLichessPlayerGames
  const url = `${explorerURL}/lichess?${getLichessGamesQueryParams(fen, { ...options, player: undefined })}`;
  const res = await fetch(url, {
    headers: apiHeaders(
      token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : undefined,
    ),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Lichess games: ${res.status} ${res.statusText}`);
  }
  return await res.json();
}

/**
 * One Lichess player's games in a position, from the player explorer. Lichess answers with
 * newline separated JSON: while it indexes the player's games, every line is a newer, fuller
 * count of the same position. `onProgress` gets each of them, the last one is returned.
 */
export async function getLichessPlayerGames(
  fen: string,
  options: LichessPlayerOptions,
  token?: string,
  onProgress?: (data: PositionData) => void,
): Promise<PositionData> {
  const url = `${explorerURL}/player?${getLichessPlayerQueryParams(fen, options)}`;
  const res = await fetch(url, {
    headers: apiHeaders(token ? { Authorization: `Bearer ${token}` } : undefined),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch player games: ${res.status} ${res.statusText}`);
  }
  let last: PositionData | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    try {
      last = JSON.parse(line) as PositionData;
      onProgress?.(last);
    } catch {
      // a line cut off by the end of the stream; the one before it stays
    }
  };
  const reader = res.body?.getReader();
  if (reader) {
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(take);
      if (done) break;
    }
    take(buffer);
  } else {
    (await res.text()).split("\n").forEach(take);
  }
  if (!last) throw new Error("Lichess: empty answer from the player explorer");
  return last;
}

export async function getMasterGames(
  fen: string,
  options: MasterGamesOptions,
  token?: string,
): Promise<PositionData> {
  const url = `${explorerURL}/masters?${getMasterGamesQueryParams(fen, options)}`;
  const res = await fetch(url, {
    headers: apiHeaders(
      token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : undefined,
    ),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch master games: ${res.status} ${res.statusText}`);
  }
  return await res.json();
}

export async function getPlayerGames(fen: string, player: string, color: Color, token?: string) {
  const res = await fetch(`${explorerURL}/player?fen=${fen}&player=${player}&color=${color}`, {
    headers: apiHeaders(
      token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : undefined,
    ),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch player games: ${res.status} ${res.statusText}`);
  }
  return await res.json();
}

/**
 * How far back correspondence games are fetched again on an update: they are
 * only exported once they have ended, but `since` filters by their start, so
 * one that started before the newest game in the database would be missed
 * (#101). Games already in the database are skipped on import.
 */
export const CORRESPONDENCE_LOOKBACK_MS = 365 * 24 * 60 * 60 * 1000;

const LIVE_PERF_TYPES = "ultraBullet,bullet,blitz,rapid,classical";

/** URLs to fetch for an update since `timestamp` (start of the newest game), or all games. */
export function lichessGameUrls(player: string, timestamp: number | null): string[] {
  const base = `${baseURL}/games/user/${encodeURIComponent(player)}?sort=dateAsc`;
  if (!timestamp) return [`${base}&perfType=${LIVE_PERF_TYPES},correspondence`];
  return [
    `${base}&perfType=${LIVE_PERF_TYPES}&since=${timestamp}`,
    `${base}&perfType=correspondence&since=${Math.max(0, timestamp - CORRESPONDENCE_LOOKBACK_MS)}`,
  ];
}

/** Downloads the games into PGN files and returns them. */
export async function downloadLichess(
  player: string,
  timestamp: number | null,
  games: number,
  _setProgress: (progress: number) => void,
  token?: string,
): Promise<string[]> {
  const files: string[] = [];
  let login = token ?? null;
  for (const [i, url] of lichessGameUrls(player, timestamp).entries()) {
    const path = await resolve(
      await getDatabasesDir(),
      i === 0 ? `${player}_lichess.pgn` : `${player}_lichess_${i}.pgn`,
    );
    // Start from an empty file: after a failed download the games of the
    // previous download must not be imported again.
    await writeTextFile(path, "", { append: false });

    const download = (withToken: string | null) =>
      commands.downloadFile(
        `lichess_${player}`,
        url,
        path,
        withToken,
        // The card is finished only after the games are in the database.
        false,
        i === 0 && games > 0 ? games * 900 : null, // approx. size of a game
      );

    let res = await download(login);
    if (res.status === "error" && login && isRejectedToken(res.error)) {
      // The games are public: an expired login must not block the download.
      error(`Lichess rejected the token of ${player}, downloading without it`);
      login = null;
      res = await download(null);
    }
    if (res.status === "error") {
      error(`Failed to download Lichess games for ${player}: ${res.error}`);
      throw new Error(
        i18n.t("Home.Accounts.LichessDownloadFailed", {
          player,
          error: res.error,
          interpolation: { escapeValue: false },
        }),
      );
    }
    files.push(path);
  }
  return files;
}

export async function getLichessGame(gameId: string): Promise<string> {
  // /game/export/{id} sends requests without a login to the sign-up page,
  // the export by ids still answers anonymously.
  const id = gameId.slice(0, 8);
  const response = await fetch(`${baseURL}/games/export/_ids`, {
    method: "POST",
    headers: apiHeaders({ Accept: "application/x-chess-pgn", "Content-Type": "text/plain" }),
    body: id,
  });
  if (!response.ok) {
    throw new Error(
      `Failed to load lichess game ${gameId} - ${response.status} ${response.statusText}`,
    );
  }
  const pgn = await response.text();
  if (!pgn.trim().startsWith("[")) {
    throw new Error(`Lichess game ${gameId} not found`);
  }
  return pgn;
}

export async function getTablebaseInfo(fen: string): Promise<TablebaseData> {
  const res = await fetch(`${tablebaseURL}/standard?fen=${fen}`, {
    headers: apiHeaders(),
  });
  if (!res.ok) {
    throw new Error(`Failed to load tablebase info for ${fen}.`);
  }
  return res.json();
}

export async function getFidePlayer(query: string) {
  if (!Number.isNaN(Number(query))) {
    const res = await fetch(`${baseURL}/fide/player/${query}`, {
      headers: apiHeaders({
        Accept: "application/json",
      }),
    });
    if (res.ok) {
      return await res.json();
    }
  } else {
    const res = await fetch(`${baseURL}/fide/player?q=${query}`, {
      headers: apiHeaders({
        Accept: "application/json",
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return data[0];
    }
  }
  throw new Error("Player not found");
}
