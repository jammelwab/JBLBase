import { expect, test } from "vitest";
import type { BestMoves, ScoreValue } from "@/bindings";
import { classifyMove, getWinChanceLoss, scoreOfPlayedMove } from "../moveClassification";

const cp = (value: number): ScoreValue => ({ type: "cp", value });

test("a sacrifice that is (nearly) best is brilliant", () => {
    // 22...Rxh3 in a won position: offered rook, barely any loss.
    expect(
        classifyMove({ winChanceLoss: 1.5, isSacrifice: true, winChanceAfter: 96, isBest: true }),
    ).toBe("brilliant");
    // Not when the mover stands worse afterwards, loses too much or was in check.
    expect(classifyMove({ winChanceLoss: 1, isSacrifice: true, winChanceAfter: 40 })).toBe(
        "excellent",
    );
    expect(classifyMove({ winChanceLoss: 4, isSacrifice: true, winChanceAfter: 80 })).toBe("good");
    expect(
        classifyMove({ winChanceLoss: 0, isSacrifice: true, winChanceAfter: 80, inCheck: true }),
    ).toBe("excellent");
});

test("giving back the opponent's gift is a missed chance", () => {
    // 4.d5 after 3...Bb4: Black had given away 9 points, d5 gives back 17.
    expect(classifyMove({ winChanceLoss: 17, opponentGift: 9 })).toBe("miss");
    expect(classifyMove({ winChanceLoss: 6, opponentGift: 4 })).toBe("miss");
    // No gift before, or only a small part of it given back: a normal error.
    expect(classifyMove({ winChanceLoss: 17, opponentGift: 1 })).toBe("mistake");
    expect(classifyMove({ winChanceLoss: 6, opponentGift: 20 })).toBe("inaccuracy");
    // A blunder stays a blunder.
    expect(classifyMove({ winChanceLoss: 30, opponentGift: 20 })).toBe("blunder");
});

test("the played move is scored from the same search as the best move", () => {
    const line = (san: string, value: number) =>
        ({ sanMoves: [san], score: { value: cp(value), wdl: null } }) as unknown as BestMoves;
    const prev = [line("Nf3", 40), line("e4", 25)];
    expect(scoreOfPlayedMove(prev, "e4", cp(-80))).toEqual(cp(25));
    expect(scoreOfPlayedMove(prev, "a4", cp(-80))).toEqual(cp(-80));
    // A noisy jump in the next search no longer turns a near-best move into an error.
    expect(getWinChanceLoss(cp(40), scoreOfPlayedMove(prev, "e4", cp(-80)), "white")).toBeLessThan(
        2,
    );
});
