import { attacks, kingAttacks, pawnAttacks } from "chessops/attacks";
import { opposite, squareFile, squareRank } from "chessops/util";
import type { Chess } from "chessops/chess";
import type { Color } from "chessops";
import { parseSan } from "chessops/san";
import { makeUci, type NormalMove } from "chessops";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import {
    coachLessonsDoneAtom,
    completeLessonAtom,
    exampleLine,
    playLine,
    taskLine,
    judgeTask,
    type Lesson,
    type LessonTask,
    LESSON_PATHS,
    LESSON_XP,
    LESSONS,
    newLesson,
    taskPosition,
    unlockedLessons,
    extraLessonLevel,
    visibleLessons,
} from "./coachLessonsData";
import { sanToSquares } from "@/utils/gamesTree";
import { introDue, introReminder } from "./coachIntroState";
import { coachXpAtom } from "./coachState";

// Aljechins Kanone: auf einer Linie, von der eigenen Grundreihe aus gesehen,
// direkt hintereinander Dame, Turm, Turm
function hasGun(pos: Chess, color: Color): boolean {
    for (let file = 0; file < 8; file++) {
        const ranks = color === "white" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
        const pieces = ranks
            .map((r) => pos.board.get(r * 8 + file))
            .filter((p): p is NonNullable<typeof p> => !!p);
        for (let i = 0; i + 2 < pieces.length; i++) {
            const [a, b, c] = pieces.slice(i, i + 3);
            if (
                [a, b, c].every((p) => p.color === color) &&
                a.role === "queen" &&
                b.role === "rook" &&
                c.role === "rook"
            )
                return true;
        }
    }
    return false;
}

// Alle Züge, nach denen der Gegner matt ist
function matingMoves(pos: Chess): string[] {
    const out: string[] = [];
    for (const [from, dests] of pos.allDests())
        for (const to of dests) {
            const after = pos.clone();
            after.play({ from, to });
            if (after.isCheckmate()) out.push(`${from}-${to}`);
        }
    return out;
}

const VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

