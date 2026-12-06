import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import aTsv from "../../../src-tauri/data/a.tsv?raw";
import bTsv from "../../../src-tauri/data/b.tsv?raw";
import cTsv from "../../../src-tauri/data/c.tsv?raw";
import dTsv from "../../../src-tauri/data/d.tsv?raw";
import eTsv from "../../../src-tauri/data/e.tsv?raw";
import { type LineColor, playLine } from "./coachLines";

// Eröffnung lernen (1.2.56): Man sagt JBL, welche Eröffnung einen interessiert,
// baut mit einer Referenz (Lichess-Spieler, eigene Datenbank, Meister- oder
// Lichess-Partien) Schritt für Schritt ein eigenes Repertoire dazu auf.

// Eine benannte Eröffnung aus der Lichess-Liste (src-tauri/data/*.tsv)
export type NamedOpening = { eco: string; name: string; moves: string[] };

// „1. e4 e5 2. Nf3“ -> ["e4", "e5", "Nf3"]
export function pgnMoves(pgn: string): string[] {
    return pgn
        .split(/\s+/)
        .filter((t) => t && !/^\d+\.+$/.test(t))
        .map((t) => t.replace(/^\d+\.+/, ""))
        .filter(Boolean);
}

export function parseOpenings(...tsvs: string[]): NamedOpening[] {
    const out: NamedOpening[] = [];
    for (const tsv of tsvs) {
        for (const line of tsv.split(/\r?\n/)) {
            const [eco, name, pgn] = line.split("\t");
            if (!eco || !name || !pgn || eco === "eco") continue;
            out.push({ eco, name, moves: pgnMoves(pgn) });
        }
    }
    return out;
}

let cached: NamedOpening[] | null = null;
export function allOpenings(): NamedOpening[] {
    cached ??= parseOpenings(aTsv, bTsv, cTsv, dTsv, eTsv);
    return cached;
}

