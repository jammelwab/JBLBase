// Wochen-Challenge (1.2.51, ab Coach-Level 6): Jede Woche dieselbe Leiter aus
// Puzzles für beide Rivalen, von leicht nach schwer. Wer weiter kommt, gewinnt
// die Woche; ein Fehler beendet den Lauf. Die Leiter liegt in Firestore
// (rivalryChallenges/{Woche}_{a}_{b}), damit beide genau dieselben Aufgaben haben.

import { parseUci } from "chessops";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";

export const CHALLENGE_SIZE = 20;
export const CHALLENGE_START_RATING = 900;
export const CHALLENGE_STEP = 80;
// XP je gelöster Aufgabe
export const CHALLENGE_XP = 5;

export type ChallengePuzzle = { fen: string; moves: string; rating: number };

export type ChallengeResult = { name: string; reached: number; done: boolean; at: number };

export type Challenge = {
    id: string;
    puzzles: ChallengePuzzle[];
    results: Record<string, ChallengeResult>;
};

/** Kennung der Woche für das Paar, gleich auf beiden Geräten. */
export function challengeId(week: string, a: string, b: string): string {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()].sort();
    return `${week}_${x}_${y}`;
}

/** Die Wertung der n-ten Aufgabe: jede etwas schwerer als die davor. */
export function ladderRating(n: number): number {
    return CHALLENGE_START_RATING + n * CHALLENGE_STEP;
}

export function parseChallenge(id: string, data: unknown): Challenge | null {
    if (!data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    if (!Array.isArray(d.puzzles)) return null;
    const puzzles: ChallengePuzzle[] = [];
    for (const p of d.puzzles) {
        const q = p as Record<string, unknown>;
        if (typeof q?.fen !== "string" || typeof q.moves !== "string") return null;
        puzzles.push({
            fen: q.fen,
            moves: q.moves,
            rating: typeof q.rating === "number" ? q.rating : 0,
        });
    }
    const results: Record<string, ChallengeResult> = {};
    if (d.results && typeof d.results === "object")
        for (const [uid, raw] of Object.entries(d.results as Record<string, unknown>)) {
            const r = raw as Record<string, unknown>;
            if (typeof r?.reached !== "number") continue;
            const at = r.at as { toMillis?: () => number } | number | undefined;
            results[uid] = {
                name: typeof r.name === "string" ? r.name : "?",
                reached: r.reached,
                done: r.done === true,
                at: typeof at === "number" ? at : (at?.toMillis?.() ?? 0),
            };
        }
    return { id, puzzles, results };
}

/** Wer liegt vorn? Höchste Stufe zuerst, bei Gleichstand wer früher fertig war. */
export function standings(c: Challenge): (ChallengeResult & { uid: string })[] {
    return Object.entries(c.results)
        .map(([uid, r]) => ({ uid, ...r }))
        .sort((a, b) => b.reached - a.reached || Number(b.done) - Number(a.done) || a.at - b.at);
}

export type PuzzleState = {
    // Stellung, in der der Spieler am Zug ist (nach dem Zug des Gegners)
    fen: string;
    // Nächster erwarteter Zug in `moves` (Index)
    step: number;
    // Der letzte Zug auf dem Brett (UCI), zum Hervorheben
    lastMove: string | null;
};

function play(fen: string, uci: string): { fen: string; mate: boolean } | null {
    const setup = parseFen(fen);
    if (setup.isErr) return null;
    const pos = Chess.fromSetup(setup.value);
    if (pos.isErr) return null;
    const move = parseUci(uci);
    if (!move || !pos.value.isLegal(move)) return null;
    pos.value.play(move);
    return { fen: makeFen(pos.value.toSetup()), mate: pos.value.isCheckmate() };
}

/** Start: der erste Zug der Aufgabe ist der des Gegners (wie bei Lichess). */
export function startPuzzle(p: ChallengePuzzle): PuzzleState | null {
    const moves = p.moves.split(" ");
    const after = play(p.fen, moves[0]);
    return after ? { fen: after.fen, step: 1, lastMove: moves[0] } : null;
}

export type MoveCheck =
    | { kind: "wrong" }
    | { kind: "solved"; fen: string }
    | { kind: "continue"; state: PuzzleState };

/** Prüft den Zug des Spielers; ein Matt zählt immer, auch wenn es anders ist. */
export function checkPuzzleMove(p: ChallengePuzzle, state: PuzzleState, uci: string): MoveCheck {
    const moves = p.moves.split(" ");
    const after = play(state.fen, uci);
    if (!after) return { kind: "wrong" };
    if (after.mate) return { kind: "solved", fen: after.fen };
    // Umwandlung ohne Angabe: als Dame lesen
    const expected = moves[state.step];
    if (uci !== expected && `${uci}q` !== expected) return { kind: "wrong" };
    const reply = moves[state.step + 1];
    if (!reply) return { kind: "solved", fen: after.fen };
    const next = play(after.fen, reply);
    if (!next) return { kind: "solved", fen: after.fen };
    if (state.step + 2 >= moves.length) return { kind: "solved", fen: next.fen };
    return { kind: "continue", state: { fen: next.fen, step: state.step + 2, lastMove: reply } };
}

/** SAN des Zugs (für die Anzeige nach einem Fehler). */
export function sanOf(fen: string, uci: string): string | null {
    const setup = parseFen(fen);
    if (setup.isErr) return null;
    const pos = Chess.fromSetup(setup.value);
    const move = parseUci(uci);
    if (pos.isErr || !move || !pos.value.isLegal(move)) return null;
    return makeSan(pos.value, move);
}

/**
 * UCI aus einem Brett-Zug. Ein Bauer auf der letzten Reihe wird zur Figur der
 * Lösung, sonst zur Dame.
 */
export function boardUci(
    orig: string,
    dest: string,
    expected: string | undefined,
    pawnToLast: boolean,
) {
    const base = `${orig}${dest}`;
    if (!pawnToLast) return base;
    return expected?.startsWith(base) && expected.length === 5 ? expected : `${base}q`;
}
