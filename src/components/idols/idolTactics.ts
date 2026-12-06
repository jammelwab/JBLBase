import { atomWithStorage } from "jotai/utils";
import type { MoveAnalysis } from "@/bindings";
import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { detectMotifs, type MotifId } from "@/components/coach/coachMotifs";
import type { LineColor } from "@/components/coach/coachLines";
import { getWinChance, normalizeScore } from "@/utils/score";
import type { IdolGame } from "./idolGames";
import type { IdolId } from "./idolsData";

// Kuriose Taktiken (1.2.65): Stockfish geht die Partien eines Idols durch und
// sammelt vier Arten von Momenten, aus denen Aufgaben werden:
// - sac:    ein Opfer des Idols, das die Engine gut findet
// - wild:   ein Opfer des Idols, das objektiv nicht hält (aber Spaß macht)
// - missed: das Idol hat etwas viel Besseres übersehen
// - trap:   der Gegner ist reingefallen; was hätte das Idol jetzt gespielt?

export type MomentKind = "sac" | "wild" | "missed" | "trap";
export const MOMENT_KINDS: MomentKind[] = ["sac", "wild", "missed", "trap"];

export type IdolMoment = {
    id: string;
    gameId: string;
    kind: MomentKind;
    // Halbzug in der Partie: die Stellung davor ist die Aufgabe
    ply: number;
    fen: string;
    // Wer am Zug ist (wer die Aufgabe löst)
    solver: LineColor;
    // Was in der Partie gespielt wurde
    played: string;
    // Die Lösung: richtige erste Züge (der erste reicht) und die Engine-Fortsetzung
    answers: string[];
    line: string[];
    // Gewinnchance in Prozentpunkten, die der Zug gewonnen oder verloren hat
    swing: number;
    motif: MotifId | "other";
};

// Grenzen in Prozentpunkten Gewinnchance
export const SOUND_DROP = 6;
export const WILD_DROP = 12;
export const MISSED_DROP = 18;
export const TRAP_DROP = 25;
// Ab hier ist die Stellung für den Löser nicht mehr zu retten
const LOST = 12;

export const TACTIC_DEPTH = 14;
// Nur die ersten Züge: danach ist es meist Technik
export const TACTIC_PLIES = 80;

function chance(a: MoveAnalysis | undefined, color: LineColor): number | null {
    const best = a?.best[0];
    if (!best) return null;
    return getWinChance(normalizeScore(best.score.value, color));
}

function other(c: LineColor): LineColor {
    return c === "white" ? "black" : "white";
}

/**
 * Sucht die Momente einer Partie. `analysis[i]` gehört zur Stellung vor dem
 * Halbzug i, `analysis[i + 1].is_sacrifice` sagt, ob Halbzug i Material gab.
 */
