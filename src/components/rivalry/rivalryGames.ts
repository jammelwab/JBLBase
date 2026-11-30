// Rivalität (1.2.45, Standard Aaron gegen Ben): die Chess.com-Partien beider Konten,
// knapp gespeichert, und was sich daraus ablesen lässt. Reine Funktionen,
// das Laden und Speichern steht in rivalryStore.ts.

import { makeUci } from "chessops";
import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parsePgn, startingPosition } from "chessops/pgn";
import { makeSan, parseSan } from "chessops/san";
import { positionKey } from "@/utils/repertoireTree";

// Die beiden Plätze einer Rivalität (1.2.48): a und b. Wer dort steht, stellt
// man unter „Spieler ändern“ ein; ohne Einstellung Aaron gegen Ben.
export type RivalId = "a" | "b";

export type RivalPlayer = { id: RivalId; name: string; chesscom: string };
export type RivalPair = readonly [RivalPlayer, RivalPlayer];

// Die Standard-Rivalität (vom Nutzer so bestätigt)
export const DEFAULT_PAIR: RivalPair = [
    { id: "a", name: "Aaron", chesscom: "Ragingforlife" },
    { id: "b", name: "Ben", chesscom: "mistersina" },
];

export function rivalPlayer(players: RivalPair, id: RivalId): RivalPlayer {
    return id === "a" ? players[0] : players[1];
}

export function otherRival(id: RivalId): RivalId {
    return id === "a" ? "b" : "a";
}

// Chess.com-Namen: 3 bis 25 Zeichen, Buchstaben, Ziffern, _ und -
const CHESSCOM_NAME = /^[A-Za-z0-9_-]{3,25}$/;

export function validChesscomName(name: string): boolean {
    return CHESSCOM_NAME.test(name.trim());
}

/** Gespeicherte Spieler lesen; Ungültiges fällt auf Aaron gegen Ben zurück. */
export function parsePair(data: unknown): RivalPair {
    if (!Array.isArray(data) || data.length !== 2) return DEFAULT_PAIR;
    const out: RivalPlayer[] = [];
    for (const [i, raw] of data.entries()) {
        if (!raw || typeof raw !== "object") return DEFAULT_PAIR;
        const { name, chesscom } = raw as Record<string, unknown>;
        if (typeof chesscom !== "string" || !validChesscomName(chesscom)) return DEFAULT_PAIR;
        const n = typeof name === "string" && name.trim() ? name.trim().slice(0, 30) : chesscom;
        out.push({ id: i === 0 ? "a" : "b", name: n, chesscom: chesscom.trim() });
    }
    if (out[0].chesscom.toLowerCase() === out[1].chesscom.toLowerCase()) return DEFAULT_PAIR;
    return [out[0], out[1]];
}

/** Welcher Platz zu einem Namen passt (Coach-Profil, Duell), sonst null. */
export function rivalIdByName(players: RivalPair, name: string | undefined): RivalId | null {
    const n = (name ?? "").trim().toLowerCase();
    if (!n) return null;
    const hit = players.filter(
        (p) => n.includes(p.name.toLowerCase()) || n === p.chesscom.toLowerCase(),
    );
    return hit.length === 1 ? hit[0].id : null;
}

export type GameResult = "1-0" | "0-1" | "1/2-1/2";

// Eine Partie, so knapp wie möglich: die Namen klein geschrieben, Züge als SAN
export type RivalGame = {
    // Link zur Partie auf Chess.com, zugleich die Kennung
    id: string;
    white: string;
    black: string;
    result: GameResult;
    // Ende der Partie, Sekunden seit 1970
    end: number;
    // "bullet" | "blitz" | "rapid" | "daily"
    speed: string;
    // Wie die Partie endete: "checkmated", "resigned", "timeout", "agreed", ...
    // aus Sicht des Verlierers (bei Remis der Grund des Remis)
    ending: string;
    moves: string[];
    // Chess.com-Wertung zur Partie (ab 1.2.50; ältere Einträge ohne)
    whiteElo?: number;
    blackElo?: number;
};

