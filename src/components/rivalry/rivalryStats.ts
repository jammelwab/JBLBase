// Rivalität, Coach-Ausbau (1.2.50): Statistik, eigene schwache Stellen,
// Duell-Rückblick und welche Funktion ab welchem Coach-Level frei ist.
// Reine Funktionen; die Oberfläche steht in RivalryStatsView.tsx.

import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import type { MoveAnalysis } from "@/bindings";
import { detectMotifs, type MotifId } from "@/components/coach/coachMotifs";
import { getWinChance, normalizeScore } from "@/utils/score";
import { colorOf, isHeadToHead, type RivalGame, scoreOf } from "./rivalryGames";
import { MISTAKE_DROP, type ScanMistake } from "./rivalryTips";

// ---------- Freischalten nach Coach-Level ----------

export const RIVALRY_UNLOCKS = {
    prep: 1,
    stats: 3,
    review: 4,
    blindSpots: 5,
    challenge: 6,
    bot: 8,
    surprise: 10,
} as const;

export type RivalryFeature = keyof typeof RIVALRY_UNLOCKS;

/** Ist die Funktion frei? Admins sehen zum Testen alles. */
export function isUnlocked(feature: RivalryFeature, level: number, admin = false): boolean {
    return admin || level >= RIVALRY_UNLOCKS[feature];
}

/** Funktionen, die zwischen zwei Leveln dazukommen (für „Neu freigeschaltet“). */
export function unlockedBetween(before: number, after: number): RivalryFeature[] {
    return (Object.keys(RIVALRY_UNLOCKS) as RivalryFeature[]).filter(
        (f) => RIVALRY_UNLOCKS[f] > before && RIVALRY_UNLOCKS[f] <= after,
    );
}

// ---------- Statistik ----------

