import { ActionIcon, Box, Button, Card, Group, Stack, Text, Title } from "@mantine/core";
import { IconFlag, IconThumbUp, IconTargetArrow, IconX } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { coachDiaryAtom } from "./coachDiary";
import { coachWeekLogAtom, isoWeek } from "./coachProgress";
import { today } from "./coachState";
import { buildWeekReview, coachWeekSeenAtom, weekToReview } from "./coachWeek";
import type { useCoach } from "./useCoach";

type Coach = ReturnType<typeof useCoach>;

const STEP_ICONS: ReactNode[] = [
  <IconThumbUp key="good" size={32} />,
  <IconTargetArrow key="practice" size={32} />,
  <IconFlag key="goal" size={32} />,
];

// Wochenrückblick (1.2.66): drei Sätze, einer nach dem anderen.
export default function CoachWeekReview({ coach }: { coach: Coach }) {
  const { t } = useTranslation();
  const log = useAtomValue(coachWeekLogAtom);
  const diary = useAtomValue(coachDiaryAtom);
  const [seen, setSeen] = useAtom(coachWeekSeenAtom);
  const [step, setStep] = useState(0);
  const day = today();

  const review = useMemo(() => {
    const w = weekToReview(log, seen, day);
    return w ? buildWeekReview(w, { seen, diary }) : null;
  }, [log, seen, day, diary]);

  if (!review) return null;

  const close = () => setSeen({ week: isoWeek(day), goal: review.goalDays });
  const sentences = [review.good, review.practice, review.goal];
  const s = sentences[step];
  const last = step === sentences.length - 1;

  const action = review.practice.action;
  const actionDisabled =
    (action === "repertoire" && coach.dueCount === 0) || (action === "play" && coach.lock > 0);

  return (
    <Card
      withBorder
      radius="md"
      p="lg"
      style={{ borderLeft: "4px solid var(--mantine-color-orange-6)" }}
      data-tour="coach-week-review"
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Stack gap={4}>
          <Title order={4}>{t("Coach.Week.Title", { week: review.weekNo })}</Title>
          <Text size="xs" c="dimmed">
            {t(`Coach.Week.Step${step}`)} · {step + 1} / {sentences.length}
          </Text>
        </Stack>
        <ActionIcon
          variant="subtle"
          color="gray"
          onClick={close}
          aria-label={t("Coach.Week.Close")}
        >
          <IconX size={18} />
        </ActionIcon>
      </Group>

      <Group wrap="nowrap" gap="md" mt="md" align="center">
        <Box c="orange" style={{ flexShrink: 0, lineHeight: 0 }}>
          {STEP_ICONS[step]}
        </Box>
        <Text size="lg" aria-live="polite">
          {t(`Coach.Week.${s.key}`, s.vars)}
        </Text>
      </Group>

      <Group justify="flex-end" mt="md" gap="sm">
        {step > 0 && (
          <Button variant="subtle" color="gray" onClick={() => setStep(step - 1)}>
            {t("Coach.Week.Back")}
          </Button>
        )}
        {step === 1 && action && (
          <Button
            variant="light"
            disabled={actionDisabled}
            onClick={() => {
              close();
              coach.actions[action]();
            }}
          >
            {t(`Coach.Week.Action.${action}`)}
          </Button>
        )}
        {last ? (
          <Button onClick={close}>{t("Coach.Week.Done")}</Button>
        ) : (
          <Button onClick={() => setStep(step + 1)}>{t("Coach.Week.Next")}</Button>
        )}
      </Group>
    </Card>
  );
}