function pgnMoves(pgn: string): string[] | null {
    const game = parsePgn(pgn)[0];
    if (!game) return null;
    const start = startingPosition(game.headers);
    if (start.isErr) return null;
    const pos = start.value;
    // Partien aus einer gestellten Stellung passen in keinen Eröffnungsbaum
    if (makeFen(pos.toSetup()) !== makeFen(Chess.default().toSetup())) return null;
    const moves: string[] = [];
    for (const node of game.moves.mainline()) {
        const move = parseSan(pos, node.san);
        if (!move) break;
        moves.push(makeSan(pos, move));
        pos.play(move);
    }
    return moves;
}

/** Eine Partie aus dem Monatsarchiv von Chess.com; Varianten und Kaputtes fallen weg. */
export function parseChessComGame(raw: unknown): RivalGame | null {
    if (!raw || typeof raw !== "object") return null;
    const g = raw as Record<string, unknown>;
    if ((g.rules ?? "chess") !== "chess") return null;
    const url = typeof g.url === "string" ? g.url : null;
    const pgn = typeof g.pgn === "string" ? g.pgn : null;
    const white = g.white as { username?: unknown; result?: unknown; rating?: unknown } | undefined;
    const black = g.black as { username?: unknown; result?: unknown; rating?: unknown } | undefined;
    if (!url || !pgn || typeof white?.username !== "string" || typeof black?.username !== "string")
        return null;
    const wr = String(white.result ?? "");
    const br = String(black.result ?? "");
    const result: GameResult = wr === "win" ? "1-0" : br === "win" ? "0-1" : "1/2-1/2";
    const ending = result === "1-0" ? br : result === "0-1" ? wr : wr || br;
    const moves = pgnMoves(pgn);
    if (!moves) return null;
    return {
        id: url,
        white: white.username.toLowerCase(),
        black: black.username.toLowerCase(),
        result,
        end: typeof g.end_time === "number" ? g.end_time : 0,
        speed: typeof g.time_class === "string" ? g.time_class : "",
        ending,
        moves,
        ...(typeof white.rating === "number" ? { whiteElo: white.rating } : {}),
        ...(typeof black.rating === "number" ? { blackElo: black.rating } : {}),
    };
}

/** Beide Listen zusammen, jede Partie einmal, älteste zuerst. */
export function mergeGames(a: readonly RivalGame[], b: readonly RivalGame[]): RivalGame[] {
    const byId = new Map<string, RivalGame>();
    for (const g of [...a, ...b]) byId.set(g.id, g);
    return [...byId.values()].sort((x, y) => x.end - y.end);
}

function lower(name: string) {
    return name.toLowerCase();
}

/** Haben die beiden gegeneinander gespielt? */
export function isHeadToHead(game: RivalGame, a: string, b: string): boolean {
    const players = [game.white, game.black];
    return players.includes(lower(a)) && players.includes(lower(b));
}

/** Farbe eines Spielers in der Partie, sonst null. */
export function colorOf(game: RivalGame, player: string): "white" | "black" | null {
    if (game.white === lower(player)) return "white";
    if (game.black === lower(player)) return "black";
    return null;
}

/** Punkte des Spielers in der Partie: 1, ½ oder 0. */
export function scoreOf(game: RivalGame, player: string): number {
    const color = colorOf(game, player);
    if (game.result === "1/2-1/2") return 0.5;
    return (game.result === "1-0") === (color === "white") ? 1 : 0;
}

export type Tally = { games: number; wins: number; draws: number; losses: number };

export function tally(games: readonly RivalGame[], player: string): Tally {
    const t: Tally = { games: 0, wins: 0, draws: 0, losses: 0 };
    for (const g of games) {
        if (!colorOf(g, player)) continue;
        t.games++;
        const s = scoreOf(g, player);
        if (s === 1) t.wins++;
        else if (s === 0) t.losses++;
        else t.draws++;
    }
    return t;
}

