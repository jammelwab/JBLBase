import { atomWithStorage } from "jotai/utils";
import { type CoachStreak, currentStreak } from "./coachProgress";

// Abend-Erinnerung (1.2.66): JBL meldet sich einmal am Tag ab einer
// Uhrzeit, wenn man heute noch nichts im Coach gemacht hat. Läuft nur,
// solange die App offen ist (auch minimiert).

export const coachReminderAtom = atomWithStorage<boolean>("jbl-coach-reminder", false);
export const coachReminderHourAtom = atomWithStorage<number>("jbl-coach-reminder-hour", 19);
// Tag, an dem zuletzt erinnert wurde
export const coachReminderLastAtom = atomWithStorage<string>("jbl-coach-reminder-last", "");

export const REMINDER_HOURS = [16, 17, 18, 19, 20, 21, 22] as const;

export type ReminderInput = {
    enabled: boolean;
    hour: number;
    // Jetzt, als lokale Stunde und Tag ("2026-12-06")
    nowHour: number;
    day: string;
    lastReminded: string;
    // Heute schon etwas im Coach gemacht
    practicedToday: boolean;
};

export function shouldRemind(i: ReminderInput): boolean {
    return i.enabled && i.nowHour >= i.hour && i.lastReminded !== i.day && !i.practicedToday;
}

// Text der Erinnerung: mit Serie, wenn eine läuft
export function reminderText(
    streak: CoachStreak,
    day: string,
): { key: string; vars: Record<string, number> } {
    const days = currentStreak(streak, day);
    return days > 0
        ? { key: "Coach.Reminder.Streak", vars: { count: days } }
        : { key: "Coach.Reminder.NoStreak", vars: {} };
}
