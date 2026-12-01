// Überraschung der Woche (1.2.51, ab Coach-Level 10): ein Zug gegen die
// Lieblingslinie des Rivalen, den er selten oder nie gesehen hat und den
// Stockfish trotzdem so gut findet wie den Hauptzug. Jede Woche eine andere
// Stellung aus seinen häufigsten Linien.

import { makeUci } from "chessops";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import { positionKey } from "@/utils/repertoireTree";
import { colorOf, type RivalGame } from "./rivalryGames";

export type SurpriseSpot = {
    // Zugfolge bis zur Stellung (SAN), man selbst ist am Zug
    line: string[];
    fen: string;
    // So oft stand der Rivale in dieser Stellung
    count: number;
    // Was seine Gegner hier gespielt haben: SAN -> Anzahl
    faced: Record<string, number>;
};

/**
 * Stellungen, in denen der Rivale oft war und man selbst (mit `myColor`) am
 * Zug ist, aus allen seinen Partien mit der anderen Farbe. Häufigste zuerst.
 */
export function surpriseSpots(
    games: readonly RivalGame[],
    rival: string,
    myColor: "white" | "black",
    { maxPly = 10, minPly = 2, minCount = 3, limit = 6 } = {},
): SurpriseSpot[] {
    const rivalColor = myColor === "white" ? "black" : "white";
    const spots = new Map<string, SurpriseSpot>();
    for (const g of games) {
        if (colorOf(g, rival) !== rivalColor) continue;
        const pos = Chess.default();
        for (const [ply, san] of g.moves.slice(0, maxPly).entries()) {
            const move = parseSan(pos, san);
            if (!move) break;
            if (pos.turn === myColor && ply >= minPly) {
                const fen = makeFen(pos.toSetup());
                const key = positionKey(fen);
                let spot = spots.get(key);
                if (!spot)
                    spots.set(
                        key,
                        (spot = { line: g.moves.slice(0, ply), fen, count: 0, faced: {} }),
                    );
                spot.count++;
                spot.faced[san] = (spot.faced[san] ?? 0) + 1;
            }
            pos.play(move);
        }
    }
    return [...spots.values()]
        .filter((s) => s.count >= minCount)
        .sort((a, b) => b.count - a.count || a.line.length - b.line.length)
        .slice(0, limit);
}

/** Die Stellung dieser Woche: fest pro Woche, reihum durch die häufigsten. */
export function weeklySpot(spots: readonly SurpriseSpot[], week: string): SurpriseSpot | null {
    if (spots.length === 0) return null;
    let h = 0;
    for (const c of week) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return spots[h % spots.length];
}

export type EngineChoice = { san: string; winChance: number };

/** Alle Züge in der Stellung (Umwandlung nur zur Dame), als UCI und SAN. */
export function legalMoves(fen: string): { uci: string; san: string }[] {
    const setup = parseFen(fen);
    if (setup.isErr) return [];
    const pos = Chess.fromSetup(setup.value);
    if (pos.isErr) return [];
    const out: { uci: string; san: string }[] = [];
    for (const [from, dests] of pos.value.allDests()) {
        for (const to of dests) {
            const piece = pos.value.board.get(from);
            const last = to >> 3 === 0 || to >> 3 === 7;
            const move = {
                from,
                to,
                ...(piece?.role === "pawn" && last ? { promotion: "queen" as const } : {}),
            };
            out.push({ uci: makeUci(move), san: makeSan(pos.value, move) });
        }
    }
    return out;
}

// So viel schlechter (Gewinnchance, Prozentpunkte) darf die Überraschung sein
export const SURPRISE_TOLERANCE = 4;

export type Surprise = {
    week: string;
    line: string[];
    fen: string;
    san: string;
    // Wie oft der Rivale den Zug schon gesehen hat
    seen: number;
    // Der Zug, den er hier am häufigsten sieht
    usual: string | null;
    usualSeen: number;
    count: number;
    // Gewinnchance nach dem Zug und nach dem besten Zug, aus eigener Sicht
    winChance: number;
    bestWinChance: number;
};

/**
 * Aus Stockfishs besten Zügen (bester zuerst) den, den der Rivale am
 * seltensten gesehen hat und der höchstens SURPRISE_TOLERANCE schlechter ist.
 * Ist das ohnehin der übliche Zug, gibt es keine Überraschung.
 */
export function chooseSurprise(
    spot: SurpriseSpot,
    choices: readonly EngineChoice[],
    week: string,
): Surprise | null {
    const best = choices[0];
    if (!best) return null;
    const ok = choices.filter((c) => c.winChance >= best.winChance - SURPRISE_TOLERANCE);
    const seen = (san: string) => spot.faced[san] ?? 0;
    const pick = [...ok].sort((a, b) => seen(a.san) - seen(b.san) || b.winChance - a.winChance)[0];
    const usual = Object.entries(spot.faced).sort((a, b) => b[1] - a[1])[0] ?? null;
    if (!pick || (usual && pick.san === usual[0])) return null;
    return {
        week,
        line: spot.line,
        fen: spot.fen,
        san: pick.san,
        seen: seen(pick.san),
        usual: usual?.[0] ?? null,
        usualSeen: usual?.[1] ?? 0,
        count: spot.count,
        winChance: Math.round(pick.winChance),
        bestWinChance: Math.round(best.winChance),
    };
}