export function findMoments(game: IdolGame, analysis: readonly MoveAnalysis[]): IdolMoment[] {
    const out: IdolMoment[] = [];
    const pos = Chess.default();
    for (const [ply, san] of game.moves.entries()) {
        const fen = makeFen(pos.toSetup());
        const move = parseSan(pos, san);
        if (!move) break;
        const pre = analysis[ply];
        const post = analysis[ply + 1];
        if (!pre?.best[0] || !post?.best[0]) break;
        const mover: LineColor = ply % 2 === 0 ? "white" : "black";
        const before = chance(pre, mover) ?? 50;
        const after = chance(post, mover) ?? 50;
        const drop = before - after;
        const best = pre.best[0];
        const bestSan = best.sanMoves[0];
        const idolMoves = mover === game.color;
        const base = { gameId: game.id, ply, fen, solver: mover, played: san };
        const motifOf = (line: string[]) => {
            const m = detectMotifs(fen, line.slice(0, 6), null);
            return m[0]?.id ?? "other";
        };

        if (idolMoves && post.is_sacrifice && before >= LOST) {
            if (drop <= SOUND_DROP && after >= 40) {
                const line = [san, ...post.best[0].sanMoves.slice(0, 7)];
                out.push({
                    ...base,
                    id: `${game.id}-${ply}`,
                    kind: "sac",
                    answers: bestSan && bestSan !== san ? [san, bestSan] : [san],
                    line,
                    swing: Math.round(-drop),
                    motif: motifOf(line),
                });
            } else if (drop >= WILD_DROP) {
                out.push({
                    ...base,
                    id: `${game.id}-${ply}`,
                    kind: "wild",
                    // Die Aufgabe ist das Opfer selbst; die Engine sagt hinterher, was besser war
                    answers: [san],
                    line: [san, ...post.best[0].sanMoves.slice(0, 7)],
                    swing: Math.round(-drop),
                    motif: motifOf(best.sanMoves),
                });
            }
        } else if (idolMoves && drop >= MISSED_DROP && before >= 100 - LOST * 4 && bestSan) {
            // Nur wenn es wirklich etwas zu finden gab: vorher klar besser
            out.push({
                ...base,
                id: `${game.id}-${ply}`,
                kind: "missed",
                answers: [bestSan],
                line: best.sanMoves.slice(0, 8),
                swing: Math.round(drop),
                motif: motifOf(best.sanMoves),
            });
        } else if (!idolMoves && drop >= TRAP_DROP && before >= LOST) {
            // Der Gegner fällt rein: die Aufgabe ist die Stellung danach, das Idol am Zug
            pos.play(move);
            const next = game.moves[ply + 1];
            const reply = post.best[0];
            if (next && reply.sanMoves[0]) {
                out.push({
                    id: `${game.id}-${ply + 1}`,
                    gameId: game.id,
                    kind: "trap",
                    ply: ply + 1,
                    fen: makeFen(pos.toSetup()),
                    solver: other(mover),
                    played: next,
                    answers: [reply.sanMoves[0]],
                    line: reply.sanMoves.slice(0, 8),
                    swing: Math.round(drop),
                    motif: (() => {
                        const m = detectMotifs(
                            makeFen(pos.toSetup()),
                            reply.sanMoves.slice(0, 6),
                            null,
                        );
                        return m[0]?.id ?? "other";
                    })(),
                });
            }
            continue;
        }
        pos.play(move);
    }
    return out;
}

/** Stimmt der Zug? Jede der Antworten zählt. */
export function isAnswer(moment: IdolMoment, san: string): boolean {
    const clean = (s: string) => s.replace(/[+#!?]/g, "");
    return moment.answers.some((a) => clean(a) === clean(san));
}

export type IdolScan = {
    // Partie-ID -> Zeitpunkt der Analyse (auch ohne Momente, damit sie nicht wieder kommt)
    scanned: Record<string, number>;
    moments: IdolMoment[];
    // Gelöste Aufgaben
    solved: Record<string, number>;
};

export const EMPTY_SCAN: IdolScan = { scanned: {}, moments: [], solved: {} };
export const MAX_MOMENTS = 300;

export const idolScanAtom = atomWithStorage<Partial<Record<IdolId, IdolScan>>>(
    "jbl-idol-scans",
    {},
);

/** Partien, die noch nicht analysiert sind, neueste zuerst. */
export function scanQueue(games: IdolGame[], scan: IdolScan): IdolGame[] {
    return games.filter((g) => !(g.id in scan.scanned));
}

/** Neue Momente dazu, doppelte raus, die ältesten fallen bei zu vielen weg. */
export function addMoments(
    scan: IdolScan,
    gameId: string,
    found: IdolMoment[],
    now: number,
): IdolScan {
    const known = new Set(scan.moments.map((m) => m.id));
    const moments = [...scan.moments, ...found.filter((m) => !known.has(m.id))];
    return {
        ...scan,
        scanned: { ...scan.scanned, [gameId]: now },
        moments: moments.slice(Math.max(0, moments.length - MAX_MOMENTS)),
    };
}
