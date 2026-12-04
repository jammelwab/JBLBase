import { describe, expect, it } from "vitest";
import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { indexRepertoire, mergeLine } from "@/utils/repertoireTree";
import type { Repertoire } from "@/utils/repertoires";
import { addLineTargets } from "./RivalryAddLine";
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
import { monthsToFetch, refreshDue, RETRY_FAILED_MS, RIVALRY_REFRESH_MS } from "./rivalryStore";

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
        const weak = tips.find((t) => t.kind === "weakLine");
        expect(weak).toMatchObject({ games: 2, score: 0, color: "white" });
        const oppWeak = tips.find((t) => t.kind === "oppWeakLine");
        expect(oppWeak).toMatchObject({ games: 6, color: "white" });
        // „Zeig mir das“ gibt es auch hier (1.2.58): ich mit meiner Farbe, gegen
        // die schwache Linie des Gegners mit der anderen
        expect(prepTarget(weak!)).toEqual({ color: "white", line: ["e4", "c5", "Nf3", "d6"] });
        expect(prepTarget(oppWeak!)).toEqual({ color: "black", line: ["d4", "d5", "c4", "e6"] });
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

    it("versucht Monate, die nicht ankamen, erst nach einer Weile wieder", () => {
        const a = "https://api.chess.com/pub/player/x/games/2026/10";
        const now = Date.UTC(2026, 11, 1);
        expect(monthsToFetch([a], {}, { [a]: now - 1000 }, now)).toEqual([]);
        expect(monthsToFetch([a], {}, { [a]: now - RETRY_FAILED_MS }, now)).toEqual([a]);
    });
});

