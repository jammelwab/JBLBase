import { describe, expect, it } from "vitest";
import { playLine } from "./coachLines";
import { curatedPlayers, OPENING_PLAYERS } from "./coachOpeningPlayers";
import {
    allOpenings,
    knownVariations,
    openingColor,
    openingFamily,
    openingOfMoves,
    openingShortName,
    pgnMoves,
    popularOpenings,
    searchOpenings,
} from "./coachOpenings";

describe("Eröffnungsliste", () => {
    it("liest die Zugfolgen", () => {
        expect(pgnMoves("1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nc6")).toEqual([
            "e4",
            "e5",
            "Nf3",
            "Nf6",
            "Nxe5",
            "Nc6",
        ]);
    });

    it("kennt einige tausend Eröffnungen, alle spielbar", () => {
        const list = allOpenings();
        expect(list.length).toBeGreaterThan(3000);
        for (const o of list) expect(playLine(o.moves) ? "" : o.name).toBe("");
    });

    it("findet den Stafford", () => {
        const [first] = searchOpenings("stafford");
        expect(first.name).toBe("Petrov's Defense: Stafford Gambit");
        expect(first.moves).toEqual(["e4", "e5", "Nf3", "Nf6", "Nxe5", "Nc6"]);
        expect(openingColor(first)).toBe("black");
    });

    it("findet mit deutschen Namen und ohne Akzente", () => {
        expect(searchOpenings("sizilianisch najdorf")[0].name).toMatch(
            /^Sicilian Defense: Najdorf/,
        );
        expect(searchOpenings("grunfeld")[0].name).toMatch(/^Grünfeld Defense/);
        expect(searchOpenings("leonhard gambit")[0].name).toMatch(/Leonhardt Gambit/);
        expect(searchOpenings("londoner")[0].name).toMatch(/London System/);
    });

    it("zeigt jeden Namen nur einmal, mit der kürzesten Zugfolge", () => {
        const names = searchOpenings("french").map((o) => o.name);
        expect(new Set(names).size).toBe(names.length);
        expect(searchOpenings("french")[0]).toMatchObject({
            name: "French Defense",
            moves: ["e4", "e6"],
        });
    });

    it("leere Suche, leere Liste", () => {
        expect(searchOpenings("  ")).toEqual([]);
    });

    it("Farbe: wer den letzten Zug macht", () => {
        expect(openingColor({ eco: "", name: "", moves: ["d4", "d5", "Nf3", "Nf6", "Bf4"] })).toBe(
            "white",
        );
        expect(openingColor({ eco: "", name: "", moves: ["e4", "c5"] })).toBe("black");
    });

    it("Namen zerlegen", () => {
        expect(openingFamily("Petrov's Defense: Stafford Gambit")).toBe("Petrov's Defense");
        expect(openingShortName("Petrov's Defense: Stafford Gambit")).toBe("Stafford Gambit");
        expect(openingShortName("French Defense")).toBe("French Defense");
    });

    it("bekannte Varianten setzen die Eröffnung fort", () => {
        const stafford = searchOpenings("stafford")[0];
        const list = knownVariations(stafford);
        expect(list.length).toBeGreaterThan(0);
        for (const v of list) {
            expect(v.moves.slice(0, stafford.moves.length)).toEqual(stafford.moves);
            expect(v.moves.length).toBeGreaterThan(stafford.moves.length);
        }
    });

    it("erkennt die genaueste Eröffnung zu Zügen", () => {
        expect(
            openingOfMoves(["e4", "e5", "Nf3", "Nf6", "Nxe5", "Nc6", "Nxc6", "dxc6"])?.name,
        ).toBe("Petrov's Defense: Stafford Gambit");
        expect(openingOfMoves([])).toBeNull();
    });

    it("die beliebten Eröffnungen stehen so in der Liste", () => {
        const list = allOpenings();
        for (const o of popularOpenings()) {
            const found = list.some(
                (x) => x.name === o.name && x.moves.join(" ") === o.moves.join(" "),
            );
            expect(found ? o.name : `fehlt: ${o.name}`).toBe(o.name);
        }
    });
});

describe("Kuratierte Spieler", () => {
    const list = [
        {
            opening: "Sicilian Defense",
            color: "black" as const,
            players: [{ name: "A", games: 10, of: 100 }],
        },
        {
            opening: "Sicilian Defense: Najdorf Variation",
            color: "black" as const,
            players: [{ name: "B", games: 5, of: 100 }],
        },
    ];

    it("nimmt den genauesten Eintrag", () => {
        expect(
            curatedPlayers("Sicilian Defense: Najdorf Variation, English Attack", "black", list)
                ?.players[0].name,
        ).toBe("B");
        expect(
            curatedPlayers("Sicilian Defense: Dragon Variation", "black", list)?.players[0].name,
        ).toBe("A");
        expect(curatedPlayers("Sicilian Defense", "black", list)?.players[0].name).toBe("A");
    });

    it("passt nur zur gleichen Farbe und nicht auf ähnliche Namen", () => {
        expect(curatedPlayers("Sicilian Defense", "white", list)).toBeNull();
        expect(curatedPlayers("Sicilian Defenses", "black", list)).toBeNull();
    });

    it("echte Liste: Stafford mit EricRosen, Leonhardt-Gambit mit einem Spieler", () => {
        expect(curatedPlayers("Petrov's Defense: Stafford Gambit", "black")?.players[0].name).toBe(
            "EricRosen",
        );
        expect(
            curatedPlayers("Scandinavian Defense: Main Line, Leonhardt Gambit", "white")?.players,
        ).toHaveLength(1);
        expect(curatedPlayers("Sicilian Defense: Najdorf Variation", "black")?.opening).toBe(
            "Sicilian Defense",
        );
    });

    it("jeder Eintrag gehört zu einer Eröffnung der Liste, Spieler mit Lichess-Namen", () => {
        const names = new Set(allOpenings().map((o) => o.name));
        for (const entry of OPENING_PLAYERS) {
            expect(names.has(entry.opening) ? entry.opening : `fehlt: ${entry.opening}`).toBe(
                entry.opening,
            );
            expect(entry.players.length).toBeGreaterThan(0);
            expect(entry.players.length).toBeLessThanOrEqual(3);
            for (const p of entry.players) {
                expect(p.name).toMatch(/^[A-Za-z0-9_-]{2,30}$/);
                expect(p.games).toBeGreaterThan(0);
                expect(p.games).toBeLessThanOrEqual(p.of);
            }
        }
    });
});
