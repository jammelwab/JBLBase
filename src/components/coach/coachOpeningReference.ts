import { resolve } from "@tauri-apps/api/path";
import { fetch } from "@tauri-apps/plugin-http";
import { getDefaultStore } from "jotai";
import { commands } from "@/bindings";
import { sessionsAtom } from "@/state/atoms";
import { getDatabasesDir } from "@/utils/directories";
import { searchPosition } from "@/utils/db";
import { apiHeaders } from "@/utils/http";
import { lichessMoveCounts, masterMoveCounts } from "@/utils/repertoireExplorer";
import type { LineColor } from "./coachLines";
import type { OpeningReference } from "./coachOpenings";

// Referenz beim Aufbauen (1.2.56): welche Züge die Referenz in einer Stellung
// spielt. Ein Lichess-Spieler wird dafür einmal als Datenbank geladen (seine
// letzten Partien in der gewählten Farbe), danach geht alles ohne Internet.

export type RefMove = {
    san: string;
    games: number;
    // Ergebnis aus Sicht der eigenen Farbe in Prozent, wenn bekannt
    score: number | null;
};

// So viele Partien eines Spielers werden geladen (die neuesten)
export const PLAYER_GAMES = 2000;
const LIVE_PERFS = "bullet,blitz,rapid,classical";

function lichessToken(): string | null {
    const sessions = getDefaultStore().get(sessionsAtom);
    return sessions.find((s) => s.lichess?.accessToken)?.lichess?.accessToken ?? null;
}

// Ergebnis aus Sicht der Farbe
export function scoreFor(
    color: LineColor,
    stat: { white: number; draw: number; black: number },
): number | null {
    const total = stat.white + stat.draw + stat.black;
    if (total === 0) return null;
    const wins = color === "white" ? stat.white : stat.black;
    return Math.round(((wins + stat.draw / 2) / total) * 100);
}

// Züge in einer Datenbank; mit Spieler nur seine Partien in dieser Farbe
export async function databaseMoves(
    path: string,
    fen: string,
    color: LineColor,
    player?: string,
): Promise<RefMove[]> {
    const [openings] = await searchPosition(
        {
            path,
            ...(player
                ? { player1: player, sides: color === "white" ? "WhiteBlack" : "BlackWhite" }
                : {}),
            position: { fen, type_: "exact" },
        },
        "coach-opening",
    );
    return openings
        .filter((o) => o.move !== "*")
        .map((o) => ({ san: o.move, games: o.total, score: scoreFor(color, o) }))
        .sort((a, b) => b.games - a.games);
}

const cache = new Map<string, Promise<RefMove[]>>();

// Was die Referenz in dieser Stellung spielt, häufigste Züge zuerst
export function referenceMoves(
    ref: OpeningReference,
    fen: string,
    color: LineColor,
): Promise<RefMove[]> {
    const key = `${JSON.stringify(ref)} ${color} ${fen}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const promise = (async (): Promise<RefMove[]> => {
        switch (ref.kind) {
            case "player":
                if (!ref.path) return [];
                return databaseMoves(ref.path, fen, color, ref.name);
            case "database":
                return databaseMoves(ref.path, fen, color);
            case "masters":
                return (await masterMoveCounts(fen)).map((m) => ({ ...m, score: null }));
            case "lichess":
                return (await lichessMoveCounts(fen)).map((m) => ({ ...m, score: null }));
        }
    })();
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
    return promise;
}

export function clearReferenceCache() {
    cache.clear();
}

// Braucht die Referenz ein verbundenes Lichess-Konto?
export function needsLichessLogin(ref: OpeningReference): boolean {
    return ref.kind === "masters" || ref.kind === "lichess";
}

// Lichess bremst nach zu vielen Anfragen (429) für etwa eine Minute
export class LichessRateLimitError extends Error {
    constructor() {
        super("Lichess 429: too many requests");
        this.name = "LichessRateLimitError";
    }
}

export type LichessPlayer = { username: string; games: number; title: string | null };

// Gibt es den Spieler auf Lichess? Schreibweise wie auf Lichess, Partienzahl
export async function findLichessPlayer(name: string): Promise<LichessPlayer | null> {
    const clean = name.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(clean)) return null;
    const res = await fetch(`https://lichess.org/api/user/${encodeURIComponent(clean)}`, {
        headers: apiHeaders({ Accept: "application/json" }),
    });
    if (res.status === 404) return null;
    if (res.status === 429) throw new LichessRateLimitError();
    if (!res.ok) throw new Error(`Lichess ${res.status}`);
    const data = (await res.json()) as {
        username?: string;
        title?: string;
        disabled?: boolean;
        count?: { all?: number };
    };
    if (!data.username || data.disabled) return null;
    return { username: data.username, games: data.count?.all ?? 0, title: data.title ?? null };
}

// Dateiname der Referenz-Datenbank eines Spielers
export function playerDatabaseName(name: string, color: LineColor): string {
    return `Referenz ${name} ${color === "white" ? "Weiss" : "Schwarz"}`;
}

export function playerDownloadId(name: string, color: LineColor): string {
    return `coach_reference_${name}_${color}`;
}

// Lädt die letzten Partien des Spielers in dieser Farbe und macht daraus eine
// Datenbank. Fortschritt kommt über events.progressEvent (playerDownloadId).
export async function downloadPlayerGames(
    name: string,
    color: LineColor,
): Promise<{ path: string }> {
    const dir = await getDatabasesDir();
    const title = playerDatabaseName(name, color);
    const pgn = await resolve(dir, `${title}.pgn`);
    const db = await resolve(dir, `${title}.duckdb`);
    const url =
        `https://lichess.org/api/games/user/${encodeURIComponent(name)}` +
        `?color=${color}&max=${PLAYER_GAMES}&perfType=${LIVE_PERFS}&clocks=false&evals=false`;
    const id = playerDownloadId(name, color);
    let res = await commands.downloadFile(id, url, pgn, lichessToken(), false, PLAYER_GAMES * 700);
    // Die Partien sind öffentlich: ein abgelaufenes Lichess-Login darf nicht stören
    if (res.status === "error") res = await commands.downloadFile(id, url, pgn, null, false, null);
    if (res.status === "error") throw new Error(res.error);
    const converted = await commands.convertPgn(
        [pgn],
        db,
        null,
        title,
        `Lichess: ${name}, ${color === "white" ? "Weiß" : "Schwarz"}`,
    );
    if (converted.status === "error") throw new Error(converted.error);
    return { path: db };
}

// Wie viele Partien der Datenbank (des Spielers) die Stellung erreichen
export async function gamesAtPosition(
    path: string,
    fen: string,
    color: LineColor,
    player?: string,
): Promise<number> {
    const moves = await databaseMoves(path, fen, color, player).catch(() => []);
    return moves.reduce((sum, m) => sum + m.games, 0);
}
