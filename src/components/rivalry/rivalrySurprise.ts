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
    // Anteil, mit dem der Rivale jeden seiner Züge in `line` dort gespielt hat
    // (1.2.57), in der Reihenfolge seiner Züge
    shares: number[];
};

// So oft muss der Rivale einen Zug in seiner Stellung mindestens gespielt
// haben (Anteil), damit die Linie als realistisch gilt (1.2.57)
export const MIN_RIVAL_SHARE = 0.3;

/**
 * Stellungen, in denen der Rivale oft war und man selbst (mit `myColor`) am
 * Zug ist, aus allen seinen Partien mit der anderen Farbe. Häufigste zuerst.
 *
 * Seit 1.2.57 nur Linien, die der Rivale wirklich spielt: jeder seiner Züge
 * auf dem Weg dorthin muss in der Stellung davor mindestens MIN_RIVAL_SHARE
 * seiner Partien ausmachen (gegen 1. e4 also seine echte Antwort, nicht ein
 * Zug, den er zweimal probiert hat). Die Stellungen liegen tiefer (ab dem
 * vierten Halbzug), damit die Überraschung mitten in seiner Theorie sitzt.
 */
export function surpriseSpots(
    games: readonly RivalGame[],
    rival: string,
    myColor: "white" | "black",
    { maxPly = 16, minPly = 4, minCount = 3, limit = 6, minShare = MIN_RIVAL_SHARE } = {},
): SurpriseSpot[] {
    const rivalColor = myColor === "white" ? "black" : "white";
    const mine = games.filter((g) => colorOf(g, rival) === rivalColor);

    // 1. Was der Rivale in jeder seiner Stellungen spielt
    const rivalMoves = new Map<string, { total: number; moves: Record<string, number> }>();
    for (const g of mine) {
        const pos = Chess.default();
        for (const san of g.moves.slice(0, maxPly)) {
            const move = parseSan(pos, san);
            if (!move) break;
            if (pos.turn === rivalColor) {
                const key = positionKey(makeFen(pos.toSetup()));
                const e = rivalMoves.get(key) ?? { total: 0, moves: {} };
                e.total++;
                e.moves[san] = (e.moves[san] ?? 0) + 1;
                rivalMoves.set(key, e);
            }
            pos.play(move);
        }
    }

    // 2. Eigene Stellungen, solange der Rivale auf seinen Hauptlinien bleibt
    const spots = new Map<string, SurpriseSpot>();
    for (const g of mine) {
        const pos = Chess.default();
        const shares: number[] = [];
        for (const [ply, san] of g.moves.slice(0, maxPly).entries()) {
            const move = parseSan(pos, san);
            if (!move) break;
            const fen = makeFen(pos.toSetup());
            const key = positionKey(fen);
            if (pos.turn === rivalColor) {
                const e = rivalMoves.get(key);
                const share = e ? (e.moves[san] ?? 0) / e.total : 0;
                if (share < minShare) break;
                shares.push(share);
            } else if (ply >= minPly) {
                let spot = spots.get(key);
                if (!spot)
                    spots.set(
                        key,
                        (spot = {
                            line: g.moves.slice(0, ply),
                            fen,
                            count: 0,
                            faced: {},
                            shares: [...shares],
                        }),
                    );
                spot.count++;
                spot.faced[san] = (spot.faced[san] ?? 0) + 1;
            }
            pos.play(move);
        }
    }
    return [...spots.values()]
        .filter((s) => s.count >= minCount)
        .sort((a, b) => b.count - a.count || b.line.length - a.line.length)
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
    // Anteil seiner Partien je eigenem Zug in `line` (1.2.57)
    shares: number[];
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
        shares: spot.shares,
        winChance: Math.round(pick.winChance),
        bestWinChance: Math.round(best.winChance),
    };
}
