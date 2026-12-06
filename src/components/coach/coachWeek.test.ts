import { describe, expect, it } from "vitest";
import { addToWeekLog, type CoachWeek, emptyWeek, WEEK_LOG_WEEKS } from "./coachProgress";
import { shouldRemind, reminderText } from "./coachReminder";
import { addDays, buildWeekReview, openingSlips, weekToReview } from "./coachWeek";
import type { DiaryGame } from "./coachDiary";

const week = (patch: Partial<CoachWeek>): CoachWeek => ({ ...emptyWeek("2026-W48"), ...patch });

describe("Wochenbuch", () => {
    it("zählt pro Woche und merkt sich jeden Tag einmal", () => {
        let log = addToWeekLog([], "2026-11-30", { reps: 1 });
        log = addToWeekLog(log, "2026-11-30", { reps: 2, wins: 1 });
        log = addToWeekLog(log, "2026-12-02", {});
        expect(log).toHaveLength(1);
        expect(log[0]).toMatchObject({ week: "2026-W49", reps: 3, wins: 1 });
        expect(log[0].days).toEqual(["2026-11-30", "2026-12-02"]);
    });

    it("neue Woche bekommt einen neuen Eintrag, alte fallen raus", () => {
        let log: CoachWeek[] = [];
        for (let i = 0; i < 10; i++) log = addToWeekLog(log, addDays("2026-09-07", i * 7), {});
        expect(log).toHaveLength(WEEK_LOG_WEEKS);
        expect(log.at(-1)?.week).toBe("2026-W46");
    });
});

describe("Wochenrückblick", () => {
    const log = [week({ days: ["2026-11-24", "2026-11-26"], wins: 2, losses: 1, reps: 30 })];

    it("zeigt letzte Woche beim ersten Öffnen der neuen Woche", () => {
        expect(weekToReview(log, null, "2026-11-30")?.week).toBe("2026-W48");
        expect(weekToReview(log, { week: "2026-W49", goal: 3 }, "2026-12-02")).toBeNull();
        // Vorletzte Woche zählt nicht
        expect(weekToReview(log, null, "2026-12-07")).toBeNull();
        // Ohne Aktivität kein Rückblick
        expect(weekToReview([week({})], null, "2026-11-30")).toBeNull();
    });

    it("lobt Siege, setzt ein Ziel einen Tag über letzter Woche", () => {
        const r = buildWeekReview(log[0], { seen: null, diary: [] });
        expect(r.weekNo).toBe(48);
        expect(r.good).toEqual({ key: "Good.Wins", vars: { wins: 2, count: 3 } });
        expect(r.practice.key).toBe("Practice.NoPuzzles");
        expect(r.goal).toEqual({ key: "Goal.Days", vars: { count: 3 } });
        expect(r.goalDays).toBe(3);
    });

    it("prüft das Ziel der letzten Woche", () => {
        const hit = buildWeekReview(log[0], { seen: { week: "2026-W48", goal: 2 }, diary: [] });
        expect(hit.good.key).toBe("Good.GoalHit");
        const missed = buildWeekReview(log[0], { seen: { week: "2026-W48", goal: 5 }, diary: [] });
        expect(missed.goal).toEqual({ key: "Goal.Retry", vars: { count: 3, old: 5 } });
    });

    it("viele grobe Fehler: Puzzles üben", () => {
        const r = buildWeekReview(week({ days: ["2026-11-24"], losses: 2, blunders: 5 }), {
            seen: null,
            diary: [],
        });
        expect(r.practice).toMatchObject({ key: "Practice.Blunders", action: "puzzles" });
        expect(r.good.key).toBe("Good.Showed");
    });

    it("Fehler in der Eröffnung: Repertoire üben", () => {
        const diary: DiaryGame[] = [
            {
                day: "2026-11-25",
                color: "white",
                result: "loss",
                moves: [
                    { e: "a", u: "e2e4", s: "e4", h: 1, x: "?" },
                    { e: "b", u: "e7e5", s: "e5" },
                    { e: "c", u: "d1h5", s: "Qh5", h: 1, x: "??" },
                ],
            },
            {
                day: "2026-12-01",
                color: "white",
                result: "loss",
                moves: [{ e: "a", u: "a2a3", s: "a3", h: 1, x: "??" }],
            },
        ];
        expect(openingSlips(diary, "2026-W48")).toBe(2);
        const r = buildWeekReview(
            week({ days: ["2026-11-25"], losses: 1, reps: 40, puzzles: 3, puzzlesOk: 3 }),
            {
                seen: null,
                diary,
            },
        );
        expect(r.practice).toMatchObject({
            key: "Practice.Opening",
            vars: { count: 2 },
            action: "repertoire",
        });
    });

    it("sieben Tage: halten", () => {
        const days = Array.from({ length: 7 }, (_, i) => addDays("2026-11-23", i));
        const r = buildWeekReview(week({ days, reps: 50, puzzles: 10, puzzlesOk: 9, wins: 1 }), {
            seen: null,
            diary: [],
        });
        expect(r.goal.key).toBe("Goal.Keep");
        expect(r.practice.key).toBe("Practice.StepUp");
    });
});

describe("Abend-Erinnerung", () => {
    const base = {
        enabled: true,
        hour: 19,
        nowHour: 20,
        day: "2026-12-06",
        lastReminded: "2026-12-05",
        practicedToday: false,
    };
    it("erinnert einmal am Tag ab der Uhrzeit, wenn noch nicht geübt", () => {
        expect(shouldRemind(base)).toBe(true);
        expect(shouldRemind({ ...base, nowHour: 18 })).toBe(false);
        expect(shouldRemind({ ...base, lastReminded: "2026-12-06" })).toBe(false);
        expect(shouldRemind({ ...base, practicedToday: true })).toBe(false);
        expect(shouldRemind({ ...base, enabled: false })).toBe(false);
    });
    it("nennt die Serie, wenn eine läuft", () => {
        expect(
            reminderText({ last: "2026-12-05", days: 4, bridgedWeek: null }, "2026-12-06"),
        ).toEqual({
            key: "Coach.Reminder.Streak",
            vars: { count: 4 },
        });
        expect(
            reminderText({ last: "2026-11-01", days: 4, bridgedWeek: null }, "2026-12-06").key,
        ).toBe("Coach.Reminder.NoStreak");
    });
});