// Zeigt der Zug wirklich das Motiv der Lektion?
function motif(lesson: Lesson, task: LessonTask, san: string): boolean {
    const pos = taskPosition(task.fen);
    const them = opposite(pos.turn);
    const move = parseSan(pos, san) as NormalMove | undefined;
    if (!move) return false;
    const uci = makeUci(move);
    // Rochade schreibt chessops als König schlägt Turm; das prüft der eigene Test
    if (lesson.check !== "castle" && judgeTask(lesson, task, uci) !== "right") return false;
    const captured = pos.board.get(move.to);
    const piece = pos.board.get(move.from)!;
    const after = pos.clone();
    after.play(move);
    // Das Ziel ist sicher: der Gegner kann die Figur nicht schlagen
    const safe = after.kingAttackers(move.to, them, after.board.occupied).isEmpty();
    const big = after.board.queen.union(after.board.rook);
    switch (lesson.check) {
        case "mate":
            return after.isCheckmate();
        case "capture":
            return captured?.color === them && safe;
        case "bestCapture": {
            let best = 0;
            for (const [, dests] of pos.allDests())
                for (const to of dests) {
                    const c = pos.board.get(to);
                    if (c?.color === them) best = Math.max(best, VALUE[c.role]);
                }
            return safe && !!captured && VALUE[captured.role] === best;
        }
        case "castle":
            return san.startsWith("O-O") && piece.role === "king";
        case "fork": {
            const hit = attacks(piece, move.to, after.board.occupied)
                .intersect(after.board[them])
                .intersect(after.board.king.union(big));
            return safe && hit.size() >= 2;
        }
        case "pin":
            return after.ctx().blockers.intersect(after.board[them]).nonEmpty();
        case "skewer": {
            const king = after.board.kingOf(them)!;
            const behind = attacks(piece, move.to, after.board.occupied.without(king))
                .intersect(after.board[them])
                .intersect(big);
            return after.isCheck() && behind.nonEmpty();
        }
        case "discovered":
            return after.ctx().checkers.without(move.to).nonEmpty();
        case "doubleCheck":
            return after.ctx().checkers.size() >= 2;
        case "underpromotion":
            return !!move.promotion && move.promotion !== "queen";
        case "check":
            return after.isCheck();
        // Mit Stockfish geprüft (bester Zug, deutlich vor dem zweitbesten);
        // hier zählt, dass die Lösung ein legaler Zug ist
        case "decoy":
        case "overload":
        // 1.2.68: Puzzles aus der Puzzle-Auswahl, mit Stockfish geprüft
        case "deflection":
        case "interference":
        case "clearance":
        case "xRay":
        case "trappedPiece":
        // 1.2.73: ebenso
        case "defensiveMove":
        case "mateIn3":
        case "removeDefender":
        case "opposition":
        case "breakthrough":
        case "square":
            return true;
        // Stellungsspiel (1.2.25): die Idee im Brett nachprüfen
        case "outpost": {
            // Springer im gegnerischen Lager, vom eigenen Bauern gedeckt, und
            // kein gegnerischer Bauer kann ihn je vertreiben
            const rank = squareRank(move.to);
            const file = squareFile(move.to);
            const forward = pos.turn === "white" ? 1 : -1;
            const deep = pos.turn === "white" ? rank >= 4 : rank <= 3;
            const guarded = pawnAttacks(them, move.to)
                .intersect(after.board.pawn)
                .intersect(after.board[pos.turn])
                .nonEmpty();
            const chaser = [...after.board.pawn.intersect(after.board[them])].some(
                (s) => Math.abs(squareFile(s) - file) === 1 && (squareRank(s) - rank) * forward > 0,
            );
            return piece.role === "knight" && deep && guarded && !chaser;
        }
        case "openFile": {
            const file = squareFile(move.to);
            const pawnOnFile = [...after.board.pawn].some((s) => squareFile(s) === file);
            return piece.role === "rook" && squareFile(move.from) !== file && !pawnOnFile;
        }
        case "seventhRank":
            return piece.role === "rook" && squareRank(move.to) === (pos.turn === "white" ? 6 : 1);
        case "blockade": {
            // Springer direkt vor einem gegnerischen Bauern
            const ahead = move.to + (pos.turn === "white" ? 8 : -8);
            const p = after.board.get(ahead);
            return piece.role === "knight" && p?.role === "pawn" && p.color === them;
        }
        case "passedPawn": {
            // Ein Freibauer läuft: vor ihm und daneben keine gegnerischen Bauern
            const file = squareFile(move.from);
            const rank = squareRank(move.from);
            const forward = pos.turn === "white" ? 1 : -1;
            const stopper = [...pos.board.pawn.intersect(pos.board[them])].some(
                (s) => Math.abs(squareFile(s) - file) <= 1 && (squareRank(s) - rank) * forward > 0,
            );
            return piece.role === "pawn" && !stopper;
        }
        // 1.2.33: nach jeder Antwort gibt es ein Matt in eins
        case "mateIn2": {
            if (after.isCheckmate()) return false;
            for (const [from, dests] of after.allDests())
                for (const to of dests) {
                    const reply = after.clone();
                    reply.play({ from, to });
                    let mates = false;
                    for (const [f2, d2] of reply.allDests())
                        for (const t2 of d2) {
                            const last = reply.clone();
                            last.play({ from: f2, to: t2 });
                            if (last.isCheckmate()) mates = true;
                        }
                    if (!mates) return false;
                }
            return true;
        }
        case "queenFork":
        case "rookFork":
        case "pawnFork": {
            const role = { queenFork: "queen", rookFork: "rook", pawnFork: "pawn" }[lesson.check];
            const targets = after.board[them].diff(after.board.pawn);
            const hit = attacks(piece, move.to, after.board.occupied).intersect(targets);
            return piece.role === role && !captured && hit.size() >= 2 && (role === "pawn" || safe);
        }
        // Zwischenzug: erst ein Schach oder ein Schlag
        case "intermezzo":
            return after.isCheck() || !!captured;
        // Zugzwang: ein ruhiger Zug, kein Schach und nichts geschlagen
        case "zugzwang":
            return !after.isCheck() && !captured;
        // Die Kanone steht nach dem Zug, vorher nicht, und nur dieser Zug baut sie
        case "alekhinesGun": {
            if (hasGun(pos, pos.turn) || !hasGun(after, pos.turn)) return false;
            let guns = 0;
            for (const [from, dests] of pos.allDests())
                for (const to of dests) {
                    const other = pos.clone();
                    other.play({ from, to });
                    if (hasGun(other, pos.turn)) guns++;
                }
            return guns === 1;
        }
        // Umwandlung: die Lösung wandelt um, oder in der Folge wandelt man selbst um
        case "promotion": {
            if (move.promotion) return true;
            const i = lesson.tasks.indexOf(task);
            const line = taskLine(lesson, i, san).slice(1);
            return line.some((m, j) => j % 2 === 1 && m.includes("="));
        }
        // 1.2.73
        // Schlag oder Schach auf f7 bzw. f2
        case "f7Attack":
            return ["f7", "f2"].includes(san.replace(/[^a-h1-8]/g, "").slice(-2));
        case "exposedKing":
            return after.isCheck();
        // Opfer: die Figur kann geschlagen werden und ist mehr wert als ihr Fang
        case "sacrifice":
            return !safe && VALUE[piece.role] > (captured ? VALUE[captured.role] : 0) + 1;
        // Windmühle: in der Folge gibt man mindestens zweimal Abzugsschach
        case "windmill": {
            const line = taskLine(lesson, lesson.tasks.indexOf(task), san);
            const board = pos.clone();
            let discovered = 0;
            for (const [j, m] of line.entries()) {
                const mv = parseSan(board, m) as NormalMove;
                board.play(mv);
                if (j % 2 === 0 && board.ctx().checkers.without(mv.to).nonEmpty()) discovered++;
            }
            return discovered >= 2;
        }
        // En passant: der Bauer schlägt schräg auf ein leeres Feld
        case "enPassant":
            return (
                piece.role === "pawn" && squareFile(move.from) !== squareFile(move.to) && !captured
            );
        // Bauer ab der fünften Reihe (aus eigener Sicht) zieht vor
        case "advancedPawn": {
            const rank = pos.turn === "white" ? squareRank(move.from) : 7 - squareRank(move.from);
            return piece.role === "pawn" && rank >= 4;
        }
        // Endspiel: geprüft wird das Material in theme()
        case "endgameWin":
            return true;
        case "umbrella": {
            // Der König stellt sich direkt vor einen gegnerischen Bauern
            const ahead = move.to + (pos.turn === "white" ? 8 : -8);
            const p = after.board.get(ahead);
            return piece.role === "king" && p?.role === "pawn" && p.color === them;
        }
    }
}

