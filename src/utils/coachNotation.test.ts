import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { describe, expect, it } from "vitest";
import { fixCoachNotation } from "./coachNotation";

function fenAfter(moves: string[]): string {
    const pos = Chess.default();
    for (const san of moves) pos.play(parseSan(pos, san)!);
    return makeFen(pos.toSetup());
}

// Die Partie aus der Meldung: 1.e4 c5 2.d4 Qa5+ 3.Bd2 Qd8 4.Nf3 d6 5.d5?!
const before = fenAfter(["e4", "c5", "d4", "Qa5+", "Bd2", "Qd8", "Nf3", "d6"]);
const facts = {
    fen: before,
    move: "d5",
    best: "dxc5",
    line: ["e6", "c4"],
    bestLine: ["dxc5", "dxc5"],
};

describe("fixCoachNotation", () => {
    it("keeps a pawn capture lower case at the start of a sentence", () => {
        expect(
            fixCoachNotation(
                "Dxc5 wäre hier klüger gewesen, aber d5 gibt dir immerhin Raum und Tempo.",
                facts,
            ),
        ).toBe("dxc5 wäre hier klüger gewesen, aber d5 gibt dir immerhin Raum und Tempo.");
    });

    it("finds the pawn capture without facts, from the legal moves", () => {
        expect(fixCoachNotation("Dxc5 war besser.", { fen: before })).toBe("dxc5 war besser.");
    });

    it("keeps a real queen move with a capital letter", () => {
        // Nach 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6 ist Qxf7# legal, kein Bauer kann nach f7
        const fen = fenAfter(["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6"]);
        expect(fixCoachNotation("Qxf7# beendet die Partie.", { fen, move: "Qxf7#" })).toBe(
            "Qxf7# beendet die Partie.",
        );
        // Deutsch geschrieben wird es die englische Dame
        expect(fixCoachNotation("Dxf7# beendet die Partie.", { fen })).toBe(
            "Qxf7# beendet die Partie.",
        );
    });

    it("writes German piece letters in English, like the rest of the coach", () => {
        const fen = fenAfter(["e4", "c5", "d4", "Qa5+"]);
        expect(
            fixCoachNotation("Ld2 räumt die Stellung und bereitet Lc3 vor, Sc3 geht auch.", {
                fen,
                move: "Bd2",
                line: ["Qd8", "Nf3"],
            }),
        ).toBe("Bd2 räumt die Stellung und bereitet Bc3 vor, Nc3 geht auch.");
    });

    it("leaves English moves, squares and plain words alone", () => {
        const text =
            "Nf3 lässt den Bauern auf c5 hängen, dxc5 wäre hier stärker gewesen. Das Feld d2 wartet.";
        expect(fixCoachNotation(text, facts)).toBe(text);
        expect(fixCoachNotation("Das ist Theorie, ganz solide gespielt.", facts)).toBe(
            "Das ist Theorie, ganz solide gespielt.",
        );
    });

    it("uses the move exactly as given in the facts", () => {
        expect(
            fixCoachNotation("Bxc5 wäre besser gewesen.", {
                moments: [{ move: "d5", mark: "?!", best: "bxc5" }],
            }),
        ).toBe("bxc5 wäre besser gewesen.");
        expect(fixCoachNotation("E4 ist ein guter Start.", { moments: [{ move: "e4" }] })).toBe(
            "e4 ist ein guter Start.",
        );
    });

    it("keeps the check sign only where the text had one", () => {
        const fen = fenAfter(["e4", "c5", "d4"]);
        expect(fixCoachNotation("Da5+ ist frech.", { fen })).toBe("Qa5+ ist frech.");
        expect(fixCoachNotation("Mit Da5 bietet Schwarz Schach.", { fen })).toBe(
            "Mit Qa5 bietet Schwarz Schach.",
        );
    });

    it("writes castling with the letter O", () => {
        expect(fixCoachNotation("0-0 bringt den König in Sicherheit.", {})).toBe(
            "O-O bringt den König in Sicherheit.",
        );
    });

    it("does not break on bad input", () => {
        expect(fixCoachNotation("", facts)).toBe("");
        expect(fixCoachNotation("Dxc5 war gut.", { fen: "kein fen", line: "x" })).toBe(
            "Dxc5 war gut.",
        );
    });
});
