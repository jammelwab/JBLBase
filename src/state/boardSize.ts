import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useCallback } from "react";

// Brettgröße pro Fenster (1.2.61). Gespeichert wird ein Faktor zur normalen
// Größe des Fensters, kein Pixelwert: so passt die Größe auch nach einer
// Änderung der Fenstergröße noch. 1 ist die normale Größe.
export type BoardSizeView =
    | "main" // Analyse, Repertoire, Partie spielen
    | "puzzles"
    | "motifs"
    | "coach" // Lektionen und Erklärfenster
    | "coachPlay" // Neue Linie, Duell
    | "coachTask" // Fehler-Aufgabe
    | "rivalry"
    | "rivalryChallenge"
    | "idols" // Gambit-Ecke: Taktik-Aufgaben
    | "gamePreview";

export const BOARD_SCALE_MIN = 0.4;
export const BOARD_SCALE_MAX = 2;

export const boardScalesAtom = atomWithStorage<Partial<Record<BoardSizeView, number>>>(
    "board-scales",
    {},
);

export function clampScale(scale: number, min = BOARD_SCALE_MIN, max = BOARD_SCALE_MAX): number {
    if (!Number.isFinite(scale)) return 1;
    return Math.min(max, Math.max(min, scale));
}

export function useBoardScale(view: BoardSizeView): [number, (scale: number) => void] {
    const [scales, setScales] = useAtom(boardScalesAtom);
    const scale = clampScale(scales[view] ?? 1);
    const setScale = useCallback(
        (next: number) =>
            setScales((prev) => {
                const rounded = Math.round(clampScale(next) * 100) / 100;
                const out = { ...prev };
                if (rounded === 1) delete out[view];
                else out[view] = rounded;
                return out;
            }),
        [setScales, view],
    );
    return [scale, setScale];
}