describe("refreshDue", () => {
    it("holt beim Öffnen nur, wenn die letzte Aktualisierung alt ist", () => {
        const now = Date.UTC(2026, 11, 1);
        expect(refreshDue(null, now)).toBe(true);
        expect(refreshDue(now - 1000, now)).toBe(false);
        expect(refreshDue(now - RIVALRY_REFRESH_MS, now)).toBe(true);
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

describe("Statistik und Freischalten", () => {
    it("schaltet nach Coach-Level frei, Admins sehen alles", async () => {
        const { isUnlocked, unlockedBetween } = await import("./rivalryStats");
        expect(isUnlocked("stats", 2)).toBe(false);
        expect(isUnlocked("stats", 3)).toBe(true);
        expect(isUnlocked("surprise", 1, true)).toBe(true);
        expect(unlockedBetween(3, 5)).toEqual(["review", "blindSpots"]);
    });

    it("Wertung je Monat, Punkte über die Zeit und Serien", async () => {
        const { ratingHistory, scoreTimeline, streaks, h2hSpeeds } = await import("./rivalryStats");
        const g1 = {
            ...game("a", "b", "1-0", "e4"),
            end: Date.UTC(2026, 0, 5) / 1000,
            whiteElo: 1200,
            blackElo: 1100,
        };
        const g2 = {
            ...game("b", "a", "0-1", "e4"),
            end: Date.UTC(2026, 0, 20) / 1000,
            whiteElo: 1110,
            blackElo: 1210,
        };
        const g3 = {
            ...game("a", "b", "0-1", "e4"),
            end: Date.UTC(2026, 1, 2) / 1000,
            whiteElo: 1220,
        };
        const games = [g3, g1, g2];
        expect(ratingHistory(games, "a", "b", "rapid")).toEqual([
            { month: "2026-01", a: 1210, b: 1110 },
            { month: "2026-02", a: 1220, b: null },
        ]);
        expect(scoreTimeline(games, "a", "b")).toEqual([
            { month: "2026-01", games: 2, me: 2, opp: 0 },
            { month: "2026-02", games: 3, me: 2, opp: 1 },
        ]);
        expect(streaks(games, "a", "b")).toEqual({ me: 2, opp: 1, current: -1 });
        expect(h2hSpeeds(games, "a", "b")).toEqual(["rapid"]);
    });

    it("erkennt die Partiephase", async () => {
        const { phaseOf } = await import("./rivalryStats");
        expect(phaseOf(["e4", "e5"], 2)).toBe("opening");
        const long =
            "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5 Qb3 Nce7 O-O O-O".split(
                " ",
            );
        expect(phaseOf(long, 22)).toBe("middlegame");
    });

    it("schwache Stellen: Fehler aus direkten Partien, verlorene zuerst", async () => {
        const { blindSpots } = await import("./rivalryStats");
        const won = game("a", "b", "1-0", "e4 e5");
        const lost = game("a", "b", "0-1", "e4 e5");
        const scans = {
            [won.id]: [{ player: "a", ply: 10, san: "Qd2", drop: 40, motif: "fork" as const }],
            [lost.id]: [
                { player: "a", ply: 12, san: "Be2", drop: 20, motif: "pin" as const },
                { player: "b", ply: 13, san: "Nf6", drop: 30, motif: "fork" as const },
            ],
        };
        const spots = blindSpots([won, lost], scans, "a", "b");
        expect(spots.games).toBe(2);
        expect(spots.moments.map((m) => m.san)).toEqual(["Be2", "Qd2"]);
        expect(spots.motifs[0]).toEqual({ motif: "pin", count: 1, lost: 1 });
    });

    it("Duell-Rückblick findet Wendepunkt und besseren Zug", async () => {
        const { duelReview, moveLabel } = await import("./rivalryStats");
        const cp = (v: number) => ({
            best: [
                {
                    score: { value: { type: "cp" as const, value: v } },
                    sanMoves: ["Nf3"],
                    uciMoves: [],
                    nodes: 0,
                    depth: 10,
                    multipv: 1,
                    nps: 0,
                },
            ],
            novelty: false,
            is_sacrifice: false,
        });
        // 1. e4 e5 2. Qh5?? (verliert viel) ...
        const sans = ["e4", "e5", "Qh5", "Nc6"];
        const analysis = [cp(20), cp(30), cp(25), cp(-600), cp(-600)];
        const r = duelReview(sans, analysis as never);
        expect(r.turning).toMatchObject({ ply: 2, color: "white", played: "Qh5", best: "Nf3" });
        expect(r.missed.white?.played).toBe("Qh5");
        expect(r.missed.black).toBeUndefined();
        expect(moveLabel(2, "Qh5")).toBe("2. Qh5");
        expect(moveLabel(3, "Nc6")).toBe("2... Nc6");
    });
});

describe("Gegner-Bot", () => {
    it("baut das Buch aus den Zügen des Rivalen, direkte Partien zählen mehr", async () => {
        const { rivalBook } = await import("./rivalryBot");
        const games = [game("a", "b", "1-0", "e4 c5"), game("x", "b", "1-0", "e4 e5")];
        const book = rivalBook(games, "b", "a");
        const afterE4 = book.filter((m) =>
            m.epd.startsWith("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b"),
        );
        expect(afterE4.map((m) => [m.uci, m.weight])).toEqual([
            ["c7c5", 3],
            ["e7e5", 1],
        ]);
        // Weiß-Züge stammen nicht vom Rivalen
        expect(book.some((m) => m.uci === "e2e4")).toBe(false);
    });

    it("nimmt die neueste Wertung und stellt Stockfish passend ein", async () => {
        const { botEngine, latestRating, makeRivalBot } = await import("./rivalryBot");
        const old = { ...game("a", "b", "1-0", "e4"), end: 100, blackElo: 1000 };
        const recent = { ...game("b", "a", "1-0", "d4"), end: 200, whiteElo: 1450 };
        const blitz = { ...game("b", "x", "1-0", "d4"), end: 300, whiteElo: 1300, speed: "blitz" };
        expect(latestRating([old, recent, blitz], "b", "rapid")).toBe(1450);
        expect(latestRating([old, recent, blitz], "b")).toBe(1300);
        expect(latestRating([old], "z")).toBeNull();
        expect(botEngine(1450).options).toContainEqual({ name: "UCI_Elo", value: "1450" });
        expect(botEngine(900)).toMatchObject({ strength: "easy", randomMoveChance: 0.2 });
        const bot = makeRivalBot([recent], { name: "Ben", chesscom: "B" }, "a", "black");
        expect(bot).toMatchObject({
            name: "Ben",
            elo: 1450,
            humanColor: "black",
            strength: "medium",
        });
    });
});

describe("Überraschung der Woche", () => {
    const games = [
        game("x", "b", "1-0", "e4 c5 Nf3 d6 d4"),
        game("y", "b", "1-0", "e4 c5 Nf3 d6 d4"),
        game("z", "b", "1-0", "e4 c5 Nf3 d6 Bb5+"),
        game("a", "b", "1-0", "e4 c5 Nf3 d6 d4"),
        game("b", "w", "1-0", "d4 d5"),
    ];

    it("kennt alle Züge einer Stellung, Rochade als O-O", async () => {
        const { legalMoves } = await import("./rivalrySurprise");
        expect(legalMoves(START)).toHaveLength(20);
        const castle = legalMoves(fenAfter(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]));
        expect(castle.find((m) => m.san === "O-O")?.uci).toBe("e1h1");
    });

    it("findet häufige Stellungen, in denen man selbst am Zug ist", async () => {
        const { surpriseSpots, weeklySpot } = await import("./rivalrySurprise");
        const spots = surpriseSpots(games, "b", "white", { minPly: 2 });
        // Gleich oft: die tiefere Stellung zuerst
        expect(spots[1]).toMatchObject({ line: ["e4", "c5"], count: 4, faced: { Nf3: 4 } });
        expect(spots[0]).toMatchObject({
            line: ["e4", "c5", "Nf3", "d6"],
            faced: { d4: 3, "Bb5+": 1 },
            shares: [1, 1],
        });
        // Ohne Angabe erst ab dem vierten Halbzug
        expect(surpriseSpots(games, "b", "white")[0].line).toEqual(["e4", "c5", "Nf3", "d6"]);
        expect(weeklySpot(spots, "2026-W49")).toBe(weeklySpot(spots, "2026-W49"));
        expect(weeklySpot([], "2026-W49")).toBeNull();
    });

    it("nimmt den seltensten guten Zug, nie den üblichen", async () => {
        const { chooseSurprise, surpriseSpots } = await import("./rivalrySurprise");
        const spot = surpriseSpots(games, "b", "white")[0];
        const s = chooseSurprise(
            spot,
            [
                { san: "d4", winChance: 56 },
                { san: "c3", winChance: 54 },
                { san: "Bb5+", winChance: 55 },
                { san: "h4", winChance: 40 },
            ],
            "2026-W49",
        );
        expect(s).toMatchObject({ san: "c3", seen: 0, usual: "d4", usualSeen: 3 });
        expect(chooseSurprise(spot, [{ san: "d4", winChance: 56 }], "w")).toBeNull();
    });

    it("bleibt in den Linien, die der Rivale wirklich spielt (1.2.58)", async () => {
        const { surpriseSpots } = await import("./rivalrySurprise");
        // Gegen 1. e4 spielt b fast immer c5, Nc6 nur selten
        const many = [
            ...Array.from({ length: 8 }, (_, i) => game(`x${i}`, "b", "1-0", "e4 c5 Nf3 d6 d4")),
            ...Array.from({ length: 3 }, (_, i) => game(`y${i}`, "b", "1-0", "e4 Nc6 d4 d5 e5")),
        ];
        const spots = surpriseSpots(many, "b", "white", { minPly: 2 });
        expect(spots.map((s) => s.line[1])).not.toContain("Nc6");
        expect(spots[0].shares[0]).toBeCloseTo(8 / 11);
        // Mit kleinerer Schwelle wäre die Nebenlinie dabei
        expect(
            surpriseSpots(many, "b", "white", { minPly: 2, minShare: 0.2 }).map((s) => s.line[1]),
        ).toContain("Nc6");
    });
});

describe("Wochen-Challenge", () => {
    it("gleiche Kennung auf beiden Geräten, Leiter wird schwerer", async () => {
        const { challengeId, ladderRating } = await import("./rivalryChallenge");
        expect(challengeId("2026-W49", "Ragingforlife", "mistersina")).toBe(
            challengeId("2026-W49", "mistersina", "ragingforlife"),
        );
        expect(ladderRating(1)).toBeGreaterThan(ladderRating(0));
    });

    it("prüft die Züge einer Aufgabe", async () => {
        const { checkPuzzleMove, startPuzzle, boardUci } = await import("./rivalryChallenge");
        // Gegner zieht h7h6, dann Matt mit der Dame
        const p = {
            fen: "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1",
            moves: "h7h6 d1d8",
            rating: 900,
        };
        const s = startPuzzle(p)!;
        expect(s).toMatchObject({ step: 1, lastMove: "h7h6" });
        expect(checkPuzzleMove(p, s, "d1d2").kind).toBe("wrong");
        expect(checkPuzzleMove(p, s, "d1d8").kind).toBe("solved");
        // Längere Aufgabe: nach dem richtigen Zug antwortet der Gegner
        const q = { ...p, moves: "h7h6 d1d7 g8h7 d7f7" };
        const r = checkPuzzleMove(q, startPuzzle(q)!, "d1d7");
        expect(r).toMatchObject({ kind: "continue", state: { step: 3, lastMove: "g8h7" } });
        expect(boardUci("e7", "e8", "e7e8n", true)).toBe("e7e8n");
        expect(boardUci("e7", "e8", undefined, true)).toBe("e7e8q");
    });

    it("Stand: wer weiter kam, liegt vorn", async () => {
        const { parseChallenge, standings } = await import("./rivalryChallenge");
        const c = parseChallenge("id", {
            puzzles: [{ fen: "f", moves: "a b", rating: 900 }],
            results: {
                u1: { name: "Aaron", reached: 3, done: true, at: 5 },
                u2: { name: "Ben", reached: 5, done: false, at: 9 },
                u3: { name: "kaputt" },
            },
        })!;
        expect(standings(c).map((r) => r.name)).toEqual(["Ben", "Aaron"]);
        expect(parseChallenge("id", { puzzles: [{ fen: 1 }] })).toBeNull();
    });
});

describe("Variante aus der Vorbereitung ins Repertoire", () => {
    it("trägt nur neue Züge ein, nichts doppelt", () => {
        const rep = lineTree(START, 0, ["e4", "c5", "Nf3", "d6"]);
        const line = ["e4", "c5", "Nf3", "Nc6", "d4"];
        const first = mergeLine(
            rep,
            lineTree(START, 0, line),
            line.map(() => 0),
        );
        expect(first).toMatchObject({ ok: true, added: 2 });
        const again = mergeLine(
            rep,
            lineTree(START, 0, line),
            line.map(() => 0),
        );
        expect(again).toMatchObject({ ok: true, added: 0 });
        const nf3 = rep.children[0].children[0].children[0];
        expect(nf3.children.map((c) => c.san)).toEqual(["d6", "Nc6"]);
    });

    it("bietet nur eigene Repertoire-Dateien an", () => {
        const r = (extra: Partial<Repertoire>) => ({ name: "x", ...extra }) as Repertoire;
        const own = r({ name: "Ich Weiß" });
        const shared = r({ name: "Geteilt", shared: {} as Repertoire["shared"] });
        const folder = r({ name: "Ordner", parts: [own] });
        expect(addLineTargets([own, shared, folder])).toEqual([own]);
    });
});