// Für die Suche: klein, ohne Akzente und Satzzeichen
export function normalize(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/['’`]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

// Deutsche Suchwörter für die bekanntesten Eröffnungen
const ALIASES: [string, string][] = [
    ["sizilianisch", "sicilian"],
    ["franzosisch", "french"],
    ["franzoesisch", "french"],
    ["spanisch", "ruy lopez"],
    ["italienisch", "italian"],
    ["englisch", "english"],
    ["hollandisch", "dutch"],
    ["hollaendisch", "dutch"],
    ["skandinavisch", "scandinavian"],
    ["russisch", "petrov"],
    ["schottisch", "scotch"],
    ["wiener", "vienna"],
    ["konigsgambit", "kings gambit"],
    ["koenigsgambit", "kings gambit"],
    ["koenigsindisch", "kings indian"],
    ["konigsindisch", "kings indian"],
    ["damengambit", "queens gambit"],
    ["damenindisch", "queens indian"],
    ["slawisch", "slav"],
    ["londoner", "london"],
    ["nimzoindisch", "nimzo indian"],
    ["gruenfeld", "grunfeld"],
    ["aljechin", "alekhine"],
    ["vierspringer", "four knights"],
    ["zweispringer", "two knights"],
];

function expand(query: string): string {
    let q = normalize(query);
    for (const [de, en] of ALIASES) if (q.includes(de)) q = q.replace(de, en);
    return q;
}

// Sucht in den benannten Eröffnungen: alle Wörter müssen im Namen stehen.
// Pro Name nur die kürzeste Zugfolge, kürzere Namen (Hauptvarianten) zuerst.
export function searchOpenings(
    query: string,
    list: NamedOpening[] = allOpenings(),
    max = 40,
): NamedOpening[] {
    const words = expand(query).split(" ").filter(Boolean);
    if (words.length === 0) return [];
    const byName = new Map<string, NamedOpening>();
    for (const o of list) {
        const name = normalize(o.name);
        if (!words.every((w) => name.includes(w))) continue;
        const prev = byName.get(o.name);
        if (!prev || o.moves.length < prev.moves.length) byName.set(o.name, o);
    }
    const score = (o: NamedOpening) => {
        const name = normalize(o.name);
        // Trifft ein Wort einen Wortanfang, ist es wahrscheinlich gemeint
        const starts = words.filter((w) => name.split(" ").some((part) => part.startsWith(w)));

        // Die Wörter genau so hintereinander („leonhardt gambit“) zählen mehr
        const parts = name.split(" ");
        const phrase =
            words.length > 1 &&
            parts.some((_, i) => words.every((w, k) => parts[i + k]?.startsWith(w)))
                ? -50
                : 0;
        return (words.length - starts.length) * 100 + phrase + o.name.length + o.moves.length;
    };
    return [...byName.values()].sort((a, b) => score(a) - score(b)).slice(0, max);
}

// „Petrov's Defense: Stafford Gambit“ -> „Petrov's Defense“
export function openingFamily(name: string): string {
    return name.split(":")[0].trim();
}

// Der Teil hinter dem Doppelpunkt, sonst der ganze Name
export function openingShortName(name: string): string {
    const parts = name.split(":");
    return (parts[1] ?? parts[0]).trim();
}

// Wer die Eröffnung „macht“: wer den letzten Zug der Zugfolge zieht.
// Stafford (3...Nc6) ist Schwarz, London (3.Bf4) ist Weiß.
export function openingColor(o: NamedOpening): LineColor {
    return o.moves.length % 2 === 1 ? "white" : "black";
}

// Bekannte Fortsetzungen der Eröffnung aus der Liste: Zugfolgen, die mit der
// Eröffnung beginnen und länger sind, nach Länge, ohne doppelte Namen.
export function knownVariations(
    opening: NamedOpening,
    list: NamedOpening[] = allOpenings(),
    max = 12,
): NamedOpening[] {
    const base = opening.moves;
    const seen = new Set<string>();
    return list
        .filter((o) => o.moves.length > base.length && base.every((m, i) => o.moves[i] === m))
        .sort((a, b) => a.moves.length - b.moves.length || a.name.localeCompare(b.name))
        .filter((o) => {
            const key = `${o.name} ${o.moves.join(" ")}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .slice(0, max);
}

// Der Name der genauesten Eröffnung, die zu diesen Zügen passt
export function openingOfMoves(
    moves: string[],
    list: NamedOpening[] = allOpenings(),
): NamedOpening | null {
    let best: NamedOpening | null = null;
    for (const o of list) {
        if (o.moves.length > moves.length) continue;
        if (!o.moves.every((m, i) => moves[i] === m)) continue;
        if (!best || o.moves.length > best.moves.length) best = o;
    }
    return best;
}

// ---------- Lernprojekt ----------

export type OpeningReference =
    // Lichess-Spieler: seine Partien in dieser Farbe werden als Datenbank geladen
    | { kind: "player"; name: string; path: string | null; games: number | null }
    // Eigene Datenbank (auch aus einer PGN-Datei importiert)
    | { kind: "database"; path: string; title: string }
    | { kind: "masters" }
    | { kind: "lichess" };

export type OpeningStudy = {
    id: string;
    name: string;
    eco: string;
    moves: string[];
    color: LineColor;
    repertoire: { path: string; name: string } | null;
    reference: OpeningReference | null;
    // Wo man zuletzt war, damit es dort weitergeht
    last: string[];
    created: number;
};

// Alle angefangenen Eröffnungen, die aktive zuerst
export const coachOpeningStudiesAtom = atomWithStorage<OpeningStudy[]>(
    "jbl-coach-opening-studies",
    [],
);
export const coachActiveStudyAtom = atom(
    (get) => get(coachOpeningStudiesAtom)[0] ?? null,
    (get, set, update: OpeningStudy | null) => {
        const list = get(coachOpeningStudiesAtom);
        if (!update) {
            set(coachOpeningStudiesAtom, list.slice(1));
            return;
        }
        set(
            coachOpeningStudiesAtom,
            [update, ...list.filter((s) => s.id !== update.id)].slice(0, 12),
        );
    },
);

// Von außen vorgegeben (Gambit-Ecke, 1.2.65): Eröffnung, Farbe und Referenzspieler
export type OpeningPreset = { opening: NamedOpening; color: LineColor; player?: string };

// In welchem Tab das Fenster offen ist (null = zu) und mit welchem Schritt
export const coachOpeningOpenAtom = atom<{
    tabId: string;
    step: "choose" | "build";
    preset?: OpeningPreset;
} | null>(null);

export function newStudy(opening: NamedOpening, color: LineColor): OpeningStudy {
    return {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: opening.name,
        eco: opening.eco,
        moves: opening.moves,
        color,
        repertoire: null,
        reference: null,
        last: opening.moves,
        created: Date.now(),
    };
}

// Die Stellung nach der Eröffnung (für die Prüfung eines Referenzspielers)
export function studyFen(moves: string[]): string | null {
    return playLine(moves)?.fen ?? null;
}

// Beliebte Eröffnungen als Startauswahl, wenn noch nichts gesucht ist.
// Name wie in der Liste, Farbe die man damit meist lernt.
export const POPULAR_OPENINGS: { name: string; moves: string }[] = [
    { name: "Italian Game", moves: "e4 e5 Nf3 Nc6 Bc4" },
    { name: "Ruy Lopez", moves: "e4 e5 Nf3 Nc6 Bb5" },
    { name: "Queen's Pawn Game: London System", moves: "d4 d5 Nf3 Nf6 Bf4" },
    { name: "Queen's Gambit", moves: "d4 d5 c4" },
    { name: "Vienna Game", moves: "e4 e5 Nc3" },
    { name: "Scotch Game", moves: "e4 e5 Nf3 Nc6 d4" },
    { name: "Sicilian Defense", moves: "e4 c5" },
    { name: "French Defense", moves: "e4 e6" },
    { name: "Caro-Kann Defense", moves: "e4 c6" },
    { name: "Scandinavian Defense", moves: "e4 d5" },
    { name: "King's Indian Defense", moves: "d4 Nf6 c4 g6 Nc3" },
    { name: "Petrov's Defense: Stafford Gambit", moves: "e4 e5 Nf3 Nf6 Nxe5 Nc6" },
];

// Die beliebten Eröffnungen mit ihren Daten aus der Liste
export function popularOpenings(list: NamedOpening[] = allOpenings()): NamedOpening[] {
    return POPULAR_OPENINGS.map(
        (p) =>
            list.find((o) => o.name === p.name && o.moves.join(" ") === p.moves) ?? {
                eco: "",
                name: p.name,
                moves: p.moves.split(" "),
            },
    );
}