// Lektionen mit gleicher Prüfung (z. B. "mateIn2") zeigen verschiedene
// Ideen; hier wird die Idee selbst geprüft, nicht nur das Matt (1.2.55)
function theme(lesson: Lesson, task: LessonTask, san: string): boolean {
    const pos = taskPosition(task.fen);
    const move = parseSan(pos, san) as NormalMove;
    const piece = pos.board.get(move.from)!;
    const after = pos.clone();
    after.play(move);
    const replies = [...after.allDests()].filter(([, dests]) => dests.has(move.to));
    switch (lesson.id) {
        // Die Dame stellt sich hin und der Gegner muss sie nehmen
        case "queenSac":
            return (
                piece.role === "queen" &&
                replies.length > 0 &&
                [...after.allDests()].every(([, dests]) => [...dests].every((to) => to === move.to))
            );
        // Stiller Zug: kein Schach, nichts geschlagen
        case "quietMove":
            return !after.isCheck() && !pos.board.get(move.to);
        // Mattbilder II (1.2.68): genau ein Matt, und es zeigt das Bild
        case "hookMate":
        case "dovetailMate":
        case "operaMate": {
            if (matingMoves(pos).length !== 1) return false;
            const king = after.board.kingOf(opposite(pos.turn))!;
            const near =
                Math.abs(squareFile(king) - squareFile(move.to)) <= 1 &&
                Math.abs(squareRank(king) - squareRank(move.to)) <= 1;
            const guards = (role: string) =>
                [...after.board[pos.turn]].filter(
                    (s) =>
                        after.board.get(s)!.role === role &&
                        attacks(after.board.get(s)!, s, after.board.occupied).has(move.to),
                );
            if (lesson.id === "hookMate") {
                // Turm neben dem König, vom Springer gedeckt, der vom Bauern gedeckt ist
                return (
                    piece.role === "rook" &&
                    near &&
                    guards("knight").some((n) =>
                        pawnAttacks(opposite(pos.turn), n)
                            .intersect(after.board.pawn)
                            .intersect(after.board[pos.turn])
                            .nonEmpty(),
                    )
                );
            }
            if (lesson.id === "dovetailMate")
                // Dame schräg neben dem König
                return (
                    piece.role === "queen" &&
                    near &&
                    squareFile(king) !== squareFile(move.to) &&
                    squareRank(king) !== squareRank(move.to)
                );
            // Opernmatt: Turm auf der Grundreihe, vom Läufer gedeckt
            const backRank = pos.turn === "white" ? 7 : 0;
            return (
                piece.role === "rook" &&
                squareRank(move.to) === backRank &&
                guards("bishop").length > 0
            );
        }
        // Mattbilder III bis V (1.2.73): genau ein Matt, und es zeigt das Bild
        case "doubleBishopMate":
        case "killBoxMate":
        case "vukovicMate":
        case "cornerMate":
        case "morphysMate":
        case "pillsburysMate":
        case "balestraMate":
        case "blindSwineMate":
        case "triangleMate":
            return matingMoves(pos).length === 1 && matePattern(lesson.id, pos, move);
        // Endspiele (1.2.73): außer König und Bauern nur diese Figuren
        case "rookEndgame":
            return pieceSets(pos).every((s) => s.length > 0 && s.every((r) => r === "rook"));
        case "minorEndgame":
            return pieceSets(pos).every(
                (s) => s.length > 0 && s.every((r) => r === "knight" || r === "bishop"),
            );
        case "queenEndgame":
            return pieceSets(pos).every((s) => s.length === 1 && s[0] === "queen");
        default:
            return true;
    }
}

