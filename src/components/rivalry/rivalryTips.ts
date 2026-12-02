// Rivalitäts-Coach (1.2.45): Tipps fürs Vorbereiten und Spielen gegeneinander.
// Alles wird aus den Partien abgelesen; die Texte baut die Seite mit t().

import type { MoveAnalysis } from "@/bindings";
import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { detectMotifs, type MotifId } from "@/components/coach/coachMotifs";
import { getWinChance, normalizeScore } from "@/utils/score";
import { colorOf, type Gap, isHeadToHead, type RivalGame, scoreOf, tally } from "./rivalryGames";

// ---------- Fehler-Check mit der Engine ----------

// Ab so viel verlorener Gewinnchance (Prozentpunkte) zählt ein Zug als Fehler
export const MISTAKE_DROP = 15;
// So tief rechnet der Fehler-Check (Ergebnisse landen im Positionsspeicher)
export const SCAN_DEPTH = 12;

export type ScanMistake = {
    // Wer den Fehler gemacht hat (klein geschrieben)
    player: string;
    ply: number;
    san: string;
    // Verlorene Gewinnchance in Prozentpunkten
    drop: number;
    // Was der Spieler übersehen hat: das Motiv in der besten Antwort
    motif: MotifId | "other";
};

/**
 * Die Fehler einer Partie aus der Engine-Analyse. `analysis[i]` ist die
 * Stellung vor dem Halbzug i, der letzte Eintrag die Stellung am Ende.
 * Bewertungen kommen aus Sicht von Weiß.
 */
export function findMistakes(
    game: RivalGame,
    analysis: readonly MoveAnalysis[],
    players: readonly string[],
): ScanMistake[] {
    const out: ScanMistake[] = [];
    const pos = Chess.default();
    for (const [ply, san] of game.moves.entries()) {
        const move = parseSan(pos, san);
        if (!move) break;
        pos.play(move);
        const pre = analysis[ply]?.best[0];
        const post = analysis[ply + 1]?.best[0];
        if (!pre || !post) break;
        const color = ply % 2 === 0 ? "white" : "black";
        const mover = color === "white" ? game.white : game.black;
        if (!players.includes(mover)) continue;
        const drop =
            getWinChance(normalizeScore(pre.score.value, color)) -
            getWinChance(normalizeScore(post.score.value, color));
        if (drop < MISTAKE_DROP) continue;
        // Schon klar verloren: dann ist es kein Übersehen mehr, sondern Not
        if (getWinChance(normalizeScore(pre.score.value, color)) < 15) continue;
        const mate =
            post.score.value.type === "mate" &&
            (color === "white" ? post.score.value.value < 0 : post.score.value.value > 0)
                ? Math.abs(post.score.value.value)
                : null;
        const motifs = detectMotifs(makeFen(pos.toSetup()), post.sanMoves.slice(0, 6), mate);
        out.push({
            player: mover,
            ply,
            san,
            drop: Math.round(drop),
            motif: motifs[0]?.id ?? "other",
        });
    }
    return out;
}

export type MotifCount = { motif: MotifId | "other"; count: number };

/** Wie oft der Spieler welches Motiv übersehen hat, häufigste zuerst. */
export function overlooked(
    scans: Record<string, ScanMistake[]>,
    player: string,
): { games: number; mistakes: number; motifs: MotifCount[] } {
    const counts = new Map<MotifId | "other", number>();
    let games = 0;
    let mistakes = 0;
    for (const list of Object.values(scans)) {
        const own = list.filter((m) => m.player === player.toLowerCase());
        if (own.length === 0) continue;
        games++;
        mistakes += own.length;
        for (const m of own) counts.set(m.motif, (counts.get(m.motif) ?? 0) + 1);
    }
    const motifs = [...counts]
        .map(([motif, count]) => ({ motif, count }))
        .sort((a, b) => b.count - a.count);
    return { games, mistakes, motifs };
}

/**
 * Welche Partien der Fehler-Check ansieht: alle direkten Partien und die
 * neuesten Partien beider gegen andere, noch nicht geprüfte zuerst.
 */
export function scanQueue(
    games: readonly RivalGame[],
    a: string,
    b: string,
    done: ReadonlySet<string>,
    { others = 25 } = {},
): RivalGame[] {
    const newest = [...games].sort((x, y) => y.end - x.end);
    const h2h = newest.filter((g) => isHeadToHead(g, a, b));
    const pick = (p: string) =>
        newest.filter((g) => !isHeadToHead(g, a, b) && colorOf(g, p)).slice(0, others);
    return [...h2h, ...pick(a), ...pick(b)].filter((g) => !done.has(g.id) && g.moves.length >= 10);
}

