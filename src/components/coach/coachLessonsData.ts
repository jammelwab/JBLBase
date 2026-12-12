import { makeSquare, parseUci } from "chessops";
import { Chess, normalizeMove } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { CoachStrengthId } from "./coachState";
import { EXAMPLE_LINES, TASK_LINES } from "./coachLessonLines";
import { coachXpAtom } from "./coachState";
import { logWeekAtom } from "./coachProgress";

// Lernpfad (1.2.8, ab 1.2.25 zehn Reihen): vier Pfade mit je drei Lektionen. Eine Lektion hat ein
// Beispiel mit Pfeilen und drei Aufgaben. Die Texte stehen in den
// Übersetzungen unter Coach.Lesson.<id>.

export type LessonPath =
    | "game"
    | "principles"
    | "tactics"
    | "advanced"
    // Ab 1.2.15: weitere Reihen nach den ersten zwölf Lektionen
    | "mates"
    | "combos"
    | "deep"
    | "endgame"
    // Ab 1.2.25: Stellungsspiel nach der Taktik
    | "position"
    | "structure"
    // Ab 1.2.33: Matt in zwei und Gabeln
    | "mate2"
    | "forks"
    // Ab 1.2.68: weitere Taktik-Motive (Lichess-Puzzle-Themen) für höhere Level
    | "disruption"
    | "lines"
    | "endgameTactics"
    | "matePatterns"
    // Ab 1.2.73: die übrigen Lichess-Puzzle-Themen und die Windmühle
    | "kingAttack"
    | "specialMoves"
    | "foresight"
    | "matePatterns2"
    | "matePatterns3"
    | "matePatterns4"
    | "endgameTechnique";
export const LESSON_PATHS: LessonPath[] = [
    "game",
    "principles",
    "tactics",
    "advanced",
    "mates",
    "combos",
    "deep",
    "endgame",
    "position",
    "structure",
    "mate2",
    "forks",
    "disruption",
    "lines",
    "endgameTactics",
    "matePatterns",
    "kingAttack",
    "specialMoves",
    "foresight",
    "matePatterns2",
    "matePatterns3",
    "matePatterns4",
    "endgameTechnique",
];

// Was eine richtige Lösung ausmacht. Bei "mate" zählt jedes Matt, sonst die
// angegebenen Züge; die Tests prüfen, dass sie das Motiv wirklich zeigen.
export type LessonCheck =
    | "mate"
    | "capture"
    | "bestCapture"
    | "castle"
    | "fork"
    | "pin"
    | "skewer"
    | "discovered"
    // Ab 1.2.15
    | "doubleCheck"
    | "underpromotion"
    | "check"
    | "decoy"
    | "overload"
    | "removeDefender"
    | "opposition"
    | "breakthrough"
    | "square"
    // Ab 1.2.25: Stellungsspiel
    | "outpost"
    | "openFile"
    | "seventhRank"
    | "blockade"
    | "passedPawn"
    | "umbrella"
    // Ab 1.2.33
    | "mateIn2"
    | "queenFork"
    | "rookFork"
    | "pawnFork"
    // Ab 1.2.68
    | "deflection"
    | "intermezzo"
    | "interference"
    | "clearance"
    | "xRay"
    | "alekhinesGun"
    | "promotion"
    | "zugzwang"
    | "trappedPiece"
    // Ab 1.2.73
    | "f7Attack"
    | "exposedKing"
    | "sacrifice"
    | "windmill"
    | "enPassant"
    | "advancedPawn"
    | "defensiveMove"
    | "mateIn3"
    | "endgameWin";

export type LessonTask = { fen: string; solutions: string[] };

export type Lesson = {
    id: string;
    path: LessonPath;
    check: LessonCheck;
    example: { fen: string; arrows: [string, string][] };
    tasks: LessonTask[];
};

export const LESSON_XP = 150;