// Figuren außer König und Bauern, je Seite
function pieceSets(pos: Chess): string[][] {
    return (["white", "black"] as const).map((c) =>
        [...pos.board[c]]
            .map((s) => pos.board.get(s)!.role)
            .filter((r) => r !== "king" && r !== "pawn"),
    );
}

// Die Mattbilder aus den Lichess-Themen, nach dem Mattzug geprüft
function matePattern(id: string, pos: Chess, move: NormalMove): boolean {
    const me = pos.turn;
    const after = pos.clone();
    after.play(move);
    const king = after.board.kingOf(opposite(me))!;
    const piece = after.board.get(move.to)!;
    const near = (a: number, b: number) =>
        Math.abs(squareFile(a) - squareFile(b)) <= 1 &&
        Math.abs(squareRank(a) - squareRank(b)) <= 1;
    const mine = (role: string) =>
        [...after.board[me]].filter((s) => after.board.get(s)!.role === role);
    const hits = (s: number, target: number) =>
        attacks(after.board.get(s)!, s, after.board.occupied).has(target);
    // Eine eigene Figur dieser Art (nicht die ziehende) deckt ein Fluchtfeld
    const guardsFlight = (role: string, skip = -1) =>
        mine(role).some((s) => s !== skip && [...kingAttacks(king)].some((f) => hits(s, f)));
    const seventh = me === "white" ? 6 : 1;
    switch (id) {
        case "doubleBishopMate":
            return piece.role === "bishop" && guardsFlight("bishop", move.to);
        case "killBoxMate":
            // Turm neben dem König, die Dame deckt ihn schräg
            return (
                piece.role === "rook" &&
                near(move.to, king) &&
                mine("queen").some(
                    (q) =>
                        hits(q, move.to) &&
                        Math.abs(squareFile(q) - squareFile(move.to)) ===
                            Math.abs(squareRank(q) - squareRank(move.to)),
                )
            );
        case "vukovicMate":
            return piece.role === "rook" && near(move.to, king) && guardsFlight("knight");
        case "cornerMate":
            return (
                [0, 7, 56, 63].includes(king) &&
                (piece.role === "knight" ||
                    guardsFlight("knight") ||
                    mine("knight").some((n) => near(n, king)))
            );
        case "morphysMate":
            return piece.role === "bishop" && guardsFlight("rook");
        case "pillsburysMate":
            return piece.role === "rook" && guardsFlight("bishop");
        case "balestraMate":
            return piece.role === "bishop" && !near(move.to, king) && guardsFlight("queen");
        case "blindSwineMate":
            return (
                piece.role === "rook" &&
                mine("rook").filter((s) => squareRank(s) === seventh).length >= 2
            );
        case "triangleMate": {
            const other = piece.role === "rook" ? "queen" : "rook";
            return (
                (piece.role === "rook" || piece.role === "queen") &&
                near(move.to, king) &&
                mine(other).some((s) => hits(s, move.to))
            );
        }
    }
    return false;
}

