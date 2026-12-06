import { atomWithStorage } from "jotai/utils";
import type { LineColor } from "@/components/coach/coachLines";
import type { Score } from "@/bindings";
import { normalizeScore } from "@/utils/score";

// Stockfish-Urteil (1.2.67): wie steht die Seite, die das Gambit spielt, nach
// den Eröffnungszügen? Bauern aus ihrer Sicht.

export type Verdict = "sound" | "risky" | "dubious" | "fun";

export const VERDICT_DEPTH = 22;

export type VerdictEntry = { pawns: number; depth: number; verdict: Verdict };

/** Aus Bauern (Sicht des Gambitspielers) ein Urteil. */
export function verdictOf(pawns: number): Verdict {
    if (pawns >= -0.4) return "sound";
    if (pawns >= -0.9) return "risky";
    if (pawns >= -1.8) return "dubious";
    return "fun";
}

/** Die Bewertung aus Sicht von `color` in Bauern, Matt als ±99. */
export function pawnsFor(score: Score, color: LineColor): number {
    if (score.value.type === "mate") {
        const sign = Math.sign(score.value.value) * (color === "white" ? 1 : -1);
        return sign * 99;
    }
    return Math.round(normalizeScore(score.value, color) / 10) / 10;
}

export const VERDICT_COLORS: Record<Verdict, string> = {
    sound: "teal",
    risky: "yellow",
    dubious: "orange",
    fun: "red",
};

// Schlüssel: Züge und Farbe
export const verdictCacheAtom = atomWithStorage<Record<string, VerdictEntry>>(
    "jbl-idol-verdicts",
    {},
);

export function verdictKey(moves: string[], color: LineColor): string {
    return `${color}:${moves.join(" ")}`;
}
