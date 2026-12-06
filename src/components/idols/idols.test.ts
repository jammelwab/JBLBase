import { describe, expect, it } from "vitest";
import { allOpenings } from "@/components/coach/coachOpenings";
import { playLine } from "@/components/coach/coachLines";
import { PERMISSIONS, can } from "@/utils/cloud/permissions";
import {
    countOpenings,
    gambitSide,
    type IdolGame,
    idolGamePgn,
    parseIdolGames,
    summarize,
    topGambits,
} from "./idolGames";
import { HORIZON, IDOLS, openingOfTheWeek, weekIndex } from "./idolsData";
import { addMoments, EMPTY_SCAN, findMoments, isAnswer, scanQueue } from "./idolTactics";
import { pawnsFor, verdictOf } from "./idolVerdict";

function lichessLine(o: {
    id: string;
    white: string;
    black: string;
    winner?: "white" | "black";
    moves: string;
    opening: string;
}) {
    return JSON.stringify({
        id: o.id,
        speed: "blitz",
        createdAt: 1_790_000_000_000,
        winner: o.winner,
        moves: o.moves,
        variant: "standard",
        opening: { eco: "C42", name: o.opening },
        players: { white: { user: { name: o.white } }, black: { user: { name: o.black } } },
    });
}

function game(over: Partial<IdolGame>): IdolGame {
    return {
        id: "g",
        white: "EricRosen",
        black: "x",
        color: "white",
        result: "win",
        opening: "",
        eco: "",
        speed: "blitz",
        moves: [],
        played: 0,
        ...over,
    };
}

describe("Idole: Daten", () => {
    it("jede vorgeschlagene Eröffnung ist legal und steht so in der Eröffnungsliste", () => {
        const list = allOpenings();
        for (const o of [...IDOLS.flatMap((i) => i.openings), ...HORIZON]) {
            const moves = o.moves.split(" ");
            const legal = playLine(moves) !== null;
            const listed = list.some((n) => n.name === o.name && n.moves.join(" ") === o.moves);
            // Die Farbe passt zu dem, der den letzten Zug macht
            const color = moves.length % 2 === 1 ? "white" : "black";
            expect([o.name, legal, listed, color]).toEqual([o.name, true, true, o.color]);
        }
    });

    it("Mayhem in the Morra wird nicht vorgeschlagen, nur als vorhanden gezeigt", () => {
        const esserman = IDOLS.find((i) => i.id === "esserman")!;
        expect(esserman.owned.join(" ")).toMatch(/Mayhem in the Morra/);
        expect(esserman.openings.some((o) => /Smith-Morra/.test(o.name))).toBe(false);
    });

    it("geprüfte Konten: Rosen und Esserman auf Lichess, Schrantz ohne", () => {
        const by = Object.fromEntries(IDOLS.map((i) => [i.id, i.lichess]));
        expect(by).toEqual({ rosen: "EricRosen", esserman: "MassterofMayhem", schrantz: null });
    });

    it("Eröffnung der Woche wechselt montags", () => {
        // 2026-12-07 ist ein Montag
        const sun = new Date(2026, 11, 6);
        const mon = new Date(2026, 11, 7);
        const tue = new Date(2026, 11, 8);
        expect(weekIndex(mon)).toBe(weekIndex(sun) + 1);
        expect(weekIndex(tue)).toBe(weekIndex(mon));
        expect(openingOfTheWeek(mon)).not.toBe(openingOfTheWeek(sun));
    });

    it("das Recht idols gibt es, Admins sehen die Seite immer, andere nur mit Recht", () => {
        expect(PERMISSIONS).toContain("idols");
        expect(can({ role: "admin", perms: {} }, "idols")).toBe(true);
        expect(can({ role: "user", perms: {} }, "idols")).toBe(false);
        expect(can({ role: "user", perms: { rivalry: true } }, "idols")).toBe(false);
        expect(can({ role: "user", perms: { idols: true } }, "idols")).toBe(true);
        expect(can(null, "idols")).toBe(false);
    });
});