describe("Lektionen", () => {
    it("23 Pfade mit je drei Lektionen und drei Aufgaben", () => {
        expect(LESSONS).toHaveLength(69);
        expect(LESSON_PATHS).toHaveLength(23);
        for (const path of LESSON_PATHS)
            expect(LESSONS.filter((l) => l.path === path)).toHaveLength(3);
        // Die Pfade liegen in Reihenfolge hintereinander
        expect(LESSONS.map((l) => LESSON_PATHS.indexOf(l.path))).toEqual(
            [...LESSONS.map((l) => LESSON_PATHS.indexOf(l.path))].sort((a, b) => a - b),
        );
        expect(new Set(LESSONS.map((l) => l.id)).size).toBe(69);
        for (const l of LESSONS) {
            expect(l.tasks).toHaveLength(3);
            taskPosition(l.example.fen);
            for (const [a, b] of l.example.arrows) {
                expect(a).toMatch(/^[a-h][1-8]$/);
                expect(b).toMatch(/^[a-h][1-8]$/);
            }
        }
    });

    for (const lesson of LESSONS)
        for (const [i, task] of lesson.tasks.entries())
            it(`${lesson.id} ${i + 1}: Lösung zeigt das Motiv (${lesson.check})`, () => {
                expect(sanToSquares(task.fen, task.solutions[0])).not.toBeNull();
                for (const san of task.solutions) {
                    expect(motif(lesson, task, san)).toBe(true);
                    expect(theme(lesson, task, san)).toBe(true);
                }
            });

    it("bewertet Züge; Rochade auch als Königszug", () => {
        const castle = LESSONS.find((l) => l.id === "castle")!;
        expect(judgeTask(castle, castle.tasks[0], "e8g8")).toBe("right");
        expect(judgeTask(castle, castle.tasks[0], "e8h8")).toBe("right");
        expect(judgeTask(castle, castle.tasks[0], "a7a6")).toBe("wrong");
        expect(judgeTask(castle, castle.tasks[0], "e8e6")).toBe("illegal");
        const mate = LESSONS[0];
        expect(judgeTask(mate, mate.tasks[1], "a1a8")).toBe("right");
        expect(judgeTask(mate, mate.tasks[1], "a1a7")).toBe("wrong");
    });
});

describe("Folgezüge", () => {
    it("alle Folgen sind gültige Züge, Aufgaben-Folgen beginnen nach der Lösung", () => {
        for (const lesson of LESSONS) {
            const ex = exampleLine(lesson);
            expect(playLine(lesson.example.fen, ex)).toHaveLength(ex.length);
            for (const [i, task] of lesson.tasks.entries()) {
                const line = taskLine(lesson, i, task.solutions[0]);
                expect(playLine(task.fen, line)).toHaveLength(line.length);
            }
        }
        // Nur bei der Hauptlösung, sonst passt die Folge nicht
        const fork = LESSONS.find((l) => l.id === "fork")!;
        expect(taskLine(fork, 0, fork.tasks[0].solutions[0]).length).toBeGreaterThan(1);
        expect(taskLine(fork, 0, "Kd2")).toEqual([]);
    });
    it("spielt Züge mit Stellung und letztem Zug", () => {
        const steps = playLine("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", ["Ra8+", "Kd7", "Xx9"]);
        expect(steps.map((s) => s.san)).toEqual(["Ra8+", "Kd7"]);
        expect(steps[0].lastMove).toEqual(["a1", "a8"]);
    });
});

