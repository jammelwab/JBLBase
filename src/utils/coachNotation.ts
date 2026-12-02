import type { Chess } from "chessops/chess";
import { Chess as ChessPos } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";

// Schachnotation in den Texten der KI (1.2.58): Züge haben eigene Regeln,
// auch am Satzanfang. „dxc5“ ist ein Bauernschlag, „Dxc5“ wäre die Dame.
// Claude soll Züge genau so schreiben, wie sie in den Fakten stehen, mit den
// englischen Figurenbuchstaben (K, Q, R, B, N) wie überall im Coach. Was
// trotzdem anders herauskommt (großgeschriebener Bauernzug am Satzanfang,
// deutsche Buchstaben wie „Lc3“), wird hier gegen die Züge der Fakten und die
// legalen Züge der Stellungen geprüft und richtig geschrieben.

const GERMAN: Record<string, string> = { K: "K", D: "Q", T: "R", L: "B", S: "N" };

// Ein Wort, das ein Zug sein könnte: Figur oder (großgeschriebene) Linie
// vorne, Zielfeld, Umwandlung, Schach. Rochade auch mit Nullen.
const TOKEN =
    /(?<![\p{L}\p{N}])(?:[OoO0]-[OoO0](?:-[OoO0])?|[KQRBNDTLSA-Ha-h]?[a-h]?[1-8]?[x:×]?[A-Ha-h][1-8](?:=?[QRBNDTLS])?)[+#]?(?![\p{L}\p{N}])/gu;

/** Die Fakten, die die App an die KI schickt (nur was hier gebraucht wird). */
export type NotationFacts = {
    fen?: unknown;
    move?: unknown;
    best?: unknown;
    line?: unknown;
    bestLine?: unknown;
    moments?: unknown;
};

const strings = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];

const bare = (san: string) => san.replace(/[+#]+$/, "");

function position(fen: string): Chess | null {
    const setup = parseFen(fen);
    if (setup.isErr) return null;
    const pos = ChessPos.fromSetup(setup.value);
    return pos.isErr ? null : pos.value;
}

function play(pos: Chess, san: string): Chess | null {
    const move = parseSan(pos, san);
    if (!move) return null;
    const next = pos.clone();
    next.play(move);
    return next;
}

// Alle Stellungen, in denen ein Zug aus dem Text gespielt worden sein kann:
// vor dem Zug, nach dem Zug, entlang der Linien der Engine.
function positions(facts: NotationFacts): Chess[] {
    if (typeof facts.fen !== "string") return [];
    const start = position(facts.fen);
    if (!start) return [];
    const out: Chess[] = [start];
    const walk = (from: Chess, moves: string[]) => {
        let pos: Chess | null = from;
        for (const san of moves) {
            pos = pos && play(pos, san);
            if (!pos) return;
            out.push(pos);
        }
    };
    if (typeof facts.move === "string") {
        const after = play(start, facts.move);
        if (after) {
            out.push(after);
            walk(after, strings(facts.line));
        }
    }
    walk(start, strings(facts.bestLine));
    return out;
}

// Die Züge, die in den Fakten genannt werden
function factMoves(facts: NotationFacts): string[] {
    const list = [
        facts.move,
        facts.best,
        ...strings(facts.line),
        ...strings(facts.bestLine),
        ...(Array.isArray(facts.moments)
            ? facts.moments.flatMap((m) =>
                  m && typeof m === "object"
                      ? [(m as { move?: unknown }).move, (m as { best?: unknown }).best]
                      : [],
              )
            : []),
    ];
    return list.filter((s): s is string => typeof s === "string" && s.length > 0);
}

// Mögliche Lesarten eines Worts, die wahrscheinlichste zuerst
function readings(word: string): string[] {
    const text = word.replace(/[:×]/g, "x");
    if (/^[Oo0]-[Oo0](-[Oo0])?$/.test(text)) return [text.length > 3 ? "O-O-O" : "O-O"];
    const out: string[] = [];
    const add = (s: string) => {
        if (!out.includes(s)) out.push(s);
    };
    const first = text[0];
    const rest = text.slice(1);
    const promo = (s: string) =>
        s.replace(/=?([QRBNDTLS])$/, (_m, c: string) => `=${GERMAN[c] ?? c}`);
    // Großgeschriebene Linie vorne (Satzanfang): ein Bauernzug, „Dxc5“ → „dxc5“
    const pawn = /^[A-H]/.test(first) && /^x?[a-h][1-8]|^[1-8]/.test(rest);
    // Englische Figur so wie geschrieben (B ist hier der Läufer)
    if (/^[KQRBN]/.test(first)) add(promo(text));
    // „D“ am Satzanfang ist meist der großgeschriebene d-Bauer, sonst die Dame
    if (pawn) add(promo(first.toLowerCase() + rest));
    if (/^[DTLS]/.test(first)) add(promo(GERMAN[first] + rest));
    if (/^[a-h]/.test(first)) add(promo(text));
    // Nur ein großgeschriebenes Feld („E4“)
    if (/^[A-H][1-8]/.test(text)) add(first.toLowerCase() + rest);
    return out;
}

function legal(pos: Chess, san: string): string | null {
    const move = parseSan(pos, san);
    return move && pos.isLegal(move) ? makeSan(pos, move) : null;
}

// Ein Wort richtig schreiben, oder null, wenn es kein Zug ist
function fixWord(word: string, known: string[], places: Chess[]): string | null {
    const check = /[+#]$/.test(word) ? word.slice(-1) : "";
    const core = bare(word);
    const options = readings(core);
    // Zuerst die Züge aus den Fakten, genau so geschrieben wie dort
    for (const o of options) {
        const hit = known.find((k) => bare(k) === o);
        if (hit) return check ? hit : bare(hit);
    }
    // Dann die legalen Züge der Stellungen
    for (const o of options)
        for (const pos of places) {
            const san = legal(pos, o);
            if (san) return check ? san : bare(san);
        }
    // Keine Stellung passt: eindeutige deutsche Buchstaben trotzdem
    // übersetzen, damit die Notation einheitlich bleibt
    if (/^[TLS][a-h]?[1-8]?x?[a-h][1-8]/.test(core)) return GERMAN[core[0]] + word.slice(1);
    if (/^[A-H][1-8]$/.test(core)) return core.toLowerCase() + check;
    if (options[0]?.startsWith("O-O")) return options[0] + check;
    return null;
}

/**
 * Schreibt die Züge in einem Text der KI richtig: so wie in den Fakten bzw.
 * als legaler Zug (englische SAN). Wörter, die kein Zug sind, bleiben.
 */
export function fixCoachNotation(text: string, facts: NotationFacts): string {
    if (!text) return text;
    const known = factMoves(facts);
    let places: Chess[] | null = null;
    return text.replace(TOKEN, (word) => {
        places ??= positions(facts);
        return fixWord(word, known, places) ?? word;
    });
}