describe("Idole: Partien", () => {
    const ndjson = [
        lichessLine({
            id: "a1",
            white: "Opp",
            black: "EricRosen",
            winner: "black",
            moves: "e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6",
            opening: "Petrov's Defense: Stafford Gambit",
        }),
        lichessLine({
            id: "a2",
            white: "EricRosen",
            black: "Opp",
            moves: "d4 Nf6 Bf4 d5",
            opening: "Indian Defense: Accelerated London System",
        }),
        "kaputt{",
        lichessLine({
            id: "a3",
            white: "Someone",
            black: "Else",
            moves: "e4 e5",
            opening: "King's Pawn Game",
        }),
        lichessLine({
            id: "a4",
            white: "EricRosen",
            black: "Opp",
            winner: "black",
            moves: "e4 e5 f4 exf4",
            opening: "King's Gambit Accepted",
        }),
    ].join("\n");

    it("liest NDJSON, ohne fremde und kaputte Zeilen, Ergebnis aus Sicht des Idols", () => {
        const games = parseIdolGames(ndjson, "ericrosen");
        expect(games.map((g) => [g.id, g.color, g.result])).toEqual([
            ["a1", "black", "win"],
            ["a2", "white", "draw"],
            ["a4", "white", "loss"],
        ]);
        expect(games[0].moves.slice(0, 3)).toEqual(["e4", "e5", "Nf3"]);
    });

    it("zählt die eigenen Eröffnungen nur mit der richtigen Farbe", () => {
        const games = parseIdolGames(ndjson, "EricRosen");
        const rosen = IDOLS.find((i) => i.id === "rosen")!;
        const counts = countOpenings(games, rosen.openings);
        expect(counts["Petrov's Defense: Stafford Gambit"]).toBe(1);
        expect(counts["Indian Defense: Accelerated London System"]).toBe(1);
        expect(counts["Nimzo-Larsen Attack: Modern Variation"]).toBe(0);
        // Stafford gegen Rosen (Rosen mit Weiß) zählt nicht
        const against = [game({ color: "white", moves: "e4 e5 Nf3 Nf6 Nxe5 Nc6".split(" ") })];
        expect(countOpenings(against, rosen.openings)["Petrov's Defense: Stafford Gambit"]).toBe(0);
    });

    it("Top-Gambits nur mit der Gambit-Seite, nach Häufigkeit, Variante bis zum Komma", () => {
        const games = [
            game({
                id: "1",
                color: "black",
                opening: "Petrov's Defense: Stafford Gambit",
                result: "win",
            }),
            game({
                id: "2",
                color: "black",
                opening: "Petrov's Defense: Stafford Gambit, Main",
                result: "loss",
            }),
            game({ id: "3", color: "white", opening: "King's Gambit Accepted", result: "win" }),
            // Gegner spielt das Gambit: zählt nicht
            game({ id: "4", color: "white", opening: "Englund Gambit", result: "win" }),
            game({ id: "5", color: "black", opening: "King's Gambit Accepted", result: "win" }),
        ];
        expect(topGambits(games)).toEqual([
            { name: "Petrov's Defense: Stafford Gambit", color: "black", games: 2, score: 50 },
            { name: "King's Gambit Accepted", color: "white", games: 1, score: 100 },
        ]);
        expect(gambitSide("Queen's Gambit Declined: Albin Countergambit")).toBe("black");
        expect(gambitSide("Danish Gambit Accepted")).toBe("white");
    });

    it("behält Gambits und eigene Eröffnungen, die Partie wird zu PGN", () => {
        const rosen = IDOLS.find((i) => i.id === "rosen")!;
        const all = parseIdolGames(ndjson, "EricRosen");
        const s = summarize("EricRosen", all, rosen.openings, 5);
        expect(s.games.map((g) => g.id)).toEqual(["a1", "a2", "a4"]);
        expect(s.seen).toEqual({ white: 2, black: 1 });
        const pgn = idolGamePgn(all[0]);
        expect(pgn).toContain('[White "Opp"]');
        expect(pgn).toContain('[Result "0-1"]');
        expect(pgn).toContain("1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nc6");
        expect(idolGamePgn(all[1])).toContain('[Result "1/2-1/2"]');
    });
});

// Bewertung aus Sicht von Weiß in Centipawn
function cp(v: number, line: string[] = ["Nf3"], sacrifice = false) {
    return {
        best: [
            {
                score: { value: { type: "cp" as const, value: v } },
                sanMoves: line,
                uciMoves: [],
                nodes: 0,
                depth: 14,
                multipv: 1,
                nps: 0,
            },
        ],
        novelty: false,
        is_sacrifice: sacrifice,
    };
}