function monthOf(seconds: number): string {
    const d = new Date(seconds * 1000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type RatingPoint = { month: string; a: number | null; b: number | null };

/** Chess.com-Wertung beider am Monatsende, für eine Spielart. */
export function ratingHistory(
    games: readonly RivalGame[],
    a: string,
    b: string,
    speed: string,
): RatingPoint[] {
    const byMonth = new Map<string, RatingPoint>();
    for (const g of [...games].sort((x, y) => x.end - y.end)) {
        if (g.speed !== speed) continue;
        const month = monthOf(g.end);
        const point = byMonth.get(month) ?? { month, a: null, b: null };
        for (const [key, player] of [
            ["a", a],
            ["b", b],
        ] as const) {
            const color = colorOf(g, player);
            const elo = color === "white" ? g.whiteElo : color === "black" ? g.blackElo : undefined;
            if (typeof elo === "number") point[key] = elo;
        }
        byMonth.set(month, point);
    }
    return [...byMonth.values()].filter((p) => p.a !== null || p.b !== null);
}

/** Spielarten, in denen beide gegeneinander gespielt haben, häufigste zuerst. */
export function h2hSpeeds(games: readonly RivalGame[], a: string, b: string): string[] {
    const count = new Map<string, number>();
    for (const g of games)
        if (isHeadToHead(g, a, b)) count.set(g.speed, (count.get(g.speed) ?? 0) + 1);
    return [...count.entries()].sort((x, y) => y[1] - x[1]).map(([s]) => s);
}

export type ScorePoint = { month: string; games: number; me: number; opp: number };

/** Punkte gegeneinander, Monat für Monat aufaddiert. */
export function scoreTimeline(games: readonly RivalGame[], me: string, opp: string): ScorePoint[] {
    const out: ScorePoint[] = [];
    let mine = 0;
    let theirs = 0;
    let n = 0;
    for (const g of [...games].sort((x, y) => x.end - y.end)) {
        if (!isHeadToHead(g, me, opp)) continue;
        const s = scoreOf(g, me);
        mine += s;
        theirs += 1 - s;
        n++;
        const month = monthOf(g.end);
        const last = out[out.length - 1];
        const point = { month, games: n, me: mine, opp: theirs };
        if (last?.month === month) out[out.length - 1] = point;
        else out.push(point);
    }
    return out;
}

export type Streaks = { me: number; opp: number; current: number };

/** Längste Siegesserie beider gegeneinander; current > 0: ich bin dran, < 0: der Gegner. */
export function streaks(games: readonly RivalGame[], me: string, opp: string): Streaks {
    let bestMe = 0;
    let bestOpp = 0;
    let run = 0;
    for (const g of [...games].sort((x, y) => x.end - y.end)) {
        if (!isHeadToHead(g, me, opp)) continue;
        const s = scoreOf(g, me);
        if (s === 1) run = run > 0 ? run + 1 : 1;
        else if (s === 0) run = run < 0 ? run - 1 : -1;
        else run = 0;
        bestMe = Math.max(bestMe, run);
        bestOpp = Math.max(bestOpp, -run);
    }
    return { me: bestMe, opp: bestOpp, current: run };
}

export type Phase = "opening" | "middlegame" | "endgame";
export const PHASES: Phase[] = ["opening", "middlegame", "endgame"];

const PIECE_VALUE: Record<string, number> = { queen: 9, rook: 5, bishop: 3, knight: 3 };

/**
 * Partiephase vor Halbzug `ply`: die ersten zehn Züge sind Eröffnung,
 * ab höchstens 26 Punkten Figurenmaterial (ohne Bauern, beide Seiten) Endspiel.
 */
export function phaseOf(moves: readonly string[], ply: number): Phase {
    if (ply < 20) return "opening";
    const pos = Chess.default();
    for (const san of moves.slice(0, ply)) {
        const move = parseSan(pos, san);
        if (!move) break;
        pos.play(move);
    }
    let material = 0;
    for (const [, piece] of pos.board) material += PIECE_VALUE[piece.role] ?? 0;
    return material <= 26 ? "endgame" : "middlegame";
}

export type PhaseStats = Record<Phase, number> & { games: number };

/** Grobe Fehler je Partiephase, aus den geprüften Partien des Spielers. */
export function phaseStats(
    games: readonly RivalGame[],
    scans: Record<string, ScanMistake[]>,
    player: string,
): PhaseStats {
    const out: PhaseStats = { opening: 0, middlegame: 0, endgame: 0, games: 0 };
    const p = player.toLowerCase();
    for (const g of games) {
        const mistakes = scans[g.id];
        if (!mistakes || !colorOf(g, p)) continue;
        out.games++;
        for (const m of mistakes) if (m.player === p) out[phaseOf(g.moves, m.ply)]++;
    }
    return out;
}

// ---------- Eigene schwache Stellen ----------

export type BlindSpot = {
    game: RivalGame;
    ply: number;
    san: string;
    drop: number;
    motif: MotifId | "other";
    // Die Partie danach verloren: der Gegner hat es ausgenutzt
    lost: boolean;
};

export type BlindSpots = {
    games: number;
    motifs: { motif: MotifId | "other"; count: number; lost: number }[];
    moments: BlindSpot[];
};

/** Was der Gegner in euren direkten Partien gegen dich ausgenutzt hat. */
export function blindSpots(
    games: readonly RivalGame[],
    scans: Record<string, ScanMistake[]>,
    me: string,
    opp: string,
    limit = 5,
): BlindSpots {
    const m = me.toLowerCase();
    const moments: BlindSpot[] = [];
    let n = 0;
    for (const g of games) {
        const mistakes = scans[g.id];
        if (!mistakes || !isHeadToHead(g, me, opp)) continue;
        n++;
        const lost = scoreOf(g, m) === 0;
        for (const x of mistakes)
            if (x.player === m)
                moments.push({
                    game: g,
                    ply: x.ply,
                    san: x.san,
                    drop: x.drop,
                    motif: x.motif,
                    lost,
                });
    }
    const byMotif = new Map<MotifId | "other", { count: number; lost: number }>();
    for (const x of moments) {
        const e = byMotif.get(x.motif) ?? { count: 0, lost: 0 };
        e.count++;
        if (x.lost) e.lost++;
        byMotif.set(x.motif, e);
    }
    return {
        games: n,
        motifs: [...byMotif.entries()]
            .map(([motif, e]) => ({ motif, ...e }))
            .sort((a, b) => b.lost - a.lost || b.count - a.count),
        moments: [...moments]
            .sort((a, b) => Number(b.lost) - Number(a.lost) || b.drop - a.drop)
            .slice(0, limit),
    };
}

// ---------- Duell-Rückblick ----------

export type DuelMoment = {
    ply: number;
    color: "white" | "black";
    played: string;
    // Was Stockfish an der Stelle gespielt hätte
    best: string | null;
    // Verlust an Gewinnchance (Prozentpunkte)
    drop: number;
    motif: MotifId | "other";
};

export type DuelReview = {
    // Wo die Partie kippte: der Zug mit dem größten Ausschlag
    turning: DuelMoment | null;
    // Der teuerste Fehler je Farbe
    missed: Partial<Record<"white" | "black", DuelMoment>>;
};

/**
 * Rückblick auf eine App-Partie aus der Engine-Analyse. `analysis[i]` ist die
 * Stellung vor Halbzug i, Bewertungen aus Sicht von Weiß.
 */
export function duelReview(sans: readonly string[], analysis: readonly MoveAnalysis[]): DuelReview {
    const pos = Chess.default();
    const review: DuelReview = { turning: null, missed: {} };
    for (const [ply, san] of sans.entries()) {
        const move = parseSan(pos, san);
        if (!move) break;
        pos.play(move);
        const pre = analysis[ply]?.best[0];
        const post = analysis[ply + 1]?.best[0];
        if (!pre || !post) break;
        const color = ply % 2 === 0 ? "white" : "black";
        const drop = Math.round(
            getWinChance(normalizeScore(pre.score.value, color)) -
                getWinChance(normalizeScore(post.score.value, color)),
        );
        if (drop < MISTAKE_DROP / 3) continue;
        const best = pre.sanMoves[0] ?? null;
        if (best === san) continue;
        const mate =
            post.score.value.type === "mate" &&
            (color === "white" ? post.score.value.value < 0 : post.score.value.value > 0)
                ? Math.abs(post.score.value.value)
                : null;
        const motif = detectMotifs(makeFen(pos.toSetup()), post.sanMoves.slice(0, 6), mate)[0]?.id;
        const moment: DuelMoment = { ply, color, played: san, best, drop, motif: motif ?? "other" };
        if (!review.turning || drop > review.turning.drop) review.turning = moment;
        if (drop >= MISTAKE_DROP && (!review.missed[color] || drop > review.missed[color].drop))
            review.missed[color] = moment;
    }
    return review;
}

/** „14. Qd2“ oder „14... Qd2“ */
export function moveLabel(ply: number, san: string): string {
    const n = Math.floor(ply / 2) + 1;
    return ply % 2 === 0 ? `${n}. ${san}` : `${n}... ${san}`;
}
