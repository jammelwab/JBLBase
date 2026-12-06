import { Button, Group, Select, Switch, Text } from "@mantine/core";
import { useAtom, useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { coachStreakAtom } from "./coachProgress";
import {
  coachReminderAtom,
  coachReminderHourAtom,
  REMINDER_HOURS,
  reminderText,
} from "./coachReminder";
import { today } from "./coachState";
import { ensureNotificationPermission, sendCoachNotification } from "./useCoachReminder";

// Einstellungen der Abend-Erinnerung (1.2.66): an/aus und Testen
export function CoachReminderSwitch() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useAtom(coachReminderAtom);
  const streak = useAtomValue(coachStreakAtom);
  const [denied, setDenied] = useState(false);

  const turnOn = async (on: boolean) => {
    if (!on) {
      setEnabled(false);
      setDenied(false);
      return;
    }
    const ok = await ensureNotificationPermission();
    setDenied(!ok);
    setEnabled(ok);
  };

  const test = async () => {
    const text = reminderText(streak, today());
    setDenied(!(await sendCoachNotification(t("Coach.Reminder.Title"), t(text.key, text.vars))));
  };

  return (
    <Group gap="sm" wrap="nowrap" justify="flex-end">
      {denied && (
        <Text size="xs" c="red" maw={220}>
          {t("Settings.Coach.ReminderDenied")}
        </Text>
      )}
      {enabled && (
        <Button size="xs" variant="subtle" onClick={() => void test()}>
          {t("Settings.Coach.ReminderTest")}
        </Button>
      )}
      <Switch
        onLabel={t("Common.On")}
        offLabel={t("Common.Off")}
        size="lg"
        checked={enabled}
        onChange={(e) => void turnOn(e.currentTarget.checked)}
        styles={{ track: { cursor: "pointer" } }}
      />
    </Group>
  );
}

export function CoachReminderHour() {
  const [hour, setHour] = useAtom(coachReminderHourAtom);
  const enabled = useAtomValue(coachReminderAtom);
  return (
    <Select
      w={110}
      allowDeselect={false}
      disabled={!enabled}
      data={REMINDER_HOURS.map((h) => ({ value: String(h), label: `${h}:00` }))}
      value={String(hour)}
      onChange={(v) => v && setHour(Number(v))}
    />
  );
}
