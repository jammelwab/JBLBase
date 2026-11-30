// Gegner-Bot (1.2.51): im Coach-Training gegen den Rivalen spielen. Der Bot
// zieht in der Eröffnung, was der Rivale auf Chess.com gespielt hat (direkte
// Partien zählen dreifach), danach Stockfish auf seiner Chess.com-Wertung.
// So testet man das eigene Repertoire gegen seine Lieblingszüge.

import { atom } from "jotai";
import type { BookMove, GoMode } from "@/bindings";
import { type BossGame, buildBossBook } from "@/components/coach/coachBoss";
import { jblEngineSetup, jblRandomMoveChance } from "@/components/coach/coachGame";
import { COACH_STRENGTHS, type CoachStrengthId } from "@/components/coach/coachState";
import { colorOf, isHeadToHead, type RivalGame } from "./rivalryGames";

export type RivalBot = {
    name: string;
    elo: number;
    humanColor: "white" | "black";
    book: BookMove[];
    go: GoMode;
    options: { name: string; value: string }[];
    // Nächste Coach-Stufe (für Bericht und Kassenzettel)
    strength: CoachStrengthId;
    randomMoveChance: number;
};

// Die nächste Coach-Partie spielt der Bot; BoardGame nimmt ihn beim Start und
// setzt das Atom zurück, die Partie danach spielt wieder JBL.
export const rivalBotAtom = atom<RivalBot | null>(null);

// Direkte Partien zählen so oft wie Partien gegen andere
const H2H_WEIGHT = 3;
// Stockfish kann mit UCI_Elo nur 1320 bis 3190
const UCI_ELO_MIN = 1320;
const UCI_ELO_MAX = 3190;
// Ohne Wertung: so stark spielt der Bot
export const DEFAULT_BOT_ELO = 1200;

/** Eröffnungsbuch aus den Partien des Rivalen, nur seine eigenen Züge. */
export function rivalBook(games: readonly RivalGame[], rival: string, me: string): BookMove[] {
    const list: BossGame[] = [];
    for (const g of games) {
        const color = colorOf(g, rival);
        if (!color) continue;
        const entry = { movetext: g.moves.join(" "), color };
        const n = isHeadToHead(g, rival, me) ? H2H_WEIGHT : 1;
        for (let i = 0; i < n; i++) list.push(entry);
    }
    return buildBossBook([], list);
}

/**
 * Aktuelle Chess.com-Wertung des Spielers: aus der neuesten Partie der
 * bevorzugten Spielart, sonst aus der neuesten Partie überhaupt.
 */
export function latestRating(
    games: readonly RivalGame[],
    player: string,
    speed?: string,
): number | null {
    const newest = (filter: (g: RivalGame) => boolean) => {
        let best: { end: number; elo: number } | null = null;
        for (const g of games) {
            if (!filter(g)) continue;
            const color = colorOf(g, player);
            const elo = color === "white" ? g.whiteElo : color === "black" ? g.blackElo : undefined;
            if (typeof elo === "number" && (!best || g.end > best.end)) best = { end: g.end, elo };
        }
        return best?.elo ?? null;
    };
    return (speed ? newest((g) => g.speed === speed) : null) ?? newest(() => true);
}

/** Die Coach-Stufe, die der Wertung am nächsten liegt. */
export function nearestStrength(elo: number): CoachStrengthId {
    let best: (typeof COACH_STRENGTHS)[number] = COACH_STRENGTHS[0];
    for (const s of COACH_STRENGTHS) if (Math.abs(s.elo - elo) < Math.abs(best.elo - elo)) best = s;
    return best.id;
}

/** Wie Stockfish für diese Wertung eingestellt wird. */
export function botEngine(
    elo: number,
): Pick<RivalBot, "go" | "options" | "strength" | "randomMoveChance"> {
    const strength = nearestStrength(elo);
    if (elo < UCI_ELO_MIN) {
        // Unter 1320 kann Stockfish nicht schwächer: wie JBL auf der leichten Stufe
        const setup = jblEngineSetup(strength);
        return { ...setup, strength, randomMoveChance: jblRandomMoveChance(strength) };
    }
    return {
        go: { t: "Time", c: 1000 },
        options: [
            { name: "UCI_LimitStrength", value: "true" },
            { name: "UCI_Elo", value: String(Math.min(UCI_ELO_MAX, Math.round(elo))) },
        ],
        strength,
        randomMoveChance: 0,
    };
}

/** Alles für eine Partie gegen den Bot des Rivalen. */
export function makeRivalBot(
    games: readonly RivalGame[],
    rival: { name: string; chesscom: string },
    me: string,
    humanColor: "white" | "black",
    speed?: string,
): RivalBot {
    const handle = rival.chesscom.toLowerCase();
    const elo = latestRating(games, handle, speed) ?? DEFAULT_BOT_ELO;
    return {
        name: rival.name,
        elo,
        humanColor,
        book: rivalBook(games, handle, me.toLowerCase()),
        ...botEngine(elo),
    };
}
