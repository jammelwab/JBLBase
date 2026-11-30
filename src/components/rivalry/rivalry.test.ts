import { describe, expect, it } from "vitest";
import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { indexRepertoire } from "@/utils/repertoireTree";
import { lineTree } from "@/utils/gamesTree";
import { headToHead, prepTarget, rivalryTips, type Tip, walkthroughSteps } from "./rivalryTips";
import {
    buildRivalTree,
    DEFAULT_PAIR,
    parsePair,
    rivalIdByName,
    h2hCount,
    isHeadToHead,
    mergeGames,
    parseChessComGame,
    prepArrows,
    repertoireGaps,
    type RivalGame,
    treeMovesAt,
} from "./rivalryGames";
import { monthsToFetch } from "./rivalryStore";

const START = makeFen(Chess.default().toSetup());

function fenAfter(line: string[]): string {
    const pos = Chess.default();
    for (const san of line) pos.play(parseSan(pos, san)!);
    return makeFen(pos.toSetup());
}

let n = 0;
function game(
    white: string,
    black: string,
    result: RivalGame["result"],
    moves: string,
    ending = "resigned",
): RivalGame {
    n++;
    return {
        id: `https://www.chess.com/game/live/${n}`,
        white,
        black,
        result,
        end: 1_700_000_000 + n,
        speed: "rapid",
        ending,
        moves: moves.split(" "),
    };
}

describe("parseChessComGame", () => {
    it("liest Namen, Ergebnis, Ende und Züge", () => {
        const g = parseChessComGame({
            url: "https://www.chess.com/game/live/1",
            pgn: '[White "Ragingforlife"]\n[Black "mistersina"]\n\n1. e4 {[%clk 0:10:00]} 1... c5 2. Nf3 0-1',
            end_time: 1700000000,
            time_class: "rapid",
            rules: "chess",
            white: { username: "Ragingforlife", result: "timeout" },
            black: { username: "mistersina", result: "win" },
        });
        expect(g).toMatchObject({
            white: "ragingforlife",
            black: "mistersina",
            result: "0-1",
            ending: "timeout",
            moves: ["e4", "c5", "Nf3"],
        });
    });

    it("lässt Varianten und gestellte Stellungen weg", () => {
        const base = {
            url: "u",
            pgn: "1. e4 *",
            white: { username: "a", result: "win" },
            black: { username: "b", result: "resigned" },
        };
        expect(parseChessComGame({ ...base, rules: "chess960" })).toBeNull();
        expect(
            parseChessComGame({
                ...base,
                pgn: '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *',
            }),
        ).toBeNull();
    });
});

describe("mergeGames", () => {
    it("nimmt jede Partie einmal, älteste zuerst", () => {
        const a = game("a", "b", "1-0", "e4");
        const b = game("b", "a", "0-1", "d4");
        expect(mergeGames([b, a], [a]).map((g) => g.id)).toEqual([a.id, b.id]);
    });
});