// ---------- Eröffnungsbaum ----------

// So tief geht der Baum (Halbzüge); weiter hinten wiederholt sich kaum etwas
export const TREE_PLIES = 30;

// Ein Zug in einer Stellung: wer ihn wie oft gespielt hat, getrennt nach
// direkten Partien und Partien gegen andere
export type TreeMove = {
    san: string;
    // Ziehender Spieler (klein geschrieben) -> Anzahl, nur direkte Partien
    h2h: Record<string, number>;
    // Ziehender Spieler -> Anzahl, Partien gegen andere
    others: Record<string, number>;
    // Punkte des Ziehenden in den direkten Partien (Summe)
    h2hScore: Record<string, number>;
    // Die direkten Partien mit diesem Zug (Kennungen)
    h2hGames: string[];
};

export type RivalTree = Map<string, Map<string, TreeMove>>;

function countUp(map: Record<string, number>, key: string, by = 1) {
    map[key] = (map[key] ?? 0) + by;
}

/**
 * Stellung -> Züge, aus allen Partien der beiden. Der Schlüssel ist die
 * Stellung ohne Zugzähler, Zugumstellungen landen also im selben Eintrag.
 */
export function buildRivalTree(
    games: readonly RivalGame[],
    a: string,
    b: string,
    plies = TREE_PLIES,
): RivalTree {
    const tree: RivalTree = new Map();
    const players = new Set([lower(a), lower(b)]);
    for (const game of games) {
        const h2h = isHeadToHead(game, a, b);
        const pos = Chess.default();
        for (const [i, san] of game.moves.slice(0, plies).entries()) {
            const mover = i % 2 === 0 ? game.white : game.black;
            const move = parseSan(pos, san);
            if (!move) break;
            // Gegen andere zählen nur die Züge der beiden selbst
            if (h2h || players.has(mover)) {
                const key = positionKey(makeFen(pos.toSetup()));
                let moves = tree.get(key);
                if (!moves) tree.set(key, (moves = new Map()));
                let entry = moves.get(san);
                if (!entry)
                    moves.set(
                        san,
                        (entry = { san, h2h: {}, others: {}, h2hScore: {}, h2hGames: [] }),
                    );
                if (h2h) {
                    countUp(entry.h2h, mover);
                    countUp(entry.h2hScore, mover, scoreOf(game, mover));
                    entry.h2hGames.push(game.id);
                } else {
                    countUp(entry.others, mover);
                }
            }
            pos.play(move);
        }
    }
    return tree;
}

export function treeMovesAt(tree: RivalTree, fen: string): TreeMove[] {
    return [...(tree.get(positionKey(fen))?.values() ?? [])];
}

export function h2hCount(m: TreeMove, player?: string): number {
    if (player) return m.h2h[lower(player)] ?? 0;
    return Object.values(m.h2h).reduce((s, n) => s + n, 0);
}

export function othersCount(m: TreeMove, player: string): number {
    return m.others[lower(player)] ?? 0;
}

// ---------- Auf Spieler vorbereiten ----------

export type ArrowKind = "repertoire" | "deviation" | "others";

export type PrepArrow = {
    san: string;
    kind: ArrowKind;
    // Partien dahinter (direkt bzw. gegen andere), beim Repertoire die Linien
    count: number;
};

/**
 * Die Pfeile in einer Stellung, wenn `me` sich auf `opponent` vorbereitet:
 * - grün: was das eigene Repertoire hier spielt bzw. erwartet
 * - rot: was der Gegner in direkten Partien hier gespielt hat und im
 *   Repertoire fehlt
 * - lila: was der Gegner hier gegen andere gespielt hat (die häufigsten drei),
 *   nur wenn der Gegner am Zug ist
 */