describe("Lernpfad", () => {
    it("Einstieg und Freischalten je Level", () => {
        expect(unlockedLessons(1, "rules")).toBe(1);
        expect(unlockedLessons(3, "rules")).toBe(3);
        expect(unlockedLessons(1, "knows")).toBe(4);
        expect(unlockedLessons(1, "regular")).toBe(7);
        expect(unlockedLessons(1, "club")).toBe(10);
        expect(unlockedLessons(50, "club")).toBe(12);
        expect(unlockedLessons(1, null)).toBe(4);
    });
    it("weitere Reihen erscheinen erst nach der Reihe davor, mit Schloss", () => {
        const ids = (from: number, to: number) => LESSONS.slice(from, to).map((l) => l.id);
        expect(visibleLessons([])).toBe(12);
        expect(visibleLessons(ids(0, 11))).toBe(12);
        expect(visibleLessons(ids(0, 12))).toBe(15);
        expect(visibleLessons(ids(0, 15))).toBe(18);
        expect(visibleLessons(ids(0, 24))).toBe(27);
        expect(visibleLessons(ids(0, 27))).toBe(30);
        expect(visibleLessons(ids(0, 30))).toBe(33);
        expect(visibleLessons(ids(0, 36))).toBe(39);
        expect(visibleLessons(ids(0, 45))).toBe(48);
        expect(visibleLessons(ids(0, 48))).toBe(51);
        expect(visibleLessons(ids(0, 66))).toBe(69);
        expect(visibleLessons(ids(0, 69))).toBe(69);
        // Die neuen Reihen (1.2.68) kommen nach den Gabeln
        expect(LESSONS.slice(36, 48).map((l) => l.path)).toEqual(
            ["disruption", "lines", "endgameTactics", "matePatterns"].flatMap((p) => [p, p, p]),
        );
        expect(extraLessonLevel(36)).toBe(34);
        // Die Reihen 17 bis 23 (1.2.73) kommen danach
        expect(LESSONS.slice(48).map((l) => l.path)).toEqual(
            [
                "kingAttack",
                "specialMoves",
                "foresight",
                "matePatterns2",
                "matePatterns3",
                "matePatterns4",
                "endgameTechnique",
            ].flatMap((p) => [p, p, p]),
        );
        // Ab Lektion 49 zwei pro Level, die letzte bei Level 56
        expect(extraLessonLevel(47)).toBe(45);
        expect(extraLessonLevel(48)).toBe(46);
        expect(extraLessonLevel(49)).toBe(46);
        expect(extraLessonLevel(50)).toBe(47);
        expect(extraLessonLevel(68)).toBe(56);
        expect(unlockedLessons(46, "club", ids(0, 49))).toBe(50);
        expect(unlockedLessons(46, "club", ids(0, 50))).toBe(50);
        expect(unlockedLessons(56, "club", ids(0, 68))).toBe(69);
        // Stellungsspiel kommt erst nach allen Taktik- und Endspiel-Reihen
        expect(LESSONS.slice(24, 30).map((l) => l.path)).toEqual([
            "position",
            "position",
            "position",
            "structure",
            "structure",
            "structure",
        ]);
        // Sichtbar, aber erst ab Level 10 und nach der vorigen Lektion offen
        expect(unlockedLessons(9, "club", ids(0, 12))).toBe(12);
        expect(unlockedLessons(10, "club", ids(0, 12))).toBe(13);
        expect(unlockedLessons(30, "club", ids(0, 12))).toBe(13);
        expect(unlockedLessons(30, "club", ids(0, 13))).toBe(14);
        expect(unlockedLessons(11, "club", ids(0, 14))).toBe(14);
        // Die nächste Reihe ist noch nicht sichtbar, also auch nicht offen
        expect(unlockedLessons(30, "club", ids(0, 15))).toBe(16);
        expect(extraLessonLevel(12)).toBe(10);
    });
    it("meldet eine neue Lektion nur einmal", () => {
        expect(newLesson(4, 3, [])?.id).toBe(LESSONS[3].id);
        expect(newLesson(4, 4, [])).toBeNull();
        expect(newLesson(4, 3, [LESSONS[3].id])).toBeNull();
    });
    it("XP nur beim ersten Abschluss", () => {
        const store = createStore();
        expect(store.set(completeLessonAtom, "fork")).toBe(LESSON_XP);
        expect(store.set(completeLessonAtom, "fork")).toBe(0);
        expect(store.set(completeLessonAtom, "nope")).toBe(0);
        expect(store.get(coachXpAtom)).toBe(LESSON_XP);
        expect(store.get(coachLessonsDoneAtom)).toEqual(["fork"]);
    });
});

describe("Einführung", () => {
    const base = { done: false, entry: null, later: false, reminded: false };
    it("kommt erst nach dem ersten Abgleich und nur einmal", () => {
        expect(introDue(base, true, false)).toBe(false);
        expect(introDue(base, false, true)).toBe(false);
        expect(introDue(base, true, true)).toBe(true);
        expect(introDue({ ...base, done: true }, true, true)).toBe(false);
        expect(introDue({ ...base, later: true }, true, true)).toBe(false);
    });
    it("nach „Später“ erinnert die Karte einmal", () => {
        expect(introReminder(base)).toBe(false);
        expect(introReminder({ ...base, later: true })).toBe(true);
        expect(introReminder({ ...base, later: true, reminded: true })).toBe(false);
        expect(introReminder({ ...base, later: true, done: true })).toBe(false);
    });
});
