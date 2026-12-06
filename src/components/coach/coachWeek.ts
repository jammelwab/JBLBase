import { atomWithStorage } from "jotai/utils";
import { type DiaryGame } from "./coachDiary";
import { type CoachWeek, isoWeek } from "./coachProgress";
import { today } from "./coachState";

// Wochenrückblick (1.2.65): Beim ersten Öffnen des Coaches in einer neuen
// Woche erzählt JBL in drei Schritten, was in der letzten Woche gut lief,
// was man üben sollte und welches Ziel diese Woche gilt.

// Bis zu welcher Woche der Rückblick schon gezeigt wurde und welches Ziel
// (Übungstage) JBL dabei gesetzt hat.
export type CoachWeekSeen = { week: string; goal: number };
export const coachWeekSeenAtom = atomWithStorage<CoachWeekSeen | null>("jbl-coach-week-seen", null);

export type WeekAction = "repertoire" | "play" | "puzzles";

export type WeekSentence = {
    // Übersetzungsschlüssel unter Coach.Week.
    key: string;
    vars: Record<string, number>;
};

export type WeekReview = {
    // Die Woche, um die es geht (letzte Woche)
    week: string;
    // Kalenderwoche als Zahl für die Überschrift
    weekNo: number;
    good: WeekSentence;
    practice: WeekSentence & { action: WeekAction | null };
    goal: WeekSentence;
    // Ziel (Tage) für die neue Woche
    goalDays: number;
};

// So viele Halbzüge zählen als Eröffnung
export const OPENING_PLIES = 16;

export function addDays(day: string, n: number): string {
    const [y, m, d] = day.split("-").map(Number);
    return today(new Date(y, m - 1, d + n));
}

// Grobe Fehler in der Eröffnung (? oder ??) in den Partien dieser Woche
export function openingSlips(diary: readonly DiaryGame[], week: string): number {
    let n = 0;
    for (const g of diary) {
        if (isoWeek(g.day) !== week) continue;
        g.moves.slice(0, OPENING_PLIES).forEach((m) => {
            if (m.h && (m.x === "?" || m.x === "??")) n++;
        });
    }
    return n;
}

// Die Woche, die im Rückblick gezeigt werden soll, oder null: nur wenn man
// in dieser Woche noch keinen Rückblick gesehen hat und letzte Woche etwas
// gemacht hat.
export function weekToReview(
    log: readonly CoachWeek[],
    seen: CoachWeekSeen | null,
    day: string,
): CoachWeek | null {
    const current = isoWeek(day);
    if (seen && seen.week >= current) return null;
    const last = isoWeek(addDays(day, -7));
    const w = log.find((x) => x.week === last);
    return w && w.days.length > 0 ? w : null;
}

export function buildWeekReview(
    w: CoachWeek,
    opts: { seen: CoachWeekSeen | null; diary: readonly DiaryGame[] },
): WeekReview {
    const days = w.days.length;
    const games = w.wins + w.draws + w.losses;
    // Ziel aus dem letzten Rückblick, falls es für genau diese Woche galt
    const oldGoal = opts.seen && opts.seen.week === w.week ? opts.seen.goal : 0;

    // 1. Was gut lief: das Erste, was zutrifft
    let good: WeekSentence;
    if (oldGoal > 0 && days >= oldGoal)
        good = { key: "Good.GoalHit", vars: { count: days, goal: oldGoal } };
    else if (w.wins > 0 && w.wins >= w.losses)
        good = { key: "Good.Wins", vars: { wins: w.wins, count: games } };
    else if (w.clean > 0) good = { key: "Good.Clean", vars: { count: w.clean } };
    else if (w.goods >= 3) good = { key: "Good.Goods", vars: { count: w.goods } };
    else if (days >= 5) good = { key: "Good.Days", vars: { count: days } };
    else if (w.puzzlesOk >= 5) good = { key: "Good.Puzzles", vars: { count: w.puzzlesOk } };
    else if (w.reps >= 20) good = { key: "Good.Reps", vars: { count: w.reps } };
    else if (w.lessons > 0) good = { key: "Good.Lessons", vars: { count: w.lessons } };
    else if (w.mistakesOk > 0) good = { key: "Good.Mistakes", vars: { count: w.mistakesOk } };
    else good = { key: "Good.Showed", vars: { count: days } };

    // 2. Was man üben sollte, mit passendem Knopf
    let practice: WeekReview["practice"];
    const slips = openingSlips(opts.diary, w.week);
    if (games >= 2 && w.blunders >= games)
        practice = {
            key: "Practice.Blunders",
            vars: { count: w.blunders, games },
            action: "puzzles",
        };
    else if (slips >= 2)
        practice = { key: "Practice.Opening", vars: { count: slips }, action: "repertoire" };
    else if (w.puzzles >= 5 && w.puzzlesOk / w.puzzles < 0.6)
        practice = {
            key: "Practice.PuzzleRate",
            vars: { pct: Math.round((100 * w.puzzlesOk) / w.puzzles) },
            action: "puzzles",
        };
    else if (w.reps < 10)
        practice = { key: "Practice.Reps", vars: { count: w.reps }, action: "repertoire" };
    else if (games === 0) practice = { key: "Practice.NoGames", vars: {}, action: "play" };
    else if (w.puzzles === 0) practice = { key: "Practice.NoPuzzles", vars: {}, action: "puzzles" };
    else practice = { key: "Practice.StepUp", vars: {}, action: "play" };

    // 3. Ziel: ein Tag mehr als letzte Woche, mindestens 2, höchstens 7
    const goalDays = Math.min(7, Math.max(2, days + 1));
    let goal: WeekSentence;
    if (oldGoal > 0 && days < oldGoal)
        goal = { key: "Goal.Retry", vars: { count: goalDays, old: oldGoal } };
    else if (days >= 7) goal = { key: "Goal.Keep", vars: { count: 7 } };
    else goal = { key: "Goal.Days", vars: { count: goalDays } };

    return {
        week: w.week,
        weekNo: Number(w.week.split("-W")[1]),
        good,
        practice,
        goal,
        goalDays,
    };
}