// ---------- Tipps ----------

export type Tip =
    | { kind: "record"; wins: number; draws: number; losses: number; streak: number }
    | { kind: "favorite"; color: "white" | "black"; line: string[]; count: number; total: number }
    | { kind: "gap"; line: string[]; san: string; count: number }
    // color: meine Farbe in diesen Partien (weakLine) bzw. die des Gegners (oppWeakLine), seit 1.2.57
    | { kind: "weakLine"; color: "white" | "black"; line: string[]; score: number; games: number }
    | {
          kind: "oppWeakLine";
          color: "white" | "black";
          line: string[];
          score: number;
          games: number;
      }
    | { kind: "ending"; reason: "timeout" | "checkmated" | "resigned"; share: number }
    | {
          kind: "overlooks";
          who: "opponent" | "me";
          motif: MotifId | "other";
          count: number;
          games: number;
      };

// Die ersten `plies` Halbzüge als Schlüssel
function opening(game: RivalGame, plies: number): string[] | null {
    return game.moves.length >= plies ? game.moves.slice(0, plies) : null;
}

/** Siege, Remis, Niederlagen von `me` gegen `opp` und die aktuelle Serie (+ Siege, − Niederlagen). */
export function headToHead(games: readonly RivalGame[], me: string, opp: string) {
    const h2h = games.filter((g) => isHeadToHead(g, me, opp)).sort((a, b) => a.end - b.end);
    const t = tally(h2h, me);
    let streak = 0;
    for (const g of [...h2h].reverse()) {
        const s = scoreOf(g, me);
        if (s === 0.5) break;
        const sign = s === 1 ? 1 : -1;
        if (streak !== 0 && Math.sign(streak) !== sign) break;
        streak += sign;
    }
    return { ...t, streak, games: h2h };
}

/**
 * Was die beiden voneinander wissen sollten. `gaps` kommen aus
 * repertoireGaps (für beide Farben), `scans` aus dem Fehler-Check.
 */