export function prepArrows(
    tree: RivalTree,
    fen: string,
    myColor: "white" | "black",
    opponent: string,
    repertoireMoves: readonly string[] | undefined,
    { maxOthers = 3 } = {},
): PrepArrow[] {
    const turn = fen.split(" ")[1] === "b" ? "black" : "white";
    const out: PrepArrow[] = (repertoireMoves ?? []).map((san) => ({
        san,
        kind: "repertoire",
        count: 0,
    }));
    if (turn === myColor) return out;
    const moves = treeMovesAt(tree, fen);
    const inRep = new Set(repertoireMoves ?? []);
    for (const m of moves) {
        const n = h2hCount(m, opponent);
        if (n > 0 && !inRep.has(m.san)) out.push({ san: m.san, kind: "deviation", count: n });
    }
    // Die Repertoire-Pfeile bekommen die Anzahl aus den direkten Partien
    for (const arrow of out)
        if (arrow.kind === "repertoire") {
            const m = moves.find((x) => x.san === arrow.san);
            arrow.count = m ? h2hCount(m, opponent) : 0;
        }
    const others = moves
        .map((m) => ({ san: m.san, count: othersCount(m, opponent) }))
        .filter((m) => m.count > 0)
        .sort((x, y) => y.count - x.count)
        .slice(0, maxOthers);
    for (const m of others) out.push({ san: m.san, kind: "others", count: m.count });
    return out;
}

/**
 * Wo der Gegner in direkten Partien vom eigenen Repertoire abgewichen ist:
 * jede Stellung (bis zur Abweichung im Repertoire), in der er etwas spielte,
 * das das Repertoire nicht kennt. Häufigste zuerst.
 */
export type Gap = { line: string[]; san: string; count: number; fen: string };

export function repertoireGaps(
    games: readonly RivalGame[],
    me: string,
    opponent: string,
    myColor: "white" | "black",
    index: Map<string, string[]>,
): Gap[] {
    const gaps = new Map<string, Gap>();
    for (const game of games) {
        if (!isHeadToHead(game, me, opponent) || colorOf(game, me) !== myColor) continue;
        const pos = Chess.default();
        const line: string[] = [];
        for (const [i, san] of game.moves.slice(0, TREE_PLIES).entries()) {
            const fen = makeFen(pos.toSetup());
            const rep = index.get(positionKey(fen));
            const mine = (i % 2 === 0) === (myColor === "white");
            if (!rep || rep.length === 0) break;
            if (!rep.includes(san)) {
                if (!mine) {
                    const key = `${positionKey(fen)} ${san}`;
                    const gap = gaps.get(key);
                    if (gap) gap.count++;
                    else gaps.set(key, { line: [...line], san, count: 1, fen });
                }
                break;
            }
            const move = parseSan(pos, san);
            if (!move) break;
            pos.play(move);
            line.push(san);
        }
    }
    return [...gaps.values()].sort((a, b) => b.count - a.count || a.line.length - b.line.length);
}

/** Die Züge als UCI, für die Engine. */
export function uciMoves(moves: readonly string[]): string[] {
    const pos = Chess.default();
    const out: string[] = [];
    for (const san of moves) {
        const move = parseSan(pos, san);
        if (!move) break;
        out.push(makeUci(move));
        pos.play(move);
    }
    return out;
}

/** Die Partie als PGN, um sie in einem Brett-Tab zu öffnen. */
export function gamePgn(game: RivalGame, names: (user: string) => string): string {
    const date = new Date(game.end * 1000).toISOString().slice(0, 10).replace(/-/g, ".");
    const moves = game.moves
        .map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san))
        .join(" ");
    return [
        `[Event "Chess.com"]`,
        `[Site "${game.id}"]`,
        `[Date "${date}"]`,
        `[White "${names(game.white)}"]`,
        `[Black "${names(game.black)}"]`,
        `[Result "${game.result}"]`,
        "",
        `${moves} ${game.result}`,
    ].join("\n");
}
