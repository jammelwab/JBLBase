import {
    attacks,
    between,
    type Color,
    makeSquare,
    opposite,
    type Role,
    type Square,
} from "chessops";
import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { parseSan } from "chessops/san";

// Erklärfenster nach einem Fehler (1.2.12): Welches Taktikmotiv steckt in der
// Antwort des Gegners? Die App erkennt es selbst, Claude erklärt es nur.

export type MotifId = "mate" | "fork" | "pin" | "skewer" | "hanging";

export type Motif = {
    id: MotifId;
    // Kurze Beschreibung für Claude (Englisch, passt zur Prüfung der Function)
    text: string;
    // Felder für Pfeile am Brett: Angreifer und Ziele
    from?: string;
    targets: string[];
};

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
const NAME: Record<Role, string> = {
    pawn: "pawn",
    knight: "knight",
    bishop: "bishop",
    rook: "rook",
    queen: "queen",
    king: "king",
};

function attackersOf(pos: Chess, square: Square, by: Color): number {
    return pos.kingAttackers(square, by, pos.board.occupied).size();
}

// Stichwort zur Gabel, höchstens 40 Zeichen (Prüfung der Function). Früher
// wurde der Text einfach abgeschnitten, aus „knight and bishop“ wurde dann
// „knight and bisho“. Jetzt fallen hinten ganze Ziele weg.
export function forkText(piece: string, square: string, targets: string[]): string {
    for (let n = targets.length; n > 1; n--) {
        const text = `fork by ${piece} on ${square} hits ${targets.slice(0, n).join(" and ")}`;
        if (text.length <= 40) return text;
    }
    for (const text of [
        `${piece} on ${square} forks ${targets.slice(0, 2).join(", ")}`,
        `${piece} fork on ${square}`,
    ])
        if (text.length <= 40) return text;
    return "fork";
}