describe("Baum", () => {
    const games = [
        game("ragingforlife", "mistersina", "1-0", "e4 c5 Nf3"),
        game("ragingforlife", "mistersina", "0-1", "e4 e5 Nf3"),
        game("mistersina", "ragingforlife", "1-0", "d4 d5"),
        // Ben gegen andere
        game("x", "mistersina", "1-0", "e4 c6 d4"),
        game("y", "mistersina", "1-0", "e4 c6 d4"),
        // fremde Züge gegen andere zählen nicht
        game("mistersina", "z", "1-0", "e4 e6"),
    ];
    const tree = buildRivalTree(games, "Ragingforlife", "mistersina");

    it("zählt direkte Partien je Spieler", () => {
        const first = treeMovesAt(tree, START);
        const e4 = first.find((m) => m.san === "e4")!;
        expect(e4.h2h).toEqual({ ragingforlife: 2 });
        expect(e4.others).toEqual({ mistersina: 1 });
        expect(
            h2hCount(
                first.find((m) => m.san === "d4")!,
                "mistersina",
            ),
        ).toBe(1);
        expect(isHeadToHead(games[0], "RAGINGFORLIFE", "MisterSina")).toBe(true);
    });

    it("zeigt Repertoire, rote und lila Pfeile", () => {
        // Aaron mit Weiß bereitet sich vor: Repertoire 1.e4 e5 (nur)
        const arrows = prepArrows(tree, fenAfter(["e4"]), "white", "mistersina", ["e5"]);
        expect(arrows).toEqual([
            { san: "e5", kind: "repertoire", count: 1 },
            { san: "c5", kind: "deviation", count: 1 },
            { san: "c6", kind: "others", count: 2 },
        ]);
        // Bin ich am Zug, gibt es nur das Repertoire
        expect(prepArrows(tree, START, "white", "mistersina", ["e4"])).toEqual([
            { san: "e4", kind: "repertoire", count: 0 },
        ]);
    });

    it("findet Lücken im Repertoire", () => {
        const index = indexRepertoire(lineTree(START, 0, ["e4", "e5", "Nf3"]));
        const gaps = repertoireGaps(games, "ragingforlife", "mistersina", "white", index);
        expect(gaps).toHaveLength(1);
        expect(gaps[0]).toMatchObject({ line: ["e4"], san: "c5", count: 1 });
    });
});

describe("Tipps", () => {
    it("Bilanz und Serie", () => {
        const games = [
            game("a", "b", "0-1", "e4 e5"),
            game("b", "a", "0-1", "e4 e5"),
            game("a", "b", "1-0", "e4 e5"),
        ];
        const r = headToHead(games, "a", "b");
        expect([r.wins, r.draws, r.losses, r.streak]).toEqual([2, 0, 1, 2]);
    });

    it("Lieblingszug, Verluste auf Zeit und schwache Eröffnungen", () => {
        const games = [
            ...Array.from({ length: 6 }, () => game("b", "x", "0-1", "d4 d5 c4 e6", "timeout")),
            game("a", "b", "0-1", "e4 c5 Nf3 d6"),
            game("a", "b", "0-1", "e4 c5 Nf3 d6"),
        ];
        const tips = rivalryTips(games, "a", "b", [], {});
        const kinds = tips.map((t) => t.kind);
        expect(kinds).toContain("record");
        expect(tips.find((t) => t.kind === "favorite")).toMatchObject({
            color: "white",
            line: ["d4", "d5"],
        });
        expect(tips.find((t) => t.kind === "ending")).toMatchObject({ reason: "timeout" });
        expect(tips.find((t) => t.kind === "weakLine")).toMatchObject({ games: 2, score: 0 });
        expect(tips.find((t) => t.kind === "oppWeakLine")).toMatchObject({ games: 6 });
    });

    it("was einer oft übersieht", () => {
        const scans = {
            g1: [{ player: "b", ply: 10, san: "Qd2", drop: 30, motif: "fork" as const }],
            g2: [{ player: "b", ply: 12, san: "Be2", drop: 25, motif: "fork" as const }],
        };
        const tips = rivalryTips([], "a", "b", [], scans);
        expect(tips).toContainEqual({
            kind: "overlooks",
            who: "opponent",
            motif: "fork",
            count: 2,
            games: 2,
        });
    });
});

describe("monthsToFetch", () => {
    it("holt neue und noch laufende Monate", () => {
        const a = "https://api.chess.com/pub/player/x/games/2026/10";
        const b = "https://api.chess.com/pub/player/x/games/2026/11";
        const fetched = {
            [a]: Date.UTC(2026, 10, 2),
            [b]: Date.UTC(2026, 10, 20),
        };
        expect(monthsToFetch([a, b], fetched)).toEqual([b]);
        expect(monthsToFetch([a, b], {})).toEqual([a, b]);
    });
});

describe("canSeeRivalry", () => {
    it("Admins immer, sonst nur mit dem Recht", async () => {
        const { canSeeRivalry } = await import("./rivalryStore");
        expect(canSeeRivalry({ role: "admin", perms: {} } as never)).toBe(true);
        expect(canSeeRivalry({ role: "user", perms: {} } as never)).toBe(false);
        expect(canSeeRivalry({ role: "user", perms: { rivalry: true } } as never)).toBe(true);
        expect(canSeeRivalry(null)).toBe(false);
    });
});