export function rivalryTips(
    games: readonly RivalGame[],
    me: string,
    opp: string,
    gaps: readonly Gap[],
    scans: Record<string, ScanMistake[]>,
): Tip[] {
    const tips: Tip[] = [];
    const meL = me.toLowerCase();
    const oppL = opp.toLowerCase();
    const record = headToHead(games, meL, oppL);
    if (record.games.length > 0)
        tips.push({
            kind: "record",
            wins: record.wins,
            draws: record.draws,
            losses: record.losses,
            streak: record.streak,
        });

    // Was der Gegner mit jeder Farbe am liebsten spielt (erste zwei Halbzüge), über alle Partien
    for (const color of ["white", "black"] as const) {
        const counts = new Map<string, number>();
        let total = 0;
        for (const g of games) {
            if (colorOf(g, oppL) !== color) continue;
            const line = opening(g, 2);
            if (!line) continue;
            total++;
            const key = line.join(" ");
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const best = [...counts].sort((a, b) => b[1] - a[1])[0];
        if (best && total >= 5 && best[1] / total >= 0.3)
            tips.push({
                kind: "favorite",
                color,
                line: best[0].split(" "),
                count: best[1],
                total,
            });
    }

    // Wo der Gegner gegen das eigene Repertoire etwas Neues brachte
    for (const gap of gaps.slice(0, 3))
        tips.push({ kind: "gap", line: gap.line, san: gap.san, count: gap.count });

    // Eröffnungen (vier Halbzüge), in denen ich gegen ihn schlecht stehe
    const mine = new Map<string, { score: number; games: number }>();
    for (const g of record.games) {
        const line = opening(g, 4);
        const color = colorOf(g, meL);
        if (!line || !color) continue;
        const key = `${color}|${line.join(" ")}`;
        const e = mine.get(key) ?? { score: 0, games: 0 };
        e.score += scoreOf(g, meL);
        e.games++;
        mine.set(key, e);
    }
    for (const [key, e] of mine)
        if (e.games >= 2 && e.score / e.games <= 0.35) {
            const [color, line] = key.split("|");
            tips.push({
                kind: "weakLine",
                color: color as "white" | "black",
                line: line.split(" "),
                score: e.score,
                games: e.games,
            });
        }

    // Eröffnungen, in denen der Gegner gegen alle schlecht abschneidet
    const theirs = new Map<string, { score: number; games: number }>();
    for (const g of games) {
        if (!colorOf(g, oppL)) continue;
        const line = opening(g, 4);
        if (!line) continue;
        const key = `${colorOf(g, oppL)}|${line.join(" ")}`;
        const e = theirs.get(key) ?? { score: 0, games: 0 };
        e.score += scoreOf(g, oppL);
        e.games++;
        theirs.set(key, e);
    }
    const weakTheirs = [...theirs]
        .filter(([, e]) => e.games >= 4 && e.score / e.games <= 0.35)
        .sort((a, b) => b[1].games - a[1].games)
        .slice(0, 2);
    for (const [key, e] of weakTheirs)
        tips.push({
            kind: "oppWeakLine",
            color: key.split("|")[0] as "white" | "black",
            line: key.split("|")[1].split(" "),
            score: e.score,
            games: e.games,
        });

    // Wie der Gegner verliert: auf Zeit, matt oder durch Aufgabe
    const losses = games.filter((g) => colorOf(g, oppL) && scoreOf(g, oppL) === 0);
    if (losses.length >= 5) {
        for (const reason of ["timeout", "checkmated"] as const) {
            const n = losses.filter((g) => g.ending === reason).length;
            const share = n / losses.length;
            if (share >= 0.25) tips.push({ kind: "ending", reason, share });
        }
    }

    // Was beide oft übersehen (Fehler-Check)
    for (const [who, player] of [
        ["opponent", oppL],
        ["me", meL],
    ] as const) {
        const o = overlooked(scans, player);
        const top = o.motifs.find((m) => m.motif !== "other");
        if (top && top.count >= 2)
            tips.push({
                kind: "overlooks",
                who,
                motif: top.motif,
                count: top.count,
                games: o.games,
            });
    }
    return tips;
}

// ---------- Geführte Vorbereitung (1.2.48) ----------
//
// Der Coach geht die Tipps Schritt für Schritt durch statt alles auf einmal
// zu zeigen: erst der Stand, dann die Eröffnungen des Gegners, die Lücken im
// eigenen Repertoire, wo es gut oder schlecht läuft, und zuletzt, worauf man
// in der Partie achtet.

/** XP für eine fertig durchgegangene Vorbereitung, einmal am Tag. */
export const PREP_XP = 40;

const STEP_ORDER: Tip["kind"][] = [
    "record",
    "favorite",
    "gap",
    "oppWeakLine",
    "weakLine",
    "ending",
    "overlooks",
];
// So viele Tipps einer Art kommen in die Führung, der Rest steht in der Liste
const STEP_LIMIT: Partial<Record<Tip["kind"], number>> = {
    gap: 2,
    oppWeakLine: 1,
    weakLine: 1,
};

/** Die Tipps in der Reihenfolge der Führung, ohne zu viele einer Art. */
export function walkthroughSteps(tips: readonly Tip[]): Tip[] {
    const out: Tip[] = [];
    for (const kind of STEP_ORDER) {
        const of = tips.filter((t) => t.kind === kind);
        const ordered =
            kind === "overlooks"
                ? [...of].sort(
                      (a, b) =>
                          (a.kind === "overlooks" && a.who === "opponent" ? -1 : 1) -
                          (b.kind === "overlooks" && b.who === "opponent" ? -1 : 1),
                  )
                : of;
        out.push(...ordered.slice(0, STEP_LIMIT[kind] ?? ordered.length));
    }
    return out;
}

/** Wohin „Zeig mir das“ springt: Farbe für „Vorbereiten“ und die Zugfolge. */
export function prepTarget(tip: Tip): { color: "white" | "black"; line: string[] } | null {
    switch (tip.kind) {
        case "favorite":
            // Der Gegner hat diese Farbe, man selbst die andere
            return { color: tip.color === "white" ? "black" : "white", line: tip.line };
        case "gap": {
            // Nach `line` war der Gegner am Zug; ungerade Länge: er hat Schwarz
            const color = tip.line.length % 2 === 1 ? "white" : "black";
            return { color, line: [...tip.line, tip.san] };
        }
        case "weakLine":
            return { color: tip.color, line: tip.line };
        case "oppWeakLine":
            return { color: tip.color === "white" ? "black" : "white", line: tip.line };
        default:
            return null;
    }
}
