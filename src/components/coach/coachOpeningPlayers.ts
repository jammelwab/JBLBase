import type { LineColor } from "./coachLines";

// Kuratierte Referenzspieler (1.2.55): Lichess-Konten, die eine Eröffnung
// nachweislich spielen. Geprüft an ihren letzten Lichess-Partien (bis zu 400
// je Farbe, Bullet bis Klassisch): `games` von `of` Partien in dieser Farbe
// erreichten die Eröffnung. Große Eröffnungen haben mehrere Spieler, kleine
// Varianten einen.

export type CuratedPlayer = {
    name: string;
    title?: string;
    games: number;
    of: number;
};

export type CuratedOpening = {
    // Name wie in der Eröffnungsliste; passt auch auf alle Varianten darunter
    opening: string;
    color: LineColor;
    players: CuratedPlayer[];
};

// Stand der Prüfung
export const CURATED_CHECKED = "2026-12";

export const OPENING_PLAYERS: CuratedOpening[] = [];

// Die Spieler für eine Eröffnung und Farbe: der genaueste Eintrag, dessen Name
// am Anfang des gesuchten Namens steht („Sicilian Defense“ passt auf
// „Sicilian Defense: Najdorf Variation“, wenn es dafür nichts Eigenes gibt).
export function curatedPlayers(
    name: string,
    color: LineColor,
    list: CuratedOpening[] = OPENING_PLAYERS,
): CuratedOpening | null {
    let best: CuratedOpening | null = null;
    for (const entry of list) {
        if (entry.color !== color) continue;
        const fits =
            name === entry.opening ||
            name.startsWith(`${entry.opening}:`) ||
            name.startsWith(`${entry.opening},`);
        if (!fits) continue;
        if (!best || entry.opening.length > best.opening.length) best = entry;
    }
    return best;
}