describe("Coach-Level für Admins", () => {
    it("erkennt Aaron und Ben am Chess.com-Namen vor dem Namen", async () => {
        const { matchRivalAccounts } = await import("./rivalryLevels");
        expect(
            matchRivalAccounts(DEFAULT_PAIR, [
                { uid: "u1", name: "Aaron Test", email: null },
                { uid: "u2", name: "A", email: "x@y.de", chesscom: "RagingForLife" },
                { uid: "u3", name: null, email: "ben.m@mail.de" },
            ]),
        ).toEqual({ a: "u2", b: "u3" });
        expect(
            matchRivalAccounts(DEFAULT_PAIR, [{ uid: "u1", name: "Jannick", email: "j@x.de" }]),
        ).toEqual({});
    });

    it("summiert die XP aller Rechner", async () => {
        const { coachXpOf } = await import("./rivalryLevels");
        expect(coachXpOf({ xpByDevice: { a: 120, b: 30, c: "x" } })).toBe(150);
        expect(coachXpOf(null)).toBeNull();
    });
});

describe("Spieler der Rivalität", () => {
    it("liest gespeicherte Spieler und fällt sonst auf Aaron gegen Ben zurück", () => {
        expect(parsePair(null)).toBe(DEFAULT_PAIR);
        expect(parsePair([{ name: "X", chesscom: "a b" }, { chesscom: "yyy" }])).toBe(DEFAULT_PAIR);
        expect(parsePair([{ chesscom: "Same" }, { chesscom: "same" }])).toBe(DEFAULT_PAIR);
        expect(parsePair([{ name: " Lea ", chesscom: "lea_99" }, { chesscom: "Tom-1" }])).toEqual([
            { id: "a", name: "Lea", chesscom: "lea_99" },
            { id: "b", name: "Tom-1", chesscom: "Tom-1" },
        ]);
    });

    it("erkennt Spieler am Namen", () => {
        expect(rivalIdByName(DEFAULT_PAIR, "Ben M.")).toBe("b");
        expect(rivalIdByName(DEFAULT_PAIR, "ragingforlife")).toBe("a");
        expect(rivalIdByName(DEFAULT_PAIR, "Jannick")).toBeNull();
        expect(rivalIdByName(DEFAULT_PAIR, undefined)).toBeNull();
    });
});

describe("Geführte Vorbereitung", () => {
    const tips: Tip[] = [
        { kind: "overlooks", who: "me", motif: "fork", count: 3, games: 2 },
        { kind: "gap", line: ["e4"], san: "c5", count: 4 },
        { kind: "gap", line: ["e4", "e5"], san: "Nf3", count: 3 },
        { kind: "gap", line: ["d4"], san: "d5", count: 2 },
        { kind: "record", wins: 1, draws: 0, losses: 1, streak: 1 },
        { kind: "overlooks", who: "opponent", motif: "pin", count: 2, games: 2 },
    ];

    it("ordnet die Schritte und zeigt nur zwei Lücken", () => {
        const steps = walkthroughSteps(tips);
        expect(steps.map((t) => t.kind)).toEqual([
            "record",
            "gap",
            "gap",
            "overlooks",
            "overlooks",
        ]);
        expect(steps[3]).toMatchObject({ who: "opponent" });
    });

    it("springt mit der richtigen Farbe zur Stellung", () => {
        // 1.e4 c5: der Gegner hatte Schwarz, ich Weiß
        expect(prepTarget(tips[1])).toEqual({ color: "white", line: ["e4", "c5"] });
        // 1.e4 e5 2.Nf3: der Gegner hatte Weiß
        expect(prepTarget(tips[2])).toEqual({ color: "black", line: ["e4", "e5", "Nf3"] });
        expect(
            prepTarget({ kind: "favorite", color: "white", line: ["d4"], count: 3, total: 5 }),
        ).toEqual({ color: "black", line: ["d4"] });
        expect(prepTarget(tips[4])).toBeNull();
    });
});