export const LESSONS: Lesson[] = [
    // ---------- 1. Das Spiel ----------
    {
        id: "mate",
        path: "game",
        check: "mate",
        example: {
            fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1",
            arrows: [
                ["f3", "f7"],
                ["c4", "f7"],
            ],
        },
        tasks: [
            {
                fen: "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2",
                solutions: ["Qh4#"],
            },
            { fen: "7k/8/6K1/8/8/8/8/R7 w - - 0 1", solutions: ["Ra8#"] },
            { fen: "4k3/1R6/8/8/8/8/8/R5K1 w - - 0 1", solutions: ["Ra8#"] },
        ],
    },
    {
        id: "queenMate",
        path: "game",
        check: "mate",
        example: { fen: "7k/8/5K2/8/8/8/8/6Q1 w - - 0 1", arrows: [["g1", "g7"]] },
        tasks: [
            { fen: "k7/7Q/1K6/8/8/8/8/8 w - - 0 1", solutions: ["Qb7#"] },
            { fen: "4k3/8/4K3/8/8/8/8/Q7 w - - 0 1", solutions: ["Qa8#"] },
            { fen: "8/8/8/8/8/2K5/Q7/2k5 w - - 0 1", solutions: ["Qc2#"] },
        ],
    },
    {
        id: "rookMate",
        path: "game",
        check: "mate",
        example: { fen: "k7/8/K7/8/8/8/8/7R w - - 0 1", arrows: [["h1", "h8"]] },
        tasks: [
            { fen: "7R/8/8/8/8/1K6/8/k7 w - - 0 1", solutions: ["Rh1#"] },
            { fen: "8/8/8/8/8/5K2/R7/5k2 w - - 0 1", solutions: ["Ra1#"] },
            { fen: "2k5/8/2K5/8/8/8/8/7R w - - 0 1", solutions: ["Rh8#"] },
        ],
    },
    // ---------- 2. Motive und Prinzipien ----------
    {
        id: "hanging",
        path: "principles",
        check: "capture",
        example: { fen: "4k3/8/8/8/5b2/3N4/8/4K3 w - - 0 1", arrows: [["d3", "f4"]] },
        tasks: [
            { fen: "4k3/8/8/3n4/8/8/3R4/4K3 w - - 0 1", solutions: ["Rxd5"] },
            { fen: "4k3/8/2b5/8/8/8/8/2Q1K3 w - - 0 1", solutions: ["Qxc6+"] },
            { fen: "4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1", solutions: ["exd5"] },
        ],
    },
    {
        id: "values",
        path: "principles",
        check: "bestCapture",
        example: { fen: "4k3/8/8/8/1p3b2/3N4/8/4K3 w - - 0 1", arrows: [["d3", "f4"]] },
        tasks: [
            { fen: "4k3/8/8/8/2r1n3/3P4/8/4K3 w - - 0 1", solutions: ["dxc4"] },
            { fen: "4k3/7p/2q5/8/4B3/8/8/4K3 w - - 0 1", solutions: ["Bxc6+"] },
            { fen: "4k3/8/8/5r2/2n5/4N3/8/4K3 w - - 0 1", solutions: ["Nxf5"] },
        ],
    },
    {
        id: "castle",
        path: "principles",
        check: "castle",
        // Stellungen aus echten Eröffnungen; die Rochade ist laut Stockfish
        // (Tiefe 22) klar der beste Zug (1.2.27)
        example: {
            fen: "r1b1kbnr/ppqp1ppp/2n1p3/8/2B1P3/2N2N2/PP3PPP/R1BQK2R w KQkq - 2 7",
            arrows: [
                ["e1", "g1"],
                ["h1", "f1"],
            ],
        },
        tasks: [
            {
                fen: "rnbqk2r/ppp1ppbp/5np1/4N3/2BP4/2N5/PPP3PP/R1BQK2R b KQkq - 3 7",
                solutions: ["O-O"],
            },
            {
                fen: "r1bqk2r/pnppbppp/2p5/4P3/3N4/8/PPP1QPPP/RNB2RK1 b kq - 2 9",
                solutions: ["O-O"],
            },
            {
                fen: "rnbqk2r/ppp1bppp/4p3/3pP3/3P2Q1/2N5/PPP2PPP/R3KBNR b KQkq - 2 7",
                solutions: ["O-O"],
            },
        ],
    },
    // ---------- 3. Taktik ----------
    {
        id: "fork",
        path: "tactics",
        check: "fork",
        example: {
            fen: "r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1",
            arrows: [
                ["b5", "c7"],
                ["c7", "e8"],
                ["c7", "a8"],
            ],
        },
        tasks: [
            { fen: "6k1/8/8/3q4/6N1/8/8/4K3 w - - 0 1", solutions: ["Nf6+"] },
            { fen: "4k3/1q6/8/8/4N3/8/8/4K3 w - - 0 1", solutions: ["Nd6+"] },
            { fen: "2r3k1/8/8/3N4/8/8/5P2/6K1 w - - 0 1", solutions: ["Ne7+"] },
        ],
    },
    {
        id: "pin",
        path: "tactics",
        check: "pin",
        example: {
            fen: "4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1",
            arrows: [
                ["f1", "b5"],
                ["b5", "e8"],
            ],
        },
        tasks: [
            { fen: "4k3/8/2n5/8/3P4/8/8/4KB2 w - - 0 1", solutions: ["Bb5"] },
            { fen: "4kb2/8/8/3p4/8/2N5/8/4K3 b - - 0 1", solutions: ["Bb4"] },
            { fen: "3k4/8/8/3n4/8/8/4K3/7R w - - 0 1", solutions: ["Rd1"] },
        ],
    },
    {
        id: "backRank",
        path: "tactics",
        check: "mate",
        example: { fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", arrows: [["a1", "a8"]] },
        tasks: [
            { fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", solutions: ["Ra8#"] },
            { fen: "3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", solutions: ["Rxd8#"] },
            { fen: "6k1/5ppp/8/8/8/8/1Q3PPP/6K1 w - - 0 1", solutions: ["Qb8#"] },
        ],
    },
    // ---------- 4. Fortgeschritten ----------
    {
        id: "skewer",
        path: "advanced",
        check: "skewer",
        example: {
            fen: "4r3/8/8/4k3/8/8/8/R5K1 w - - 0 1",
            arrows: [
                ["a1", "e1"],
                ["e1", "e8"],
            ],
        },
        tasks: [
            { fen: "4r3/8/8/4k3/8/8/8/R5K1 w - - 0 1", solutions: ["Re1+"] },
            { fen: "8/8/1q6/8/3k3B/8/8/K7 w - - 0 1", solutions: ["Bf2+"] },
            { fen: "8/1q6/8/8/4k3/8/8/K5Q1 w - - 0 1", solutions: ["Qg2+", "Qh1+"] },
        ],
    },
    {
        id: "discovered",
        path: "advanced",
        check: "discovered",
        example: {
            fen: "4k3/8/8/2q5/4N3/8/8/4R1K1 w - - 0 1",
            arrows: [
                ["e4", "c5"],
                ["e1", "e8"],
            ],
        },
        tasks: [
            { fen: "4k3/8/8/2q5/4N3/8/8/4R1K1 w - - 0 1", solutions: ["Nxc5+"] },
            // Bb6+ ist auch ein Abzugsschach und gewinnt den Turm einen Zug später;
            // Rg4# ist ein reines Abzugsmatt (Stockfish-Prüfung 1.2.44)
            { fen: "3k4/r7/8/8/3B4/8/8/3R2K1 w - - 0 1", solutions: ["Bxa7+", "Bb6+"] },
            { fen: "7k/7p/8/8/3R4/8/1B6/6K1 w - - 0 1", solutions: ["Rd8#", "Rg4#"] },
        ],
    },
    {
        id: "smothered",
        path: "advanced",
        check: "mate",
        example: { fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", arrows: [["g5", "f7"]] },
        tasks: [
            { fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", solutions: ["Nf7#"] },
            { fen: "6rk/6pp/7N/8/8/8/8/6K1 w - - 0 1", solutions: ["Nf7#"] },
            { fen: "kr6/pp6/8/1N6/8/8/8/6K1 w - - 0 1", solutions: ["Nc7#"] },
        ],
    },
    // ---------- 5. Mattbilder (ab 1.2.15) ----------
    {
        id: "arabianMate",
        path: "mates",
        check: "mate",
        example: {
            fen: "7k/R7/5N2/8/8/8/8/6K1 w - - 0 1",
            arrows: [
                ["a7", "h7"],
                ["f6", "h7"],
            ],
        },
        tasks: [
            { fen: "7k/1R6/5N2/8/8/8/8/6K1 w - - 0 1", solutions: ["Rh7#"] },
            { fen: "k7/8/2N5/8/8/8/8/1R4K1 w - - 0 1", solutions: ["Rb8#"] },
            { fen: "6rk/1R6/5N2/8/8/8/8/K7 w - - 0 1", solutions: ["Rh7#"] },
        ],
    },
    {
        id: "anastasiaMate",
        path: "mates",
        check: "mate",
        example: {
            fen: "7k/4N1p1/8/8/8/4R3/8/6K1 w - - 0 1",
            arrows: [
                ["e3", "h3"],
                ["e7", "g8"],
                ["e7", "g6"],
            ],
        },
        tasks: [
            { fen: "7k/4N1p1/8/8/8/4R3/8/6K1 w - - 0 1", solutions: ["Rh3#"] },
            { fen: "7k/4N1p1/8/8/8/8/1Q6/6K1 w - - 0 1", solutions: ["Qh2#"] },
            { fen: "k7/1p1N4/8/8/8/8/8/1R4K1 w - - 0 1", solutions: ["Ra1#"] },
        ],
    },
    {
        id: "bodenMate",
        path: "mates",
        check: "mate",
        example: {
            fen: "2kr4/3p4/8/8/5B2/8/8/5BK1 w - - 0 1",
            arrows: [
                ["f1", "a6"],
                ["f4", "b8"],
            ],
        },
        tasks: [
            { fen: "2kr4/3p4/8/8/5B2/8/8/5BK1 w - - 0 1", solutions: ["Ba6#"] },
            { fen: "2kr3r/3pq3/8/8/8/3B4/7B/6K1 w - - 0 1", solutions: ["Ba6#"] },
            { fen: "4rk2/4p3/8/8/2B5/8/8/1KB5 w - - 0 1", solutions: ["Bh6#"] },
        ],
    },
    // ---------- 6. Kombinationen ----------
    {
        id: "decoy",
        path: "combos",
        check: "decoy",
        example: {
            fen: "5r1k/6pp/7N/8/2Q5/8/8/6K1 w - - 0 1",
            arrows: [
                ["c4", "g8"],
                ["f8", "g8"],
                ["h6", "f7"],
            ],
        },
        tasks: [
            { fen: "5r1k/6pp/7N/8/2Q5/8/8/6K1 w - - 0 1", solutions: ["Qg8+"] },
            { fen: "6k1/6pp/8/2N1q3/8/8/6PP/5RK1 w - - 0 1", solutions: ["Rf8+"] },
            { fen: "k1r5/pp6/N7/8/8/8/7Q/6K1 w - - 0 1", solutions: ["Qb8+"] },
        ],
    },
    {
        id: "overload",
        path: "combos",
        check: "overload",
        example: {
            fen: "4r1k1/3q1ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1",
            arrows: [
                ["e2", "e8"],
                ["d7", "e8"],
                ["e1", "e8"],
            ],
        },
        tasks: [
            { fen: "4r1k1/3q1ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1", solutions: ["Qxe8+"] },
            { fen: "3r2k1/5ppp/1q6/8/8/8/3Q1PPP/3R2K1 w - - 0 1", solutions: ["Qxd8+"] },
            { fen: "1r4k1/3n1ppp/8/8/8/8/1Q3PPP/1R4K1 w - - 0 1", solutions: ["Qxb8+"] },
        ],
    },
    {
        id: "removeDefender",
        path: "combos",
        check: "removeDefender",
        example: {
            fen: "5rk1/5ppp/5n2/6B1/8/3B3Q/5PPP/6K1 w - - 0 1",
            arrows: [
                ["g5", "f6"],
                ["h3", "h7"],
                ["d3", "h7"],
            ],
        },
        tasks: [
            { fen: "5rk1/5ppp/5n2/6B1/8/3B3Q/5PPP/6K1 w - - 0 1", solutions: ["Bxf6"] },
            { fen: "5rk1/5ppp/5n2/8/8/2BB3Q/5PPP/6K1 w - - 0 1", solutions: ["Bxf6"] },
            { fen: "5rk1/5ppp/5n2/3N4/8/3B3Q/5PPP/6K1 w - - 0 1", solutions: ["Nxf6+"] },
        ],
    },
    // ---------- 7. Tiefe Taktik ----------
    {
        id: "doubleCheck",
        path: "deep",
        check: "doubleCheck",
        example: {
            fen: "4k3/8/5q2/8/4N3/8/8/4R1K1 w - - 0 1",
            arrows: [
                ["e4", "f6"],
                ["f6", "e8"],
                ["e1", "e8"],
            ],
        },
        tasks: [
            { fen: "4k3/8/5q2/8/4N3/8/8/4R1K1 w - - 0 1", solutions: ["Nxf6+"] },
            { fen: "4k3/8/8/7q/8/8/4B3/4R1K1 w - - 0 1", solutions: ["Bxh5+"] },
            { fen: "7k/7p/8/8/3R4/8/1B6/6K1 w - - 0 1", solutions: ["Rd8#"] },
        ],
    },
    {
        id: "underpromotion",
        path: "deep",
        check: "underpromotion",
        example: {
            fen: "8/1q1P1k2/8/8/8/8/P7/6K1 w - - 0 1",
            arrows: [
                ["d7", "d8"],
                ["d8", "f7"],
                ["d8", "b7"],
            ],
        },
        tasks: [
            { fen: "8/1q1P1k2/8/8/8/8/P7/6K1 w - - 0 1", solutions: ["d8=N+"] },
            { fen: "8/4P1k1/3q4/8/8/8/P7/6K1 w - - 0 1", solutions: ["e8=N+"] },
            { fen: "8/2P1q3/1k6/8/8/8/7P/6K1 w - - 0 1", solutions: ["c8=N+"] },
        ],
    },
    {
        id: "desperado",
        path: "deep",
        check: "check",
        example: {
            fen: "8/7k/8/8/8/7p/5q1P/6RK w - - 0 1",
            arrows: [
                ["g1", "g7"],
                ["h7", "g7"],
            ],
        },
        tasks: [
            { fen: "8/7k/8/8/8/7p/5q1P/6RK w - - 0 1", solutions: ["Rg7+"] },
            { fen: "k7/8/8/8/8/7p/5q1P/1R5K w - - 0 1", solutions: ["Rb8+", "Ra1+"] },
            { fen: "7k/8/8/8/8/p7/P1q5/KR6 w - - 0 1", solutions: ["Rh1+", "Rb8+"] },
        ],
    },
    // ---------- 8. Endspiel-Muster ----------
    {
        id: "opposition",
        path: "endgame",
        check: "opposition",
        example: {
            fen: "8/8/8/4k3/8/3K4/4P3/8 w - - 0 1",
            arrows: [
                ["d3", "e3"],
                ["e3", "e5"],
            ],
        },
        tasks: [
            { fen: "8/8/8/4k3/8/3K4/4P3/8 w - - 0 1", solutions: ["Ke3"] },
            { fen: "8/8/8/3k4/8/8/3PK3/8 w - - 0 1", solutions: ["Kd3"] },
            { fen: "8/8/8/5k2/8/4K3/5P2/8 w - - 0 1", solutions: ["Kf3"] },
        ],
    },
    {
        id: "breakthrough",
        path: "endgame",
        check: "breakthrough",
        example: {
            fen: "8/ppp5/8/PPP5/8/8/8/k6K w - - 0 1",
            arrows: [
                ["b5", "b6"],
                ["a5", "b6"],
                ["c5", "b6"],
            ],
        },
        tasks: [
            { fen: "8/ppp5/8/PPP5/8/8/8/k6K w - - 0 1", solutions: ["b6"] },
            { fen: "8/5ppp/8/5PPP/8/8/8/K6k w - - 0 1", solutions: ["g6"] },
            { fen: "8/1ppp4/8/1PPP4/8/8/8/k6K w - - 0 1", solutions: ["c6"] },
        ],
    },
    {
        id: "square",
        path: "endgame",
        check: "square",
        example: {
            fen: "7k/8/8/p7/8/8/7P/5K2 w - - 0 1",
            arrows: [
                ["a5", "a1"],
                ["f1", "e2"],
            ],
        },
        tasks: [
            { fen: "7k/8/8/p7/8/8/7P/5K2 w - - 0 1", solutions: ["Ke2", "Ke1"] },
            { fen: "k7/8/8/7p/8/8/P7/2K5 w - - 0 1", solutions: ["Kd2", "Kd1"] },
            { fen: "7k/8/p7/8/8/8/7P/6K1 w - - 0 1", solutions: ["Kf2", "Kf1"] },
        ],
    },
    // ---------- 9. Stellungsspiel (1.2.25) ----------
    // Alle Aufgaben mit Stockfish (Tiefe 22) geprüft: die Lösung ist der beste
    // Zug oder höchstens 0,1 dahinter.
    {
        id: "outpost",
        path: "position",
        check: "outpost",
        example: {
            fen: "2b3k1/pp3ppp/3p4/3Np3/4P3/8/PP3PPP/6K1 w - - 0 1",
            arrows: [
                ["e4", "d5"],
                ["d5", "f6"],
            ],
        },
        tasks: [
            { fen: "2b3k1/pp3ppp/4p3/4P3/2N5/8/PP3PPP/6K1 w - - 0 1", solutions: ["Nd6"] },
            {
                fen: "r5k1/1p3ppp/p1n5/2p1p3/4P3/2NP4/PP3PPP/R5K1 w - - 0 1",
                solutions: ["Nd5"],
            },
            { fen: "2b3k1/pp3pp1/4p2p/4P3/2N5/7P/PP3PP1/6K1 w - - 0 1", solutions: ["Nd6"] },
        ],
    },
    {
        id: "openFile",
        path: "position",
        check: "openFile",
        example: {
            fen: "6k1/pp3pp1/4p2p/8/8/4P2P/PP3PP1/2R3K1 w - - 0 1",
            arrows: [["c1", "c8"]],
        },
        tasks: [
            { fen: "r5k1/pp3ppp/2p1p3/8/8/2P1P3/PP3PPP/R5K1 w - - 0 1", solutions: ["Rd1"] },
            {
                fen: "r5k1/1p3pp1/p1p1p2p/8/8/P1P1P2P/1P3PP1/5RK1 w - - 0 1",
                solutions: ["Rd1"],
            },
            {
                fen: "2r3k1/pp3pp1/4p2p/8/8/4P2P/PP3PP1/R5K1 w - - 0 1",
                solutions: ["Rd1", "Rc1"],
            },
        ],
    },
    {
        id: "seventhRank",
        path: "position",
        check: "seventhRank",
        example: {
            fen: "1r4k1/p4pp1/7p/8/8/P6P/5PP1/2R3K1 w - - 0 1",
            arrows: [
                ["c1", "c7"],
                ["c7", "a7"],
                ["c7", "f7"],
            ],
        },
        tasks: [
            { fen: "3r2k1/p4ppp/1p6/8/8/6P1/P4P1P/2R3K1 w - - 0 1", solutions: ["Rc7"] },
            { fen: "4r1k1/pp3pp1/7p/8/8/7P/P4PP1/2R3K1 w - - 0 1", solutions: ["Rc7"] },
            { fen: "2r3k1/1p3ppp/p7/8/8/P6P/1P3PP1/3R2K1 w - - 0 1", solutions: ["Rd7"] },
        ],
    },
    // ---------- 10. Bauern und Könige (1.2.25) ----------
    {
        id: "blockade",
        path: "structure",
        check: "blockade",
        example: {
            fen: "6k1/5ppp/8/3p4/8/1N6/5PPP/6K1 w - - 0 1",
            arrows: [["b3", "d4"]],
        },
        tasks: [
            { fen: "6k1/5ppp/8/2b5/3p4/8/1N3PPP/6K1 w - - 0 1", solutions: ["Nd3"] },
            { fen: "6k1/5ppp/8/8/3p4/8/1N3PPP/6K1 w - - 0 1", solutions: ["Nd3"] },
            { fen: "6k1/5pp1/7p/8/2b1p3/8/5PPP/3N2K1 w - - 0 1", solutions: ["Ne3"] },
        ],
    },
    {
        id: "passedPawn",
        path: "structure",
        check: "passedPawn",
        example: {
            fen: "8/8/3P4/2K3p1/8/8/8/4k3 w - - 0 1",
            arrows: [["d6", "d8"]],
        },
        tasks: [
            { fen: "8/5K2/8/3p2P1/4k3/8/8/8 w - - 0 1", solutions: ["g6"] },
            { fen: "8/8/8/2P5/k7/6p1/4K3/8 w - - 0 1", solutions: ["c6"] },
            { fen: "8/6K1/5P2/8/p7/8/k7/8 w - - 0 1", solutions: ["f7"] },
        ],
    },
    {
        id: "umbrella",
        path: "structure",
        check: "umbrella",
        example: {
            fen: "3Q4/2P5/1p6/K7/8/8/8/qk6 w - - 0 1",
            arrows: [
                ["a5", "b5"],
                ["b6", "b5"],
            ],
        },
        tasks: [
            { fen: "8/2P5/8/3q2Kp/4k3/8/8/5Q2 w - - 0 1", solutions: ["Kh4"] },
            { fen: "8/2P3k1/3p4/4p3/3K4/7Q/8/6q1 w - - 0 1", solutions: ["Ke4"] },
            { fen: "8/1P3Q2/8/4k3/8/q3Kp2/8/8 w - - 0 1", solutions: ["Kf2"] },
        ],
    },
    // ---------- 11. Matt in zwei (1.2.33) ----------
    // Stellungen mit Stockfish gesucht: der erste Zug ist der einzige, der in
    // zwei Zügen matt setzt.
    {
        id: "quietMove",
        path: "mate2",
        check: "mateIn2",
        example: {
            fen: "2k5/1p1p1Q2/2p5/8/8/4B3/2P1PR1P/6K1 w - - 0 1",
            arrows: [["e3", "b6"]],
        },
        tasks: [
            { fen: "3k3r/2p5/1Q6/2N5/8/2P2P2/3K2P1/8 w - - 0 1", solutions: ["Qe6"] },
            { fen: "2B2k2/2Q1p3/4Bp2/8/8/2P4P/6P1/1K6 w - - 0 1", solutions: ["Qg3"] },
            { fen: "3k4/4p3/Q2p4/8/8/P7/P2B1K1P/8 w - - 0 1", solutions: ["Qc6"] },
        ],
    },
    {
        id: "queenSac",
        path: "mate2",
        check: "mateIn2",
        example: {
            fen: "1k6/ppp3qQ/6R1/8/8/1P1P4/P1K5/8 w - - 0 1",
            arrows: [["h7", "g8"]],
        },
        tasks: [
            // Aus echten Partien (Kursdateien), 1.2.55: die Dame stellt sich
            // hin, der Gegner muss sie nehmen, dann folgt Matt. Die alten
            // Aufgaben waren Matt in zwei ohne echtes Opfer.
            // Wang Chen - Xiong 2014: Dxh5+ Kxh5 Th7#
            { fen: "8/R7/5b1k/2p2P1p/1p1q3P/1P3QPK/P1Pr4/8 w - - 0 1", solutions: ["Qxh5+"] },
            // Basman - Balshan 1980: Dh8+ Kxh8 Txf8#
            { fen: "5rk1/pppq3p/3n2pP/2P3P1/3Qr3/P2P4/8/5RK1 w - - 0 1", solutions: ["Qh8+"] },
            // Marjanovic - Berg 2018: Dg7+ Txg7 T1xg7#
            { fen: "6R1/r6k/7p/2p2p1P/N1qp1n2/P2b1P2/1P4Q1/K5R1 w - - 0 1", solutions: ["Qg7+"] },
        ],
    },
    {
        id: "mateInTwo",
        path: "mate2",
        check: "mateIn2",
        example: {
            fen: "2k3b1/2pp4/7Q/8/8/5P2/3P3P/R5K1 w - - 0 1",
            arrows: [["a1", "a8"]],
        },
        tasks: [
            { fen: "5k2/4ppn1/5Qp1/8/3R4/8/P1P2P2/N6K w - - 0 1", solutions: ["Rd8+"] },
            { fen: "2kb4/1p1p4/8/8/1R6/2P4P/2RK1P1Q/8 w - - 0 1", solutions: ["Rc4+"] },
            { fen: "B5k1/5ppp/8/1b1Q4/7N/1P1P4/2P5/4K3 w - - 0 1", solutions: ["Qd8+"] },
        ],
    },
    // ---------- 12. Gabeln (1.2.33) ----------
    // Stockfish: die Gabel gewinnt klar, der zweitbeste Zug liegt weit dahinter.
    {
        id: "queenFork",
        path: "forks",
        check: "queenFork",
        example: {
            fen: "6k1/2pp4/n6p/4r3/8/6P1/2QPPK2/2b5 w - - 0 1",
            arrows: [
                ["c2", "g6"],
                ["g6", "g8"],
                ["g6", "e8"],
            ],
        },
        tasks: [
            { fen: "br6/4k1p1/3p1p2/8/8/1P6/1PQP2n1/6K1 w - - 0 1", solutions: ["Qc7+"] },
            { fen: "8/2k2pp1/7p/3b4/8/P4PP1/5K2/1Qnr4 w - - 0 1", solutions: ["Qc2+"] },
            { fen: "4k3/3pp3/2p5/5Q2/8/6n1/P1PP3r/1b1K4 w - - 0 1", solutions: ["Qg6+"] },
        ],
    },
    {
        id: "rookFork",
        path: "forks",
        check: "rookFork",
        example: {
            fen: "2k5/p3p3/5pn1/8/3R4/P4P1P/2n5/7K w - - 0 1",
            arrows: [
                ["d4", "c4"],
                ["c4", "c8"],
                ["c4", "c2"],
            ],
        },
        tasks: [
            { fen: "8/3k4/p1p4p/8/1R6/3b1P2/5P1P/4K2n w - - 0 1", solutions: ["Rd4+"] },
            { fen: "1k6/7p/3p2p1/8/8/4P3/2RP3P/1b2K2b w - - 0 1", solutions: ["Rb2+"] },
            { fen: "8/4pp2/3k3p/8/8/1PP4n/2PK1R2/7b w - - 0 1", solutions: ["Rh2"] },
        ],
    },
    {
        id: "pawnFork",
        path: "forks",
        check: "pawnFork",
        example: {
            fen: "8/1pp4p/3r1k2/8/3PP3/2PB4/5P1P/4K3 w - - 0 1",
            arrows: [
                ["e4", "e5"],
                ["e5", "d6"],
                ["e5", "f6"],
            ],
        },
        tasks: [
            { fen: "8/2p5/3qpk1p/5P2/R3PP2/7P/KP6/8 w - - 0 1", solutions: ["e5+"] },
            { fen: "8/p1p4p/2B2r1k/8/6PP/2P5/P6P/3K4 w - - 0 1", solutions: ["g5+"] },
            { fen: "8/3p4/1p4p1/2n1k3/8/1P1P3P/2NPP3/3K4 w - - 0 1", solutions: ["d4+"] },
        ],
    },
    // ---------- 13. bis 16. Reihe (1.2.68) ----------
    // Aufgaben aus der Puzzle-Auswahl (Lichess-Puzzle-Datenbank, CC0), die
    // Nummer steht jeweils dabei. Mit Stockfish 17.1 geprüft (Tiefe 22, zwei
    // Varianten): die Lösung ist der beste Zug und gewinnt mindestens drei
    // Bauern, der zweitbeste Zug gewinnt nicht (höchstens +1,2 und drei Bauern
    // dahinter); führt die Lösung zum Matt, führt kein anderer Zug dazu.
    // ---------- 13. Störmanöver ----------
    {
        id: "deflection",
        path: "disruption",
        check: "deflection",
        // Beispiel: Puzzle JB007830
        example: {
            fen: "6k1/p4pp1/1pr2n1p/3q1Q2/3P1B2/2P3PP/2P5/4R1K1 w - - 7 28",
            arrows: [
                ["e1", "e8"],
                ["f5", "d5"],
            ],
        },
        tasks: [
            // JB018854: Re1+ Rxe1 Qxd7
            {
                fen: "4r1k1/pp1Q1p2/2p5/b4qp1/N7/7P/PP3PP1/3R2K1 b - - 6 30",
                solutions: ["Re1+"],
            },
            // JB007852: Bxf3+ Nxf3 Rxc6
            {
                fen: "8/5pk1/p1R2r2/1p5b/3N4/1P2PP2/P3K3/8 b - - 2 39",
                solutions: ["Bxf3+"],
            },
            // JB012196: Re3+ Kf6 Rxd6+
            {
                fen: "8/p5p1/3r3p/4kp2/r1p4P/2R3P1/P2R1PK1/8 w - - 3 30",
                solutions: ["Re3+"],
            },
        ],
    },
    {
        id: "intermezzo",
        path: "disruption",
        check: "intermezzo",
        // Beispiel: Puzzle JB010157
        example: {
            fen: "r1b1r1k1/p1p1Rppp/2p5/6n1/8/2B2Q2/PPP2PPP/R5K1 b - - 0 15",
            arrows: [
                ["g5", "f3"],
                ["e8", "e7"],
            ],
        },
        tasks: [
            // JB014588: Qxb6+ Kxb6 Nxd4
            {
                fen: "7r/kp4pr/pq2Q3/4P1P1/3np2N/1N4P1/PP4K1/2R5 w - - 0 25",
                solutions: ["Qxb6+"],
            },
            // JB013825: Nxe7+ Qxe7 Qxe3
            {
                fen: "r2q1rk1/pp1bnppp/2Npp3/8/4PP2/2N1b3/PPPQB1PP/R3K2R w KQ - 0 11",
                solutions: ["Nxe7+"],
            },
            // JB008105: Nxf3+ Nxf3 Nxe7
            {
                fen: "2kr2nr/ppp1Rppp/8/8/2Bn4/5Q1P/PP1N1PP1/R5K1 b - - 0 13",
                solutions: ["Nxf3+"],
            },
        ],
    },
    {
        id: "interference",
        path: "disruption",
        check: "interference",
        // Beispiel: Puzzle JB014113
        example: {
            fen: "r4rk1/pp1n1p1p/4p1p1/3p4/q7/2PB4/PP2QPPP/1R3RK1 w - - 1 17",
            arrows: [
                ["d3", "b5"],
                ["b5", "d7"],
            ],
        },
        tasks: [
            // JB016299: Bd3 Qxb3 Bxe4
            {
                fen: "2r2r1k/6pp/6p1/p1p5/P1B1n3/1P2P1PQ/2q2P2/3R1RK1 w - - 2 31",
                solutions: ["Bd3"],
            },
            // JB016934: b4 cxb4 Rxe7
            {
                fen: "8/3rRppk/pqp4p/1p6/3P4/Q1P3P1/P4P1P/6K1 b - - 2 26",
                solutions: ["b4"],
            },
            // JB010854: Rf5 Rg4+ Kxf6
            {
                fen: "8/5p2/3K1Pk1/6r1/5R2/8/8/8 b - - 1 63",
                solutions: ["Rf5"],
            },
        ],
    },
    // ---------- 14. Linien und Batterien ----------
    {
        id: "clearance",
        path: "lines",
        check: "clearance",
        // Beispiel: Puzzle JB008845
        example: {
            fen: "r1b2r1k/1p5P/p7/5pN1/4n3/2P5/PPK2P2/6RR w - - 1 25",
            arrows: [
                ["g5", "f7"],
                ["g1", "g8"],
            ],
        },
        tasks: [
            // JB005996: Nf6+ gxf6 Qh7#
            {
                fen: "r2q1rk1/pb1p1pp1/1p2p2p/n3P1N1/3PNP2/3Q4/PP3KPP/R6R w - - 0 16",
                solutions: ["Nf6+"],
            },
            // JB005724: Be3+ Bxe3 Rf1#
            {
                fen: "5rk1/p3R1pp/1p5B/5r2/2pP1bQ1/2P5/PP4PP/6K1 b - - 0 23",
                solutions: ["Be3+"],
            },
            // JB020426: Bxc2+ Qxc2 Rf1+
            {
                fen: "5r1k/8/6pp/3pqb2/R7/1Q4B1/P1P4P/1K6 b - - 7 34",
                solutions: ["Bxc2+"],
            },
        ],
    },
    {
        id: "xRay",
        path: "lines",
        check: "xRay",
        // Beispiel: Puzzle JB003268
        example: {
            fen: "R2q2k1/5ppp/8/3r4/8/8/P4PPP/3R2K1 w - - 2 26",
            arrows: [
                ["a8", "d8"],
                ["d1", "d8"],
            ],
        },
        tasks: [
            // JB013511: Qxf6 Rxf6 Rxf6
            {
                fen: "5rk1/5R2/p2q1Qp1/1p1b1p2/8/3P2PP/5P2/4R1K1 b - - 0 32",
                solutions: ["Qxf6"],
            },
            // JB019872: Qxe1+ Rxe1 Rxe1+
            {
                fen: "3rr1k1/1b3ppp/p4n2/q1pPR3/2B2B2/1P3QP1/P4P1P/4R1K1 b - - 7 20",
                solutions: ["Qxe1+"],
            },
            // JB015118: Qxd3 Rxd3 Rxd3
            {
                fen: "3r2k1/1p3p1p/6p1/8/3R1P2/P2Q1N2/1Pq1r1PP/5R1K b - - 0 28",
                solutions: ["Qxd3"],
            },
        ],
    },
    {
        id: "alekhinesGun",
        path: "lines",
        check: "alekhinesGun",
        // Eigene Stellungen, kein Lichess-Thema. Stockfish 17.1 (Tiefe 24): die
        // Kanone ist der beste Zug oder höchstens 0,1 dahinter, und kein anderer
        // Zug baut sie auf (Test).
        // Beispiel: Aljechin - Nimzowitsch, San Remo 1930, vor 26. Dc1
        example: {
            fen: "1r3k2/p1rqn1p1/Ppn1p2p/1B1pPp2/1P1P1P2/2R1QN2/2R3PP/6K1 w - - 12 26",
            arrows: [
                ["e3", "c1"],
                ["c3", "c6"],
            ],
        },
        tasks: [
            // Die Dame muss weg; Dd1 ist der einzige gute Zug (+1,5, sonst -4,5)
            {
                fen: "3rq1k1/pp3pp1/3b1r1p/8/7N/3R1Q2/PP1R1PPP/6K1 w - - 0 1",
                solutions: ["Qd1"],
            },
            // Druck auf den Läufer d6 (+2,6, nächstbester Zug +1,9)
            {
                fen: "3r2k1/pp3pp1/2rb3p/2q5/8/N2RP3/PP1RQPPP/6K1 w - - 0 1",
                solutions: ["Qd1"],
            },
            // Kampf um die offene c-Linie (+1,3, gleichauf mit Tc7)
            {
                fen: "1rr2qk1/pp3ppp/4p3/8/4P3/2R1P2P/PPR2PP1/1Q4K1 w - - 0 1",
                solutions: ["Qc1"],
            },
        ],
    },
    // ---------- 15. Endspiel-Taktik ----------
    {
        id: "promotion",
        path: "endgameTactics",
        check: "promotion",
        // Beispiel: Puzzle JB008477
        example: {
            fen: "1r4k1/1P3pp1/3p3p/p7/Pn1N4/7P/5rP1/2R4K w - - 3 36",
            arrows: [
                ["c1", "c8"],
                ["b7", "c8"],
            ],
        },
        tasks: [
            // JB005878: Rf8+ Kh7 b8=Q
            {
                fen: "7k/1P4p1/7p/4q3/8/2P1p2P/1P3RK1/8 w - - 0 34",
                solutions: ["Rf8+"],
            },
            // JB006538: Ne3 h6 c1=Q
            { fen: "8/8/8/6KP/5B2/8/2pk4/3n4 b - - 1 55", solutions: ["Ne3"] },
            // JB019816: Nh6+ Kg6 hxg8=Q+
            {
                fen: "6q1/2p2k1P/1p1p4/1b1Pp3/4P1N1/3P4/1r4PK/8 w - - 0 44",
                solutions: ["Nh6+"],
            },
        ],
    },
    {
        id: "zugzwang",
        path: "endgameTactics",
        check: "zugzwang",
        // Beispiel: Puzzle JB006808
        example: {
            fen: "8/Kpk5/1P6/8/8/8/8/8 b - - 0 73",
            arrows: [
                ["c7", "c6"],
                ["c6", "b6"],
            ],
        },
        tasks: [
            // JB007862: Kf6 Ke8 Kg7
            { fen: "5k2/5p2/7p/4KP1P/8/8/8/8 w - - 1 68", solutions: ["Kf6"] },
            // JB020682: Kd4 Kf6 Kd5
            { fen: "8/8/4p1K1/2k1P3/8/8/8/8 b - - 4 50", solutions: ["Kd4"] },
            // JB015693: h5 Kg7 Ke6
            { fen: "8/5k2/5p1p/5K2/6PP/8/8/8 w - - 1 59", solutions: ["h5"] },
        ],
    },
    {
        id: "trappedPiece",
        path: "endgameTactics",
        check: "trappedPiece",
        // Beispiel: Puzzle JB014303
        example: {
            fen: "r1b1k2r/pp1nppbp/2pp1np1/6B1/2PP4/P1NBPN2/1q3PPP/R2QK2R w KQkq - 0 9",
            arrows: [
                ["c3", "a4"],
                ["d1", "a1"],
            ],
        },
        tasks: [
            // JB017913: Nc7 Qxc8 Qxc8
            {
                fen: "Q1bqkb1r/3ppppp/2n1n3/pp1PP3/8/1B6/PPP2PPP/R1B1K1NR b KQk - 0 10",
                solutions: ["Nc7"],
            },
            // JB015919: Rh8 Qxg6 fxg6
            {
                fen: "1kq1r3/pp3ppQ/2n3r1/3R4/8/2P1PN1P/P4PP1/1R4K1 b - - 2 22",
                solutions: ["Rh8"],
            },
            // JB016097: Be1 Qxe1+ Qxe1
            {
                fen: "8/4nppk/1p2p2p/pP1pP3/P2PbPPq/2Q5/3BB2P/6K1 w - - 9 32",
                solutions: ["Be1"],
            },
        ],
    },
    // ---------- 16. Mattbilder II ----------
    // Matt in eins aus der Puzzle-Auswahl; jedes Matt zählt, und in jeder
    // Stellung gibt es genau ein Matt (Test)
    {
        id: "hookMate",
        path: "matePatterns",
        check: "mate",
        // Beispiel: Puzzle JB009423
        example: {
            fen: "3r1r2/6k1/1p3Nn1/pNp3P1/P2p4/3P4/qPPQ1P2/2K4R w - - 6 35",
            arrows: [["h1", "h7"]],
        },
        tasks: [
            // JB009630: Rg8#
            {
                fen: "2R5/6kp/7N/4r1P1/4n3/2p3P1/1b3P2/3K4 w - - 2 40",
                solutions: ["Rg8#"],
            },
            // JB006709: Re7#
            {
                fen: "5r2/R7/1pbpk1r1/3Np3/2P3Pp/5p1P/5K2/2R5 w - - 1 54",
                solutions: ["Re7#"],
            },
            // JB004276: Rd2#
            {
                fen: "6k1/1R4pp/4p3/2bpB3/4n3/3K4/2P2rPP/R7 b - - 4 32",
                solutions: ["Rd2#"],
            },
        ],
    },
    {
        id: "dovetailMate",
        path: "matePatterns",
        check: "mate",
        // Beispiel: Puzzle JB004913
        example: {
            fen: "8/5p2/4pk2/3p4/7K/4Q3/8/5q2 w - - 2 56",
            arrows: [["e3", "g5"]],
        },
        tasks: [
            // JB005690: Qe7#
            {
                fen: "5k2/8/2QK4/3P4/2P5/4q3/8/8 b - - 11 63",
                solutions: ["Qe7#"],
            },
            // JB006581: Qf4#
            {
                fen: "Q7/7p/8/4k3/8/6KP/6B1/5q2 b - - 0 55",
                solutions: ["Qf4#"],
            },
            // JB013404: Qg4#
            {
                fen: "2q5/2P2p1k/6p1/7p/8/2R1QK2/5P2/8 b - - 0 41",
                solutions: ["Qg4#"],
            },
        ],
    },
    {
        id: "operaMate",
        path: "matePatterns",
        check: "mate",
        // Beispiel: Puzzle JB000080
        example: {
            fen: "r1b1k2r/pp3ppp/8/6B1/2PR4/1n6/1P3PPP/4KB1R w Kkq - 0 16",
            arrows: [["d4", "d8"]],
        },
        tasks: [
            // JB000365: Rd8#
            {
                fen: "rn2k2r/pbp2pbp/1p2p1p1/4P1B1/2B1n3/5N2/PPP2PPP/RN1R2K1 w kq - 1 11",
                solutions: ["Rd8#"],
            },
            // JB000003: Rd1#
            {
                fen: "3rkbnr/pp3ppp/8/4N3/2p3b1/4B3/PPP2PPP/RN2K2R b KQk - 1 11",
                solutions: ["Rd1#"],
            },
            // JB000089: Rxd8#
            {
                fen: "2kn4/ppp1Bpp1/5n1p/4p1N1/8/7P/r4PP1/3R2K1 w - - 0 19",
                solutions: ["Rxd8#"],
            },
        ],
    },
    // ---------- 17. bis 23. Reihe (1.2.73) ----------
    // Die übrigen Lichess-Puzzle-Themen. Aufgaben wie bei 1.2.68 aus der
    // Puzzle-Auswahl, mit Stockfish 17.1 geprüft (Tiefe 22, zwei Varianten).
    // Beim Verteidigungszug hält nur die Lösung die Stellung (höchstens +3,
    // der zweitbeste Zug mindestens drei Bauern schlechter). Bei den
    // Mattbildern ist die Aufgabe die Stellung vor dem Mattzug des Puzzles,
    // es gibt genau ein Matt. Die Windmühle ist kein Lichess-Thema: Puzzles,
    // in denen Stockfish mindestens zwei Abzugsschachs derselben Figur spielt.
    // ---------- 17. Königsangriff ----------
    {
        id: "f7Attack",
        path: "kingAttack",
        check: "f7Attack",
        // Beispiel: Puzzle JB020422
        example: {
            fen: "r3k2r/1pp2pp1/p1nb4/7p/3qP1b1/2N1BQP1/PPP4P/R4R1K w kq - 2 15",
            arrows: [["f3", "f7"]],
        },
        tasks: [
            // JB015778: Bxf7+ Ke7 Nd5#
            {
                fen: "r2qkb1r/1p3p1p/p2p3p/2p1Np2/P1B1P3/2NP4/1PP3PP/R2b1RK1 w kq - 0 12",
                solutions: ["Bxf7+"],
            },
            // JB015050: Bxf2+ Kxf2 Qxd1
            {
                fen: "r1bqk2r/ppp1Pppp/2n5/2b5/8/P4N2/1PP1PPPP/RNBQKB1R b KQkq - 0 6",
                solutions: ["Bxf2+"],
            },
            // JB016446: Bxf2+ Kf1 Bxg3
            {
                fen: "rnb1k2r/ppp2ppp/1b6/3pP2q/6n1/5NN1/PPPBBPPP/R2QK2R b KQkq - 1 11",
                solutions: ["Bxf2+"],
            },
        ],
    },
    {
        id: "exposedKing",
        path: "kingAttack",
        check: "exposedKing",
        // Beispiel: Puzzle JB011979
        example: {
            fen: "r3r3/5Q2/p1k1p3/4P3/2p2P2/2P1P3/Pq4P1/1B1b2K1 w - - 0 32",
            arrows: [["b1", "e4"]],
        },
        tasks: [
            // JB013420: Qh7+ Kf8 g7+ Ke7 g8=Q+
            {
                fen: "4q1k1/1p6/p3p1P1/3r4/P3rb1Q/1P1p2P1/3R1P1K/8 w - - 2 43",
                solutions: ["Qh7+"],
            },
            // JB017774: Rf1+ Ke8 Rf8+ Kxd7 e8=Q+
            {
                fen: "8/2rRPk1p/1p6/pPr5/4p3/8/1Pn3PP/2R3K1 w - - 1 35",
                solutions: ["Rf1+"],
            },
            // JB012160: Ra1+ Kb8 Ra8+ Kc7 Ba5+
            {
                fen: "3r4/k5pp/4bp2/1pb1p3/8/2B3PP/1P2PPB1/5RK1 w - - 0 23",
                solutions: ["Ra1+"],
            },
        ],
    },
    {
        id: "sacrifice",
        path: "kingAttack",
        check: "sacrifice",
        // Beispiel: Puzzle JB014145
        example: {
            fen: "3q2rk/1pp2p1p/1p1p1PpQ/3np3/8/1P1P1R2/1PP1N1PP/6K1 w - - 0 20",
            arrows: [["h6", "h7"]],
        },
        tasks: [
            // JB016873: Qxh7+ Kxh7 Rh3+ Bh4 Rxh4#
            {
                fen: "5r1k/pp2bBpp/qnp5/7Q/4P3/5R2/P2r2PP/2R3K1 w - - 0 24",
                solutions: ["Qxh7+"],
            },
            // JB026977: Qxf7+ Rxf7 Re8+ Rf8 Bh7+ Kh8 Rxf8#
            {
                fen: "r1b2rk1/ppp2pp1/1q3b1p/3p2NQ/8/3B4/P1P3PP/4R2K w - - 0 18",
                solutions: ["Qxf7+"],
            },
            // JB019231: Ne2+ Rxe2 Rd1+ Re1 Rxe1#
            {
                fen: "3r2r1/ppp2k2/5P1p/2N5/3n4/4RbP1/PPP2P1P/R1B3K1 b - - 2 21",
                solutions: ["Ne2+"],
            },
        ],
    },
    // ---------- 18. Windmühle und besondere Züge ----------
    {
        id: "windmill",
        path: "specialMoves",
        check: "windmill",
        // Beispiel: Torre gegen Lasker, Moskau 1925, vor 26. Txg7+
        example: {
            fen: "r3rnk1/pb3pp1/3ppB1p/7q/1P1P4/4N1R1/P4PPP/4R1K1 w - - 0 26",
            arrows: [
                ["g3", "g7"],
                ["f6", "h8"],
            ],
        },
        tasks: [
            // JB027227: Qxg2+ Kxg2 Re2+ Kg1 Rg2+
            {
                fen: "2kr4/1bp5/5p1p/2Q2Np1/4r1q1/1P5P/PBN3P1/5RK1 b - - 0 28",
                solutions: ["Qxg2+"],
            },
            // JB029709: Rxg6+ Kh7 Rxe6+ Kg8 Rg6+
            {
                fen: "rb3rk1/1R3p2/p3p1pp/2Pp4/3n4/q4P2/P3BP2/1Q2K1R1 w - - 0 22",
                solutions: ["Rxg6+"],
            },
            // JB022368: Nxe4+ Kf1 Nd2+
            {
                fen: "5B2/3R2pk/4p2p/2p5/3bP1P1/5P1P/r4nK1/1R6 b - - 8 39",
                solutions: ["Nxe4+"],
            },
        ],
    },
    {
        id: "enPassant",
        path: "specialMoves",
        check: "enPassant",
        // Beispiel: Puzzle JB020324
        example: {
            fen: "rn1q1rk1/pbp1bpp1/1p2p2p/3pP3/3PB3/2N2N2/PPP2PPP/R2QK2R w KQ d6 0 11",
            arrows: [["e5", "d6"]],
        },
        tasks: [
            // JB020751: fxg6#
            {
                fen: "4R1R1/3r1k2/5p1p/5Pp1/1p6/6PK/pr6/8 w - g6 0 51",
                solutions: ["fxg6#"],
            },
            // JB019516: gxh3 Kg1 Rxa2
            {
                fen: "8/R7/3k1p2/p4p2/r4PpP/6P1/P4K2/8 b - h3 0 47",
                solutions: ["gxh3"],
            },
            // JB022329: dxc6 Qxe6 Bd5
            {
                fen: "4rrk1/p2q2bp/1p1pR3/2pP1p2/2Q2P2/3Pp1P1/PP4BP/4R1K1 w - c6 0 21",
                solutions: ["dxc6"],
            },
        ],
    },
    {
        id: "underpromotion2",
        path: "specialMoves",
        check: "underpromotion",
        // Beispiel: Puzzle JB014144
        example: {
            fen: "1K6/2P1q3/1k4p1/7p/2R4P/8/8/8 w - - 3 55",
            arrows: [["c7", "c8"]],
        },
        tasks: [
            // JB017766: g1=N#
            {
                fen: "3Q4/8/4Q3/8/4Pk1b/4nn1K/2P3p1/8 b - - 3 64",
                solutions: ["g1=N#"],
            },
            // JB025760: e8=N+ Rxe8 Qxe8
            {
                fen: "rn5r/pp2P3/5kp1/6Np/1q4b1/8/P1P1QPP1/R4K1R w - - 1 17",
                solutions: ["e8=N+"],
            },
            // JB029586: bxa8=N Rxa8 bxc3
            {
                fen: "r3rbk1/pPqb1pp1/2np3p/8/B1p2P1N/2n1B2P/1PP3P1/R2QR1K1 w - - 0 20",
                solutions: ["bxa8=N"],
            },
        ],
    },
    // ---------- 19. Weitsicht ----------
    {
        id: "advancedPawn",
        path: "foresight",
        check: "advancedPawn",
        // Beispiel: Puzzle JB016665
        example: {
            fen: "8/5pp1/7p/4P1P1/1p3k1P/1K6/8/8 w - - 0 54",
            arrows: [["g5", "g6"]],
        },
        tasks: [
            // JB015446: e7 Re2 Be6
            {
                fen: "8/2p5/1p2PK1k/p7/P7/6pB/3r4/8 w - - 1 41",
                solutions: ["e7"],
            },
            // JB012836: g2 Nf3 Rh3 Ne3 Rxf3
            {
                fen: "5k2/8/p7/2P1N3/1P2P3/P2K2p1/2N4r/8 b - - 0 44",
                solutions: ["g2"],
            },
            // JB012310: d7 Bxd7 Nxd7+
            {
                fen: "8/7p/3Pbkp1/p1N2p2/5PpP/P5K1/8/8 w - - 1 52",
                solutions: ["d7"],
            },
        ],
    },
    {
        id: "defensiveMove",
        path: "foresight",
        check: "defensiveMove",
        // Beispiel: Puzzle JB021695
        example: {
            fen: "6k1/1pb5/2pq1r2/p2p1pQ1/P2p4/3P1R1P/1PP3P1/4R1K1 b - - 1 28",
            arrows: [["f6", "g6"]],
        },
        tasks: [
            // JB019666: f5 Qh5+ g6
            {
                fen: "r1b1kb1r/ppppqppp/3n4/3P4/3pN3/3B1Q2/PP3PPP/R1B1K1NR b KQkq - 3 9",
                solutions: ["f5"],
            },
            // JB019342: Bxf4 Qh8+ Bg8 Bh7 Kf7
            {
                fen: "r2q1k2/1p2pb2/p2p1r1b/5B2/3P1BPQ/7P/PP3P2/2R2RK1 b - - 4 23",
                solutions: ["Bxf4"],
            },
            // JB026370: Bxb7 Qe3+ Rf2 fxg4 Qc2
            {
                fen: "5r1k/pr6/1p2p1Qp/2p2p2/2P1BRP1/P6q/1P5P/6K1 w - - 0 33",
                solutions: ["Bxb7"],
            },
        ],
    },
    {
        id: "mateIn3",
        path: "foresight",
        check: "mateIn3",
        // Beispiel: Puzzle JB013397
        example: {
            fen: "1r1q2k1/3n1ppp/4p3/2bpP3/r2N3Q/2pBP1P1/p4P1P/R5K1 w - - 2 31",
            arrows: [["h4", "h7"]],
        },
        tasks: [
            // JB014203: Rxd1 Rxf2 Rd8+ Rf8 Rxf8#
            {
                fen: "7k/3R4/1p4KP/8/8/p5P1/1r3P2/3q4 w - - 0 44",
                solutions: ["Rxd1"],
            },
            // JB012486: Na4+ Kb1 Nd2+ Ka1 Rc1#
            {
                fen: "3N1k2/2R4p/4p1p1/2n3P1/2B1nP2/2r5/PK5P/8 b - - 4 37",
                solutions: ["Na4+"],
            },
            // JB015105: Rh1+ Kxh1 Qh5+ Kg1 Qh2#
            {
                fen: "2k3B1/pp5p/3p1p1p/2q4r/3Q1Pn1/2P5/PP4P1/R4RK1 b - - 2 24",
                solutions: ["Rh1+"],
            },
        ],
    },
    // ---------- 20. Mattbilder III ----------
    {
        id: "doubleBishopMate",
        path: "matePatterns2",
        check: "mate",
        // Beispiel: Puzzle JB005674
        example: {
            fen: "r1b1r2k/pp3B1p/3b4/4ppBq/8/2P5/PP3PPP/R3R1K1 w - - 0 22",
            arrows: [["g5", "f6"]],
        },
        tasks: [
            // JB006242: Bxe5#
            {
                fen: "7k/r4B1p/8/4bp2/8/1P5P/1B6/6K1 w - - 2 37",
                solutions: ["Bxe5#"],
            },
            // JB006174: Bxe4#
            {
                fen: "7k/1R5p/6p1/2bb4/1p2B3/6P1/7P/7K b - - 2 34",
                solutions: ["Bxe4#"],
            },
            // JB016409: Bf6#
            {
                fen: "r6k/1bpqnB1p/p5p1/1p1p2B1/3np3/P1N2P2/1P4PP/R4RK1 w - - 0 19",
                solutions: ["Bf6#"],
            },
        ],
    },
    {
        id: "killBoxMate",
        path: "matePatterns2",
        check: "mate",
        // Beispiel: Puzzle JB017079
        example: {
            fen: "6k1/pr6/6pQ/2pp2p1/4r3/1PP3qP/P5P1/5RK1 w - - 0 29",
            arrows: [["f1", "f8"]],
        },
        tasks: [
            // JB015404: Rf1#
            {
                fen: "8/8/8/2Q5/k2B4/2Pq3P/5KP1/7r b - - 6 44",
                solutions: ["Rf1#"],
            },
            // JB019193: Rb5#
            {
                fen: "8/ppp4p/2r2n2/2k5/8/3Q4/q5PP/1R5K w - - 2 36",
                solutions: ["Rb5#"],
            },
            // JB023808: Rb3#
            {
                fen: "6k1/1p4p1/6p1/2P3Q1/7P/r5N1/RK2R3/3q4 b - - 3 40",
                solutions: ["Rb3#"],
            },
        ],
    },
    {
        id: "vukovicMate",
        path: "matePatterns2",
        check: "mate",
        // Beispiel: Puzzle JB020560
        example: {
            fen: "4k3/7R/q3NK2/3p1p2/2nP2p1/4p1P1/8/8 w - - 0 63",
            arrows: [["h7", "e7"]],
        },
        tasks: [
            // JB013993: Rg2#
            {
                fen: "b5k1/p4pp1/1p6/4BpP1/8/6nP/P1r5/R2R2K1 b - - 0 31",
                solutions: ["Rg2#"],
            },
            // JB020271: Rg7#
            {
                fen: "2b3k1/1p1p1R2/2n1p1NP/6r1/p5P1/Pn6/RP6/6K1 w - - 0 38",
                solutions: ["Rg7#"],
            },
            // JB022065: Rf7#
            {
                fen: "5k2/3R4/2r2NP1/4pn2/3p4/5K2/8/8 w - - 1 41",
                solutions: ["Rf7#"],
            },
        ],
    },
    // ---------- 21. Mattbilder IV ----------
    {
        id: "cornerMate",
        path: "matePatterns3",
        check: "mate",
        // Beispiel: Puzzle JB005570
        example: {
            fen: "6nk/8/6Qp/p3N3/8/3p1P2/2q3PP/5K2 w - - 1 47",
            arrows: [["e5", "f7"]],
        },
        tasks: [
            // JB006684: Nxf7#
            {
                fen: "r5rk/pp2pp1p/2p2b2/q2pNP2/P2PnP2/1P2PN1P/1K3Q2/3R2R1 w - - 6 24",
                solutions: ["Nxf7#"],
            },
            // JB011930: Nxf7#
            {
                fen: "2r4k/5r2/6Q1/4N2p/3P4/2q4P/6P1/7K w - - 1 34",
                solutions: ["Nxf7#"],
            },
            // JB009870: Ng3#
            {
                fen: "3r2k1/pp5p/6pb/3R4/4n1P1/1BPQ1N1P/PP3q2/7K b - - 1 28",
                solutions: ["Ng3#"],
            },
        ],
    },
    {
        id: "morphysMate",
        path: "matePatterns3",
        check: "mate",
        // Beispiel: Puzzle JB012013
        example: {
            fen: "7k/R5Rp/2p5/1p6/4b3/1PP4P/P2r1pP1/5K2 b - - 1 37",
            arrows: [["e4", "d3"]],
        },
        tasks: [
            // JB014275: Bc7#
            {
                fen: "R7/5pk1/6pp/bB6/P4KPP/5P2/8/4r3 b - - 6 48",
                solutions: ["Bc7#"],
            },
            // JB024713: Bf8#
            {
                fen: "6k1/4b3/1p2p1pK/1Q3p2/P2P4/8/1P4r1/R2R4 b - - 0 35",
                solutions: ["Bf8#"],
            },
            // JB013724: Bd6#
            {
                fen: "r3r3/pp6/2p1bn1p/2B1k1p1/4p1P1/2N2n1P/PP3PN1/R2R3K w - - 2 21",
                solutions: ["Bd6#"],
            },
        ],
    },
    {
        id: "pillsburysMate",
        path: "matePatterns3",
        check: "mate",
        // Beispiel: Puzzle JB020556
        example: {
            fen: "4rrk1/pb5p/1p2R1p1/2q1B1P1/2B2p2/5P2/PPP1n1PK/R7 w - - 0 25",
            arrows: [["e6", "g6"]],
        },
        tasks: [
            // JB012789: Rc8#
            {
                fen: "1k2r2r/ppRP1bp1/2n2p2/8/3n4/6BP/PP1NqPB1/6KR w - - 2 27",
                solutions: ["Rc8#"],
            },
            // JB016486: Re2#
            {
                fen: "7k/R4R2/4p2p/1p2b3/1Pb5/4KP1P/1P1r2P1/8 b - - 5 38",
                solutions: ["Re2#"],
            },
            // JB016706: Ra1#
            {
                fen: "8/2RP4/6p1/4p3/3bP1B1/3k1P2/r7/2K5 b - - 0 56",
                solutions: ["Ra1#"],
            },
        ],
    },
    // ---------- 22. Mattbilder V ----------
    {
        id: "balestraMate",
        path: "matePatterns4",
        check: "mate",
        // Beispiel: Puzzle JB016467
        example: {
            fen: "6k1/1pp5/p5pQ/5BKp/1P6/P5b1/8/6q1 w - - 4 46",
            arrows: [["f5", "e6"]],
        },
        tasks: [
            // JB012373: Be1#
            {
                fen: "N5k1/R6p/1p4p1/1P4Qb/5P2/R1b3KP/6P1/7q b - - 0 44",
                solutions: ["Be1#"],
            },
            // JB022862: Ba6#
            {
                fen: "2k5/p7/1ppQ4/7p/5p1P/1P1BqP2/KPP3r1/4q3 w - - 2 43",
                solutions: ["Ba6#"],
            },
            // JB019750: Bd6#
            {
                fen: "2r2k2/pp6/6Q1/2ppBr2/3P4/2Pq4/P5KP/8 w - - 1 39",
                solutions: ["Bd6#"],
            },
        ],
    },
    {
        id: "blindSwineMate",
        path: "matePatterns4",
        check: "mate",
        // Beispiel: Puzzle JB012805
        example: {
            fen: "3rk3/3R1R2/7p/p1p2P2/P1n5/1r5P/5K2/8 w - - 2 39",
            arrows: [["d7", "e7"]],
        },
        tasks: [
            // JB007669: Rhd7#
            {
                fen: "r2kr3/2R4R/6p1/p7/8/8/6PP/6K1 w - - 4 36",
                solutions: ["Rhd7#"],
            },
            // JB005855: Reg2#
            {
                fen: "Rb4k1/2p2p1p/8/P3P1p1/1P6/2P2PK1/4r2r/1RB5 b - - 1 28",
                solutions: ["Reg2#"],
            },
            // JB006592: Rcf7#
            {
                fen: "4rk2/p1R3R1/7p/1p6/rP6/7P/6P1/6K1 w - - 3 41",
                solutions: ["Rcf7#"],
            },
        ],
    },
    {
        id: "triangleMate",
        path: "matePatterns4",
        check: "mate",
        // Beispiel: Puzzle JB013161
        example: {
            fen: "4Rr2/ppp2kp1/8/8/PP1KP1Q1/8/2p3P1/4q3 w - - 10 38",
            arrows: [["g4", "e6"]],
        },
        tasks: [
            // JB021391: Qf4#
            {
                fen: "8/4ppk1/5qp1/1Q6/4P2r/2PrB1K1/1P3PB1/5R2 b - - 4 28",
                solutions: ["Qf4#"],
            },
            // JB020159: Qh6#
            {
                fen: "6r1/pr2qpk1/3ppR2/7p/3PPQ2/2P5/P7/5RK1 w - - 0 29",
                solutions: ["Qh6#"],
            },
            // JB012377: Qd6#
            {
                fen: "r2R4/1pk2qp1/p7/8/2PQ3r/P3P3/1P3PP1/2K5 w - - 2 32",
                solutions: ["Qd6#"],
            },
        ],
    },
    // ---------- 23. Endspiel-Technik ----------
    {
        id: "rookEndgame",
        path: "endgameTechnique",
        check: "endgameWin",
        // Beispiel: Puzzle JB014777
        example: {
            fen: "8/8/8/pr1k1P2/R5K1/8/8/8 b - - 0 49",
            arrows: [["b5", "b4"]],
        },
        tasks: [
            // JB014297: a2 Ra4 d2 Rxa2 d1=Q
            {
                fen: "8/2k5/4PKp1/7p/3R1P2/p1rp2P1/7P/8 b - - 2 50",
                solutions: ["a2"],
            },
            // JB011999: Rxe5 Kxe5 Kg5
            {
                fen: "8/6p1/6k1/3rR3/5KP1/8/8/8 b - - 4 50",
                solutions: ["Rxe5"],
            },
            // JB025014: R7xb4+ axb4 Ra1+ Kb5 Rxa8
            {
                fen: "r7/1R6/4p2p/p5p1/kr6/6P1/5K1P/1R6 w - - 8 40",
                solutions: ["R7xb4+"],
            },
        ],
    },
    {
        id: "minorEndgame",
        path: "endgameTechnique",
        check: "endgameWin",
        // Beispiel: Puzzle JB014086
        example: {
            fen: "8/8/3k4/6p1/2pK1p2/2P1N3/3n2PP/8 w - - 0 42",
            arrows: [["e3", "c4"]],
        },
        tasks: [
            // JB013014: Bc2 Bxd5 exd5 Nb4 Bxb1
            {
                fen: "6k1/p3b1pp/4pp2/2Pn4/b2P4/3N2P1/P4PBP/1N4K1 b - - 1 24",
                solutions: ["Bc2"],
            },
            // JB014944: Nf2 Nd7 Nxh3 Nxb6 Nxf4
            {
                fen: "8/8/1p6/1P2Np1k/1K2nP1p/7P/8/8 b - - 4 45",
                solutions: ["Nf2"],
            },
            // JB016856: Ke7 Bb5 a6 Bxa6 Bxa6
            {
                fen: "8/pb1B4/1p2pk1p/2p5/P1P1pP2/1P2P3/4K2P/8 b - - 2 28",
                solutions: ["Ke7"],
            },
        ],
    },
    {
        id: "queenEndgame",
        path: "endgameTechnique",
        check: "endgameWin",
        // Beispiel: Puzzle JB012990
        example: {
            fen: "8/6p1/p1p1kp2/7Q/2Pp1q2/PP5P/6P1/6K1 w - - 2 40",
            arrows: [["h5", "e8"]],
        },
        tasks: [
            // JB012282: Qd8+ Ka7 Qd4+ Qxd4+ Kxd4
            {
                fen: "k7/1p6/p5p1/3Q3p/2P4P/P1K5/1P3q2/8 w - - 0 35",
                solutions: ["Qd8+"],
            },
            // JB016567: Qg7+ Kd5 Qxc3
            {
                fen: "8/7p/1p6/p3kpQ1/2p1p1P1/2q4P/5PK1/8 w - - 0 47",
                solutions: ["Qg7+"],
            },
            // JB022244: Qa8+ Kh7 Qxe4+ Qxe4+ Kxe4
            {
                fen: "7k/6p1/5p1p/2PQ4/4p3/4K3/2q5/8 w - - 10 55",
                solutions: ["Qa8+"],
            },
        ],
    },
];

export function findLesson(id: string): Lesson | undefined {
    return LESSONS.find((l) => l.id === id);
}

// ---------- Einstieg und Freischalten ----------

// Antwort aus der Einführung: wie stark bin ich?
export type CoachEntry = "rules" | "knows" | "regular" | "club";
export const COACH_ENTRIES: CoachEntry[] = ["rules", "knows", "regular", "club"];

const ENTRY_PATH: Record<CoachEntry, LessonPath> = {
    rules: "game",
    knows: "principles",
    regular: "tactics",
    club: "advanced",
};

export const ENTRY_STRENGTH: Record<CoachEntry, CoachStrengthId> = {
    rules: "veryEasy",
    knows: "easy",
    regular: "fairlyEasy",
    club: "medium",
};

// Die ersten zwölf Lektionen (vier Pfade); alles danach kommt Reihe für Reihe
export const BASE_LESSONS = 12;
// Ab diesem Level öffnen sich die weiteren Lektionen, eine pro Level
export const EXTRA_FROM_LEVEL = 10;

// Sichtbare Lektionen: die ersten zwölf, dann jede weitere Reihe erst, wenn
// die Reihe davor geschafft ist (1.2.15)
export function visibleLessons(done: readonly string[] = []): number {
    let count = BASE_LESSONS;
    for (let i = BASE_LESSONS; i < LESSONS.length; i += 3) {
        const before = LESSONS.slice(i - 3, i);
        if (!before.every((l) => done.includes(l.id))) break;
        count = Math.min(LESSONS.length, i + 3);
    }
    return count;
}

// Die erste Lektion des Einstiegspfads und alles davor ist offen; jedes
// Level schaltet eine weitere frei. Die weiteren Lektionen öffnen sich ab
// Level 10 eine nach der anderen: wenn die vorige geschafft ist und das
// Level reicht.
export function unlockedLessons(
    level: number,
    entry: CoachEntry | null,
    done: readonly string[] = [],
): number {
    const start = LESSONS.findIndex((l) => l.path === ENTRY_PATH[entry ?? "knows"]);
    const base = Math.max(1, Math.min(BASE_LESSONS, start + Math.max(1, level)));
    if (base < BASE_LESSONS) return base;
    const visible = visibleLessons(done);
    let count = BASE_LESSONS;
    while (
        count < visible &&
        level >= extraLessonLevel(count) &&
        done.includes(LESSONS[count - 1].id)
    )
        count++;
    return count;
}

// Ab Lektion 49 (Index 48, Level 46) öffnen sich zwei Lektionen pro Level (1.2.73)
export const DOUBLE_FROM_LESSON = 48;

// Ab welchem Level die weitere Lektion (Index ab 12) aufgeht
export function extraLessonLevel(index: number): number {
    if (index < DOUBLE_FROM_LESSON) return EXTRA_FROM_LEVEL + index - BASE_LESSONS;
    const start = EXTRA_FROM_LEVEL + DOUBLE_FROM_LESSON - BASE_LESSONS;
    return start + Math.floor((index - DOUBLE_FROM_LESSON) / 2);
}

// Die zuletzt freigeschaltete Lektion, wenn sie neu und noch offen ist
export function newLesson(unlocked: number, announced: number, done: readonly string[]) {
    if (unlocked <= announced) return null;
    const lesson = LESSONS[unlocked - 1];
    return lesson && !done.includes(lesson.id) ? lesson : null;
}

// ---------- Aufgaben prüfen ----------

export function taskPosition(fen: string): Chess {
    const setup = parseFen(fen);
    if (setup.isErr) throw new Error(`Bad lesson FEN: ${fen}`);
    return Chess.fromSetup(setup.value).unwrap();
}

const bare = (san: string) => san.replace(/[+#]/g, "");

// Rochade als Zug des Königs auf g1/c1 kommt als e1g1; chessops will e1h1.
export function lessonMove(pos: Chess, uci: string) {
    const move = parseUci(uci);
    if (!move || !("from" in move)) return null;
    const normal = normalizeMove(pos, move);
    return pos.isLegal(normal) ? normal : null;
}

export type TaskVerdict = "right" | "wrong" | "illegal";

export function playedSan(task: LessonTask, uci: string): string | null {
    const pos = taskPosition(task.fen);
    const move = lessonMove(pos, uci);
    return move ? makeSan(pos, move) : null;
}

export function judgeTask(lesson: Lesson, task: LessonTask, uci: string): TaskVerdict {
    const pos = taskPosition(task.fen);
    const move = lessonMove(pos, uci);
    if (!move) return "illegal";
    const san = makeSan(pos, move);
    if (lesson.check === "mate") {
        const after = pos.clone();
        after.play(move);
        return after.isCheckmate() ? "right" : "wrong";
    }
    return task.solutions.some((s) => bare(s) === bare(san)) ? "right" : "wrong";
}

// ---------- Folgezüge (1.2.33) ----------
// Beispiel und gelöste Aufgabe spielen ein paar Züge weiter, damit man sieht,
// was das Motiv bringt. Die Züge hat Stockfish ausgesucht (coachLessonLines.ts).

export type LineStep = { fen: string; lastMove: [string, string]; san: string };

// Die Stellungen nach jedem Zug; bricht beim ersten ungültigen Zug ab
export function playLine(fen: string, sans: readonly string[]): LineStep[] {
    const pos = taskPosition(fen);
    const steps: LineStep[] = [];
    for (const san of sans) {
        const move = parseSan(pos, san);
        if (!move || !("from" in move)) break;
        const shown = makeSan(pos, move);
        pos.play(move);
        steps.push({
            fen: makeFen(pos.toSetup()),
            lastMove: [makeSquare(move.from), makeSquare(move.to)],
            san: shown,
        });
    }
    return steps;
}

export function exampleLine(lesson: Lesson): string[] {
    return EXAMPLE_LINES[lesson.id] ?? [];
}

// Die Folge nach der Lösung, nur wenn genau die Hauptlösung gespielt wurde
export function taskLine(lesson: Lesson, index: number, playedSan: string): string[] {
    const task = lesson.tasks[index];
    const rest = TASK_LINES[lesson.id]?.[index];
    if (!task || !rest || bare(playedSan) !== bare(task.solutions[0])) return [];
    return [task.solutions[0], ...rest];
}

// ---------- Fortschritt ----------

// Erledigte Lektionen (Vereinigung beim Abgleich)
export const coachLessonsDoneAtom = atomWithStorage<string[]>("jbl-coach-lessons", []);
// Bis wohin „Neue Lektion freigeschaltet“ schon gesagt wurde
export const coachLessonAnnouncedAtom = atomWithStorage<number>("jbl-coach-lesson-announced", 0);
// Welche Lektion auf der Coach-Seite geöffnet werden soll
export const coachOpenLessonAtom = atom<string | null>(null);

// Eine Lektion abschließen: einmalig XP
export const completeLessonAtom = atom(null, (get, set, id: string): number => {
    const done = get(coachLessonsDoneAtom);
    if (done.includes(id) || !findLesson(id)) return 0;
    set(coachLessonsDoneAtom, [...done, id]);
    set(coachXpAtom, get(coachXpAtom) + LESSON_XP);
    set(logWeekAtom, { lessons: 1 });
    return LESSON_XP;
});
