import {
    isPermissionGranted,
    requestPermission,
    sendNotification,
} from "@tauri-apps/plugin-notification";
import { info, warn } from "@tauri-apps/plugin-log";
import { useStore } from "jotai";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { coachStreakAtom, coachWeekLogAtom, isoWeek } from "./coachProgress";
import {
    coachReminderAtom,
    coachReminderHourAtom,
    coachReminderLastAtom,
    reminderText,
    shouldRemind,
} from "./coachReminder";
import { today } from "./coachState";

const CHECK_MS = 60_000;

// Fragt nach dem Recht für Mitteilungen; true, wenn es da ist.
export async function ensureNotificationPermission(): Promise<boolean> {
    try {
        if (await isPermissionGranted()) return true;
        return (await requestPermission()) === "granted";
    } catch (e) {
        warn(`Coach reminder: no notification permission (${e})`);
        return false;
    }
}

export async function sendCoachNotification(title: string, body: string): Promise<boolean> {
    if (!(await ensureNotificationPermission())) return false;
    try {
        sendNotification({ title, body });
        return true;
    } catch (e) {
        warn(`Coach reminder failed: ${e}`);
        return false;
    }
}

// Prüft jede Minute, ob JBL heute noch erinnern soll. Einmal in App.tsx.
export function useCoachReminder() {
    const store = useStore();
    const { t } = useTranslation();

    useEffect(() => {
        const check = () => {
            const now = new Date();
            const day = today(now);
            const streak = store.get(coachStreakAtom);
            const week = store.get(coachWeekLogAtom).find((w) => w.week === isoWeek(day));
            const remind = shouldRemind({
                enabled: store.get(coachReminderAtom),
                hour: store.get(coachReminderHourAtom),
                nowHour: now.getHours(),
                day,
                lastReminded: store.get(coachReminderLastAtom),
                practicedToday: streak.last === day || !!week?.days.includes(day),
            });
            if (!remind) return;
            // Vor dem Senden merken, damit es auch bei einem Fehler nur einmal kommt
            store.set(coachReminderLastAtom, day);
            const text = reminderText(streak, day);
            info("Coach reminder sent");
            void sendCoachNotification(t("Coach.Reminder.Title"), t(text.key, text.vars));
        };
        // Erst nach einer Minute: bis dahin hat der Cloud-Abgleich die Serie
        // von anderen Rechnern geholt
        const timer = setInterval(check, CHECK_MS);
        return () => clearInterval(timer);
    }, [store, t]);
}