describe("Idole: kuriose Taktiken", () => {
    const moves = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nd4"];

    it("Opfer, das saß: Material weg, Bewertung bleibt", () => {
        const g = game({ id: "s", color: "white", moves });
        // Halbzug 4 (Bc4) gibt laut Analyse Material, Engine findet es gleich gut
        const a = [cp(20), cp(30), cp(30), cp(30), cp(40, ["Bc4"]), cp(45, ["Nxd4"], true), cp(45)];
        const m = findMoments(g, a as never);
        expect(m).toHaveLength(1);
        expect(m[0]).toMatchObject({ kind: "sac", ply: 4, played: "Bc4", solver: "white" });
        expect(isAnswer(m[0], "Bc4")).toBe(true);
        expect(isAnswer(m[0], "Bb5")).toBe(false);
    });

    it("wildes Opfer: Material weg und die Engine ist dagegen", () => {
        const g = game({ id: "w", color: "white", moves });
        const a = [
            cp(20),
            cp(30),
            cp(30),
            cp(30),
            cp(40, ["Bb5"]),
            cp(-300, ["Nxd4"], true),
            cp(-300),
        ];
        const m = findMoments(g, a as never);
        expect(m.map((x) => x.kind)).toEqual(["wild"]);
        expect(m[0].answers).toEqual(["Bc4"]);
    });

    it("übersehen: das Idol verschenkt einen klaren Vorteil", () => {
        const g = game({ id: "m", color: "black", moves });
        // Nach 3.Bc4 hätte Schwarz ...Nf6 mit Vorteil, spielt aber ...Nd4 und steht schlecht
        const a = [cp(20), cp(30), cp(30), cp(30), cp(30), cp(-150, ["Nf6", "Ng5"]), cp(250)];
        const m = findMoments(g, a as never);
        expect(m).toHaveLength(1);
        expect(m[0]).toMatchObject({ kind: "missed", ply: 5, played: "Nd4", solver: "black" });
        expect(m[0].answers).toEqual(["Nf6"]);
    });

    it("Falle: der Gegner greift daneben, die Aufgabe ist die Stellung danach", () => {
        const g = game({ id: "t", color: "black", moves });
        // Weiß (Gegner) spielt 3.Bc4 und verliert viel; Schwarz am Zug soll ...Nd4 finden
        const a = [cp(20), cp(30), cp(30), cp(30), cp(30), cp(-400, ["Nd4", "Nxd4"]), cp(-380)];
        const m = findMoments(g, a as never);
        expect(m).toHaveLength(1);
        expect(m[0]).toMatchObject({ kind: "trap", ply: 5, played: "Nd4", solver: "black" });
        expect(m[0].fen.split(" ")[1]).toBe("b");
    });

    it("Momente ohne Doppelte, Partien kommen nur einmal in die Warteschlange", () => {
        const g = game({ id: "q", moves });
        const one = { ...EMPTY_SCAN };
        const moment = {
            id: "q-4",
            gameId: "q",
            kind: "sac" as const,
            ply: 4,
            fen: "",
            solver: "white" as const,
            played: "Bc4",
            answers: ["Bc4"],
            line: [],
            swing: 0,
            motif: "other" as const,
        };
        const s1 = addMoments(one, "q", [moment], 1);
        const s2 = addMoments(s1, "q", [moment], 2);
        expect(s2.moments).toHaveLength(1);
        expect(scanQueue([g, game({ id: "r" })], s2).map((x) => x.id)).toEqual(["r"]);
    });
});

describe("Idole: Stockfish-Urteil", () => {
    it("Stufen und Sicht der Gambit-Seite", () => {
        expect(verdictOf(0.2)).toBe("sound");
        expect(verdictOf(-0.6)).toBe("risky");
        expect(verdictOf(-1.2)).toBe("dubious");
        expect(verdictOf(-3)).toBe("fun");
        const score = (type: "cp" | "mate", value: number) => ({ value: { type, value } }) as never;
        expect(pawnsFor(score("cp", -150), "white")).toBe(-1.5);
        expect(pawnsFor(score("cp", -150), "black")).toBe(1.5);
        expect(pawnsFor(score("mate", 3), "black")).toBe(-99);
    });
});
