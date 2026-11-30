import { Alert, Button, Loader, Modal, Paper, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconBulb, IconReportSearch } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { checkEngineOptions, findStockfish } from "@/components/coach/coachGame";
import { type Duel, duelPosition } from "@/components/coach/coachDuelState";
import { enginesAtom } from "@/state/atoms";
import { enginePowerAtom, engineOptions } from "@/utils/enginePower";
import { START_FEN } from "./RivalryBoard";
import { type DuelMoment, type DuelReview, duelReview, moveLabel } from "./rivalryStats";
import { SCAN_DEPTH } from "./rivalryTips";

// Rückblicke je Duell, bleiben auf dem Gerät (1.2.50)
const duelReviewsAtom = atomWithStorage<Record<string, DuelReview>>("jbl-rivalry-duel-reviews", {});
const REVIEW_ID = "rivalry_duel_review";
const MAX_STORED = 100;

/**
 * Duell-Rückblick nach einer App-Partie: Stockfish geht die Partie durch und
 * zeigt, wo sie kippte, den teuersten Fehler jeder Seite mit dem besseren Zug
 * und eine Lehre daraus.
 */
export default function DuelReviewButton({
  duel,
  nameOf,
}: {
  duel: Duel;
  nameOf: (uid: string) => string;
}) {
  const { t } = useTranslation();
  const [reviews, setReviews] = useAtom(duelReviewsAtom);
  const engines = useAtomValue(enginesAtom);
  const power = useAtomValue(enginePowerAtom);
  const engine = useMemo(() => findStockfish(engines), [engines]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const review = reviews[duel.id];
  const { sans } = useMemo(() => duelPosition(duel.moves), [duel.moves]);

  async function run() {
    if (!engine) return;
    setBusy(true);
    setError(null);
    try {
      const res = await commands.analyzeGame(
        REVIEW_ID,
        engine.path,
        { t: "Depth", c: SCAN_DEPTH },
        {
          fen: START_FEN,
          moves: duel.moves.slice(0, sans.length),
          annotateNovelties: false,
          referenceDb: null,
          reversed: false,
        },
        checkEngineOptions(engineOptions(engine.settings ?? undefined, power)),
      );
      if (res.status !== "ok") {
        setError(res.error);
        return;
      }
      const next = { ...reviews, [duel.id]: duelReview(sans, res.data) };
      const keys = Object.keys(next);
      if (keys.length > MAX_STORED)
        for (const k of keys.slice(0, keys.length - MAX_STORED)) delete next[k];
      setReviews(next);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const who = (color: "white" | "black") => nameOf(color === "white" ? duel.white : duel.black);

  return (
    <>
      <Button
        size="compact-xs"
        variant={review ? "light" : "default"}
        leftSection={<IconReportSearch size="0.8rem" />}
        disabled={sans.length < 4}
        onClick={() => {
          setOpen(true);
          if (!review && !busy) void run();
        }}
      >
        {t("Rivalry.Review.Button")}
      </Button>
      <Modal
        opened={open}
        onClose={() => {
          setOpen(false);
          if (busy) void commands.cancelAnalysis(REVIEW_ID);
        }}
        title={t("Rivalry.Review.Title", { white: who("white"), black: who("black") })}
        size="lg"
      >
        {!engine ? (
          <Alert color="yellow" icon={<IconAlertCircle size="1rem" />}>
            {t("Rivalry.Coach.Scan.NoEngine")}
          </Alert>
        ) : busy ? (
          <Stack align="center" py="md">
            <Loader />
            <Text size="sm" c="dimmed">
              {t("Rivalry.Review.Running")}
            </Text>
          </Stack>
        ) : error ? (
          <Alert color="red" icon={<IconAlertCircle size="1rem" />}>
            {error}
          </Alert>
        ) : review ? (
          <ReviewBody review={review} who={who} />
        ) : null}
      </Modal>
    </>
  );
}

function ReviewBody({
  review,
  who,
}: {
  review: DuelReview;
  who: (color: "white" | "black") => string;
}) {
  const { t } = useTranslation();
  const moment = (m: DuelMoment) => moveLabel(m.ply, m.played);
  const lesson = review.missed.white ?? review.missed.black ?? review.turning;
  return (
    <Stack>
      <Paper withBorder p="sm">
        <Text fw={600} size="sm">
          {t("Rivalry.Review.Turning")}
        </Text>
        <Text size="sm">
          {review.turning
            ? t("Rivalry.Review.TurningText", {
                name: who(review.turning.color),
                move: moment(review.turning),
                drop: review.turning.drop,
              })
            : t("Rivalry.Review.Clean")}
        </Text>
      </Paper>
      {(["white", "black"] as const).map((color) => {
        const m = review.missed[color];
        return (
          <Paper key={color} withBorder p="sm">
            <Text fw={600} size="sm">
              {t("Rivalry.Review.Missed", { name: who(color) })}
            </Text>
            <Text size="sm">
              {m
                ? m.best
                  ? t("Rivalry.Review.MissedText", {
                      move: moment(m),
                      best: m.best,
                      drop: m.drop,
                    })
                  : t("Rivalry.Review.MissedNoBest", { move: moment(m), drop: m.drop })
                : t("Rivalry.Review.NoMistake")}
            </Text>
          </Paper>
        );
      })}
      {lesson && (
        <Alert icon={<IconBulb size="1rem" />} title={t("Rivalry.Review.Lesson")}>
          {t(`Rivalry.Review.LessonText.${lesson.motif}`, { name: who(lesson.color) })}
        </Alert>
      )}
    </Stack>
  );
}
