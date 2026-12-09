import { atomWithStorage } from "jotai/utils";
import type { LineColor } from "@/components/coach/coachLines";
import { fetch } from "@tauri-apps/plugin-http";
import { apiHeaders } from "@/utils/http";
import type { IdolId, IdolOpening } from "./idolsData";
import { openingMoves } from "./idolsData";

// Partien der Idole (1.2.67): die letzten Lichess-Partien eines Idols, davon
// bleiben die Gambits und die Partien in seinen Eröffnungen auf dem Gerät.

export type IdolGame = {
    id: string;
    white: string;
    black: string;
    // Farbe des Idols
    color: LineColor;
    // "win" | "loss" | "draw" aus Sicht des Idols
    result: "win" | "loss" | "draw";
    opening: string;
    eco: string;
    speed: string;
    moves: string[];
    // Millisekunden
    played: number;
};

export type OpeningCount = { name: string; color: LineColor; games: number; score: number };

export type IdolGamesState = {
    account: string;
    fetched: number;
    // So viele Partien wurden durchgesehen
    seen: { white: number; black: number };
    games: IdolGame[];
    // Wie oft das Idol die vorgeschlagenen Eröffnungen gespielt hat (Schlüssel: Name)
    counts: Record<string, number>;
    // Seine häufigsten Gambits in den geladenen Partien
    topGambits: OpeningCount[];
};

// So viele Partien werden geholt; davon bleiben höchstens MAX_KEPT
export const FETCH_GAMES = 600;
export const MAX_KEPT = 250;
const PERFS = "blitz,rapid,classical";

export const idolGamesAtom = atomWithStorage<Partial<Record<IdolId, IdolGamesState>>>(
    "jbl-idol-games",
    {},
);

// Eigenes Konto für ein Idol ohne bekanntes (z. B. Schrantz), vom Nutzer eingetragen
export const idolAccountAtom = atomWithStorage<Partial<Record<IdolId, string>>>(
    "jbl-idol-accounts",
    {},
);

type LichessJsonGame = {
    id?: string;
    speed?: string;
    createdAt?: number;
    winner?: "white" | "black";
    status?: string;
    moves?: string;
    variant?: string;
    initialFen?: string;
    opening?: { eco?: string; name?: string };
    players?: {
        white?: { user?: { name?: string } };
        black?: { user?: { name?: string } };
    };
};

/** Liest die NDJSON-Antwort von /api/games/user; kaputte Zeilen fallen weg. */
export function parseIdolGames(ndjson: string, account: string): IdolGame[] {
    const me = account.toLowerCase();
    const out: IdolGame[] = [];
    for (const line of ndjson.split("\n")) {
        if (!line.trim()) continue;
        let g: LichessJsonGame;
        try {
            g = JSON.parse(line) as LichessJsonGame;
        } catch {
            continue;
        }
        if (!g.id || !g.moves) continue;
        if (g.variant && g.variant !== "standard") continue;
        if (g.initialFen) continue;
        const white = g.players?.white?.user?.name ?? "?";
        const black = g.players?.black?.user?.name ?? "?";
        const color: LineColor | null =
            white.toLowerCase() === me ? "white" : black.toLowerCase() === me ? "black" : null;
        if (!color) continue;
        const result = !g.winner ? "draw" : g.winner === color ? "win" : "loss";
        out.push({
            id: g.id,
            white,
            black,
            color,
            result,
            opening: g.opening?.name ?? "",
            eco: g.opening?.eco ?? "",
            speed: g.speed ?? "",
            moves: g.moves.split(" ").filter(Boolean),
            played: g.createdAt ?? 0,
        });
    }
    return out;
}

export function isGambit(name: string): boolean {
    return /gambit/i.test(name);
}

function startsWith(moves: string[], prefix: string[]): boolean {
    return prefix.length <= moves.length && prefix.every((m, i) => moves[i] === m);
}

/** Spielt die Partie die Eröffnung, mit dem Idol auf der richtigen Seite? */
export function playsOpening(game: IdolGame, opening: IdolOpening): boolean {
    return game.color === opening.color && startsWith(game.moves, openingMoves(opening));
}

/** Wie oft jede vorgeschlagene Eröffnung vorkommt. */
export function countOpenings(games: IdolGame[], openings: IdolOpening[]): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const o of openings) counts[o.name] = games.filter((g) => playsOpening(g, o)).length;
    return counts;
}

function points(g: IdolGame): number {
    return g.result === "win" ? 1 : g.result === "draw" ? 0.5 : 0;
}