// Motive in der Antwort des Gegners. fen: Stellung nach deinem Zug,
// line: die Engine-Linie ab dort (der Gegner zieht zuerst), mateIn: falls der
// Gegner nach deinem Zug Matt setzen kann (Züge bis Matt). trade: Feld und
// Wert dessen, was dein Zug dort geschlagen hat; wird die Figur dort
// zurückgeschlagen, ist das ein Abtausch und keine ungedeckte Figur (1.2.34).
export function detectMotifs(
    fen: string,
    line: string[],
    mateIn: number | null,
    trade: { square: string; value: number } | null = null,
): Motif[] {
    const setup = parseFen(fen);
    if (setup.isErr) return [];
    const pos = Chess.fromSetup(setup.value);
    if (pos.isErr) return [];
    const before = pos.value;
    const out: Motif[] = [];
    if (mateIn !== null && mateIn > 0) {
        out.push({ id: "mate", text: `opponent mates in ${mateIn}`, targets: [] });
    }
    const first = line[0];
    if (!first) return out;
    const move = parseSan(before, first);
    if (!move || !("from" in move)) return out;
    const them = before.turn;
    const you = opposite(them);

    // Hängende Figur: der Gegner schlägt etwas, das du nicht gedeckt hattest
    const victim = before.board.get(move.to);
    if (victim && victim.color === you && victim.role !== "pawn") {
        const defended = attackersOf(before, move.to, you) > 0;
        const traded = trade?.square === makeSquare(move.to) && trade.value >= VALUE[victim.role];
        if (!defended && !traded) {
            out.push({
                id: "hanging",
                text: `undefended ${NAME[victim.role]} on ${makeSquare(move.to)} is lost`,
                from: makeSquare(move.from),
                targets: [makeSquare(move.to)],
            });
        }
    }

    const after = before.clone();
    after.play(move);
    const piece = after.board.get(move.to);
    if (!piece) return out;
    const occ = after.board.occupied;

    // Gabel: die gezogene Figur greift zwei wertvolle Figuren auf einmal an
    const hits: Square[] = [];
    for (const sq of attacks(piece, move.to, occ)) {
        const target = after.board.get(sq);
        if (!target || target.color !== you || target.role === "pawn") continue;
        const worthIt =
            target.role === "king" ||
            VALUE[target.role] > VALUE[piece.role] ||
            attackersOf(after, sq, you) === 0;
        if (worthIt) hits.push(sq);
    }
    // Kannst du die gabelnde Figur einfach schlagen, ist es keine Gabel (1.2.34)
    // 1.2.44: Auch wenn du sie gegen eine gleich viel oder weniger wertvolle
    // Figur abtauschen kannst (…Db4+ Dxb4), gewinnt die Gabel nichts.
    let cheapest = Infinity;
    for (const sq of after.kingAttackers(move.to, you, occ)) {
        const role = after.board.get(sq)?.role;
        if (role && role !== "king") cheapest = Math.min(cheapest, VALUE[role]);
    }
    const forkerFree =
        (attackersOf(after, move.to, you) > 0 && attackersOf(after, move.to, them) === 0) ||
        cheapest <= VALUE[piece.role];
    if (hits.length >= 2 && !forkerFree) {
        out.push({
            id: "fork",
            text: forkText(
                NAME[piece.role],
                makeSquare(move.to),
                // wertvollste zuerst, damit beim Kürzen die wichtigen bleiben
                hits
                    .map((sq) => after.board.get(sq)!.role)
                    .sort((x, y) => VALUE[y] - VALUE[x])
                    .map((role) => NAME[role]),
            ),
            from: makeSquare(move.to),
            targets: hits.map((sq) => makeSquare(sq)),
        });
    }

    // Fesselung und Spieß: eine Langschrittler-Linie durch zwei deiner Figuren
    if (piece.role === "bishop" || piece.role === "rook" || piece.role === "queen") {
        for (const front of attacks(piece, move.to, occ)) {
            const a = after.board.get(front);
            if (!a || a.color !== you) continue;
            // Kann die vordere Figur den Angreifer einfach schlagen (ungedeckt
            // oder nicht weniger wert), ist da weder Fesselung noch Spieß (1.2.34)
            if (
                attacks(a, front, occ).has(move.to) &&
                (attackersOf(after, move.to, them) === 0 || VALUE[a.role] <= VALUE[piece.role])
            )
                continue;
            // Was steht hinter der ersten Figur auf derselben Linie?
            const behind = attacks(piece, move.to, occ.without(front)).diff(
                attacks(piece, move.to, occ),
            );
            for (const back of behind) {
                const b = after.board.get(back);
                if (!b || b.color !== you) continue;
                if (!between(move.to, back).has(front)) continue;
                // 1.2.34: Ein Bauer vorne ist keine Fesselung, die man erklären
                // müsste, und dahinter muss mehr stehen als der Angreifer wert ist
                // (oder der König), sonst gewinnt die Linie nichts.
                const backCounts = b.role === "king" || VALUE[b.role] > VALUE[piece.role];
                // Spieß: vorne steht der König oder eine Figur, die mehr wert ist
                // als der Angreifer, dahinter kein Bauer (Stichproben 1.2.34:
                // „Spieß Dame und Bauer“ war fast immer falsch).
                const frontMustMove =
                    a.role === "king" ||
                    VALUE[a.role] > VALUE[piece.role] ||
                    attackersOf(after, front, you) === 0;
                if (
                    VALUE[b.role] > VALUE[a.role] &&
                    a.role !== "pawn" &&
                    b.role !== "pawn" &&
                    backCounts
                ) {
                    out.push({
                        id: "pin",
                        text: `pin ${NAME[a.role]} ${makeSquare(front)} to ${NAME[b.role]}`,
                        from: makeSquare(move.to),
                        targets: [makeSquare(front), makeSquare(back)],
                    });
                } else if (
                    VALUE[a.role] > VALUE[b.role] &&
                    a.role !== "pawn" &&
                    b.role !== "pawn" &&
                    frontMustMove &&
                    // 1.2.44: Ist die hintere Figur gedeckt und weniger wert als
                    // der Angreifer, gewinnt der Spieß nichts (Da8+ Kc7, der
                    // Turm d8 ist gedeckt)
                    (VALUE[b.role] > VALUE[piece.role] || attackersOf(after, back, you) === 0)
                ) {
                    out.push({
                        id: "skewer",
                        text: `skewer ${NAME[a.role]} ${makeSquare(front)} and ${NAME[b.role]}`,
                        from: makeSquare(move.to),
                        targets: [makeSquare(front), makeSquare(back)],
                    });
                }
            }
        }
    }
    // Höchstens vier Stichworte, wichtigste zuerst
    const order: MotifId[] = ["mate", "fork", "skewer", "pin", "hanging"];
    return out.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id)).slice(0, 4);
}