/**
 * Die häufigsten Gambits, die das Idol selbst spielt (es hat die Gambit-Seite).
 * Name bis zum Komma, die Untervariante zählt zur Variante. Ergebnis in Prozent.
 */
export function topGambits(games: IdolGame[], max = 8): OpeningCount[] {
    const by = new Map<string, { color: LineColor; games: number; points: number }>();
    for (const g of games) {
        if (!isGambit(g.opening)) continue;
        if (gambitSide(g.opening) !== g.color) continue;
        const name = g.opening.split(",")[0].trim();
        const key = `${name}|${g.color}`;
        const prev = by.get(key) ?? { color: g.color, games: 0, points: 0 };
        by.set(key, { ...prev, games: prev.games + 1, points: prev.points + points(g) });
    }
    return [...by.entries()]
        .map(([key, v]) => ({
            name: key.split("|")[0],
            color: v.color,
            games: v.games,
            score: Math.round((v.points / v.games) * 100),
        }))
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
        .slice(0, max);
}

/**
 * Wer das Gambit spielt. Die meisten Gambits sind weiß; die bekannten
 * schwarzen stehen in der Liste, ein „Countergambit“ ist immer Schwarz.
 * „Declined“ ändert nichts: das Gambit hat trotzdem die Seite gespielt.
 */
const BLACK_GAMBITS = [
    "countergambit",
    "stafford",
    "englund",
    "elephant",
    "latvian",
    "budapest",
    "benko",
    "volga",
    "schliemann",
    "traxler",
    "from's gambit",
    "icelandic",
    "portuguese",
    "blumenfeld",
    "rousseau",
    "fajarowicz",
    "lisitsin",
    "kieninger",
    "jaenisch",
    "hector",
    "wheeler",
    "hunt",
];

export function gambitSide(name: string): LineColor {
    const n = name.toLowerCase();
    return BLACK_GAMBITS.some((b) => n.includes(b)) ? "black" : "white";
}

/** Holt die letzten Partien von Lichess (öffentlich, ohne Anmeldung). */
export async function fetchIdolGames(
    account: string,
    openings: IdolOpening[],
    signal?: AbortSignal,
): Promise<IdolGamesState> {
    const url =
        `https://lichess.org/api/games/user/${encodeURIComponent(account)}` +
        `?max=${FETCH_GAMES}&perfType=${PERFS}&opening=true&moves=true&clocks=false&evals=false&pgnInJson=false`;
    const res = await fetch(url, {
        headers: apiHeaders({ Accept: "application/x-ndjson" }),
        signal,
    });
    if (!res.ok) throw new Error(`Lichess ${res.status}`);
    const all = parseIdolGames(await res.text(), account);
    return summarize(account, all, openings, Date.now());
}

export function summarize(
    account: string,
    all: IdolGame[],
    openings: IdolOpening[],
    now: number,
): IdolGamesState {
    const kept = all
        .filter((g) => isGambit(g.opening) || openings.some((o) => playsOpening(g, o)))
        .slice(0, MAX_KEPT);
    return {
        account,
        fetched: now,
        seen: {
            white: all.filter((g) => g.color === "white").length,
            black: all.filter((g) => g.color === "black").length,
        },
        games: kept,
        counts: countOpenings(all, openings),
        topGambits: topGambits(all),
    };
}

/** Die Partie als PGN für einen Brett-Tab. */
export function idolGamePgn(game: IdolGame): string {
    const date = game.played
        ? new Date(game.played).toISOString().slice(0, 10).replace(/-/g, ".")
        : "????.??.??";
    const result =
        game.result === "draw"
            ? "1/2-1/2"
            : (game.result === "win") === (game.color === "white")
              ? "1-0"
              : "0-1";
    const moves = game.moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(" ");
    return [
        `[Event "Lichess ${game.speed}"]`,
        `[Site "https://lichess.org/${game.id}"]`,
        `[Date "${date}"]`,
        `[White "${game.white}"]`,
        `[Black "${game.black}"]`,
        `[Result "${result}"]`,
        game.eco ? `[ECO "${game.eco}"]` : "",
        game.opening ? `[Opening "${game.opening}"]` : "",
        "",
        `${moves} ${result}`,
    ]
        .filter((l, i, a) => l !== "" || a[i - 1] !== "")
        .join("\n");
}

/** PGN nur aus Zügen (für Eröffnungen am Brett). */
export function movesPgn(moves: string[]): string {
    return moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(" ");
}
