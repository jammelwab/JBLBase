import { Box, Button, Group, Paper, ScrollArea, Stack, Text } from "@mantine/core";
import { IconArrowBackUp, IconBulb, IconReport } from "@tabler/icons-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { makeUci } from "chessops";
import { INITIAL_BOARD_FEN } from "chessops/fen";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Outcome } from "@/bindings";
import CoachFigure, { type CoachAnimation, type CoachFigureHandle } from "./CoachFigure";
import {
  pickLine,
  REACTION_ANIMATION,
  REACTION_SIGN,
  readingTime,
  rememberSaid,
  saidRecently,
} from "./coachGame";
import CoachReceipt from "./CoachReceipt";
import classes from "./CoachGamePanel.module.css";
import { celebration, coachCelebrationAtom } from "./CoachCelebration";
import CoachDeepDive from "./CoachDeepDive";
import CoachReport, { type CoachReportData } from "./CoachReport";
import { coachAnalyzeAtom, coachReportOpenAtom } from "./coachReportState";
import AiLabel from "./AiLabel";
import { askCoach, countReactions } from "./coachCloud";
import { DEEP_REACTIONS, motifsFor, type ReportMove, reportMoments } from "./coachDeep";
import { coachIntroAtom } from "./coachIntroState";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import CoachWhy from "./CoachWhy";
import { playCoachTone } from "./coachSound";
import { coachPathEventAtom } from "./coachPath";
import { type CoachMistake, finishCoachGameAtom, type ReceiptLine, XP } from "./coachProgress";
import { coachBonusTrackAtom, DAILY_QUEST_XP } from "./coachRewards";
import type { CoachStrengthId } from "./coachState";
import type { CoachComment } from "./useCoachCommentary";
import type { TreeNode } from "@/utils/treeReducer";
import { addLineToRepertoire } from "@/utils/repertoires";
import {
  addToDiary,
  coachDiaryAtom,
  diaryGame,
  epdOf,
  type RepertoireDeparture,
  repertoireDeparture,
} from "./coachDiary";
import type { CoachPlan } from "./coachPlan";
import { today } from "./coachState";
import {
  coachEggsAtom,
  coachLambruscoDayAtom,
  finishCoachEggsAtom,
  humanKingMate,
  humanKnightPromotion,
  isEnPassant,
  MATE_DRILL_TASKS,
  repertoireToMate,
} from "./coachEggs";
import { BunnyBlast, CoachDog, LambruscoCart, PenaltyTicket } from "./CoachEggArt";
import { coachProfileAtom } from "./coachProfile";
import { useCan } from "@/components/tutorial/tutorialState";

const SIGN_COLOR: Record<string, string> = {
  "!!": "#1baca6",
  "!": "#4f86c6",
  "!?": "#b45fc9",
  "?!": "#d9a514",
  "?": "#e07b24",
  "??": "#cf3a33",
};

// ai: Claude hat den Satz formuliert (kleines „KI“ an der Blase)
type Bubble = { sign: string | null; text: string; key: number; ai?: boolean };
type Say = { anim: CoachAnimation | null; text: string; sign: string | null; ai?: boolean };

// So viele Sätze bleiben im Verlauf
const LOG_MAX = 60;
// So groß steht JBL während der Partie neben seinem Kommentar (1.2.19: 150,
// vorher 96; 1.2.21: 200; 1.2.22: 260). Er ragt oben aus dem Rahmen heraus und steht im
// Vordergrund, das wirkt näher.
const FIGURE_SIZE = 260;
const FIGURE_OVERHANG = 120;

// So lange warten Start und Ende höchstens auf Claude
const EVENT_TIMEOUT_MS = 2500;
// Der Bericht erscheint, wenn JBL die ersten Sätze gesagt hat
const REPORT_DELAY_MS = 6500;

// Wie schlimm ein Fehler ist, um den schlimmsten der Partie zu finden
const SEVERITY: Record<string, number> = { missedMate: 4, blunder: 3, mistake: 2, dubious: 1 };

// JBL neben dem Brett: reagiert auf deine Züge und spricht in einer Sprechblase.
export default function CoachGamePanel({
  comment,
  gameState,
  result,
  humanColor,
  lastPly,
  onTakeBack,
  rootHalfMoves,
  strength,
  takebacks,
  plan,
  root,
  attack = false,
  boss = false,
}: {
  comment: CoachComment | null;
  gameState: "settingUp" | "playing" | "gameOver";
  result: Outcome | undefined;
  humanColor: "white" | "black" | null;
  lastPly: number;
  onTakeBack: (keepPlies: number) => void;
  rootHalfMoves: number;
  // Stärke, mit der diese Partie gestartet wurde
  strength: CoachStrengthId;
  takebacks: number;
  plan: CoachPlan | null;
  root: TreeNode;
  // JBL im Angriffsmodus: Patricia spielt
  attack?: boolean;
  // Boss-Challenge: „Jannick“ spielt
  boss?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const figure = useRef<CoachFigureHandle>(null);
  const account = useAtomValue(cloudAccountAtom);
  const stage = useAtomValue(coachIntroAtom).entry ?? "knows";
  // Bewertete eigene Züge dieser Partie für den Bericht
  const history = useRef<ReportMove[]>([]);
  const opening = useRef<string | null>(null);
  const [report, setReport] = useState<CoachReportData | null>(null);
  const [reportReady, setReportReady] = useState<CoachReportData | null>(null);
  // „Analyse“ gedrückt, bevor der Bericht fertig war: das Fenster wartet
  const [reportPending, setReportPending] = useState(false);
  const reportRequest = useAtomValue(coachReportOpenAtom);
  const seenRequest = useRef(reportRequest);
  const goAnalyze = useSetAtom(coachAnalyzeAtom);
  useEffect(() => {
    if (reportRequest === seenRequest.current) return;
    seenRequest.current = reportRequest;
    if (reportReady) setReport(reportReady);
    else setReportPending(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportRequest]);
  useEffect(() => {
    if (reportPending && reportReady) {
      setReportPending(false);
      setReport(reportReady);
    }
  }, [reportPending, reportReady]);
  const [deep, setDeep] = useState<CoachComment | null>(null);
  // Jede neue Partie oder jedes Ende macht ältere Claude-Antworten ungültig
  const speechGen = useRef(0);
  const recent = useRef<string[]>([]);
  // Alles, was JBL in dieser Partie gesagt hat, zum Nachlesen
  const [log, setLog] = useState<Bubble[]>([]);
  const logView = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const finishGame = useSetAtom(finishCoachGameAtom);
  const pathEvent = useSetAtom(coachPathEventAtom);
  const stats = useRef({ brilliants: 0, goods: 0, blunders: 0 });
  // Eigene Fehler je Halbzug (1.2.34: nach dem Zurücknehmen ersetzt der neue
  // Zug den alten, statt dass ein zurückgenommener Fehler stehen bleibt)
  const mistakes = useRef(new Map<number, { severity: number; mistake: CoachMistake }>());
  const worstMistake = (upToPly: number) => {
    let worst: { severity: number; mistake: CoachMistake } | null = null;
    for (const [ply, m] of [...mistakes.current].sort((a, b) => a[0] - b[0]))
      if (ply <= upToPly && (!worst || m.severity > worst.severity)) worst = m;
    return worst;
  };
  const bonusTrack = useAtomValue(coachBonusTrackAtom);
  const [receipt, setReceipt] = useState<{
    lines: ReceiptLine[];
    lock: number;
  } | null>(null);

  const profile = useAtomValue(coachProfileAtom);
  // Testkonten (Admins, Recht coachTest) lösen keinen Boss aus
  const isAdmin = useCan("coachTest");
  const line = (lineKey: string, extra = "") => {
    const key = pickLine(lineKey, recent.current);
    recent.current = [key, ...recent.current].slice(0, 20);
    return `${t(`Coach.Line.${key}`, { name: profile.name ?? "", interpolation: { escapeValue: false } })}${extra ? ` ${extra}` : ""}`;
  };

  // Easter Eggs während der Partie
  const eggs = useAtomValue(coachEggsAtom);
  const finishEggs = useSetAtom(finishCoachEggsAtom);
  const [lambruscoDay, setLambruscoDay] = useAtom(coachLambruscoDayAtom);
  const lambrusco = useRef(false);
  const [dog, setDog] = useState(false);
  const [cart, setCart] = useState(false);
  const [blast, setBlast] = useState(false);
  const [penalty, setPenalty] = useState(false);
  const checkedPly = useRef(0);

  // Erst die Bewegung, dann der Satz: die Blase kommt 300 ms nach dem Start
  // der Animation und bleibt so lange, wie man zum Lesen braucht. Mehrere
  // Sätze kommen nacheinander, nie zwei auf einmal.
  const speak = (items: Say[], startDelay = 0) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    let at = startDelay;
    for (const item of items) {
      rememberSaid(item.text);
      timers.current.push(
        setTimeout(() => {
          if (item.anim) figure.current?.play(item.anim);
          timers.current.push(
            setTimeout(
              () =>
                setLog((l) =>
                  [
                    ...l,
                    {
                      sign: item.sign,
                      text: item.text,
                      ai: item.ai,
                      key: Date.now() + Math.random(),
                    },
                  ].slice(-LOG_MAX),
                ),
              item.anim ? 300 : 0,
            ),
          );
        }, at),
      );
      at += (item.anim ? 300 : 0) + readingTime(item.text) + 300;
    }
  };

  // Satz zu Start und Ende von Claude, sonst der feste Spruch
  const eventText = async (
    event: "start" | "win" | "loss" | "draw",
    fallback: string,
  ): Promise<{ text: string; ai: boolean }> => {
    if (!account) return { text: fallback, ai: false };
    const answer = await askCoach(
      {
        event,
        stage,
        lang: i18n.language.startsWith("en") ? "en" : "de",
        variant: 1 + Math.floor(Math.random() * 5),
      },
      EVENT_TIMEOUT_MS,
    );
    return answer ? { text: answer, ai: true } : { text: fallback, ai: false };
  };

  const deliver = (anim: CoachAnimation | null, lineKey: string, sign: string | null, extra = "") =>
    speak([{ anim, text: line(lineKey, extra), sign }]);

  // Ältere Sätze stehen neueste zuerst darunter
  useEffect(() => {
    const el = logView.current;
    if (el) el.scrollTo({ top: 0, behavior: "smooth" });
  }, [log]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Zugkommentare
  const setDiary = useSetAtom(coachDiaryAtom);
  // Zeichen der eigenen Züge (Ply -> "?", "??", ...) fürs Tagebuch
  const marks = useRef<Record<number, string>>({});
  const reported = useRef({ own: false, end: false });
  const [departure, setDeparture] = useState<RepertoireDeparture | null>(null);
  const [added, setAdded] = useState<"no" | "busy" | "done" | "failed">("no");

  // Krasse Momente (1.2.20): großer Jubel über dem Fenster
  const setCelebrations = useSetAtom(coachCelebrationAtom);
  const celebrate = (...items: Parameters<typeof celebration>[0][]) =>
    setCelebrations((q) => [...q, ...items.map(celebration)]);
  // Gute Züge in Folge (! oder !!), für die Combo
  const combo = useRef(0);

  const lastComment = useRef(0);
  useEffect(() => {
    if (!comment || comment.id === lastComment.current) return;
    lastComment.current = comment.id;
    if (comment.reaction === "good" || comment.reaction === "brilliant") combo.current++;
    else if (comment.reaction !== "book" && comment.reaction !== "solid") combo.current = 0;
    if (comment.reaction === "brilliant")
      celebrate({
        tier: "big",
        title: t("Coach.Celebrate.Brilliant"),
        subtitle: t("Coach.Celebrate.BrilliantSub", { move: comment.san, xp: XP.brilliant }),
      });
    else if (comment.reaction === "good" && combo.current >= 3)
      celebrate({
        tier: "big",
        title: t("Coach.Celebrate.Combo", { n: combo.current }),
        subtitle: t("Coach.Celebrate.ComboSub"),
      });
    if (comment.opening) opening.current = comment.opening;
    // Ein neuer Zug auf diesem Halbzug (nach dem Zurücknehmen) ersetzt den alten
    delete marks.current[comment.ply];
    mistakes.current.delete(comment.ply);
    const motif = (SEVERITY[comment.reaction] ?? 0) > 0 ? (motifsFor(comment)[0] ?? null) : null;
    history.current = [
      ...history.current.filter((m) => m.ply !== comment.ply),
      {
        reaction: comment.reaction,
        ply: comment.ply,
        san: comment.san,
        best: comment.best,
        sign: REACTION_SIGN[comment.reaction],
        motif: motif?.id ?? null,
        motifText: motif?.text ?? null,
      },
    ];
    if (comment.reaction === "brilliant") {
      stats.current.brilliants++;
      // Aaron: sein Hund kommt und schaut für den Rest der Partie zu
      if (eggs.aaron && !dog) setDog(true);
      // Ben: Lambrusco, höchstens einmal am Tag (+10 % XP)
      if (eggs.ben && !lambrusco.current && lambruscoDay !== today()) {
        lambrusco.current = true;
        setLambruscoDay(today());
        setCart(true);
        timers.current.push(setTimeout(() => setCart(false), 5600));
        speak([
          { anim: "bril", text: line("brilliant"), sign: "!!" },
          { anim: "good", text: line("lambrusco"), sign: null },
        ]);
        marks.current[comment.ply] = "!!";
        return;
      }
    }
    // Theorie und solide Züge: kurzer Kommentar, kein Zeichen, kein Ton
    if (comment.reaction === "book" || comment.reaction === "solid") {
      if (comment.text) {
        speak([
          { anim: REACTION_ANIMATION[comment.reaction], text: comment.text, sign: null, ai: true },
        ]);
        return;
      }
      const extra =
        comment.reaction === "book" && comment.opening
          ? t("Coach.Line.BookName", {
              name: comment.opening,
              interpolation: { escapeValue: false },
            })
          : "";
      deliver(REACTION_ANIMATION[comment.reaction], comment.reaction, null, extra);
      return;
    }
    if (comment.reaction === "good") stats.current.goods++;
    marks.current[comment.ply] = REACTION_SIGN[comment.reaction];
    if (comment.reaction === "blunder" || comment.reaction === "missedMate")
      stats.current.blunders++;
    const severity = SEVERITY[comment.reaction] ?? 0;
    if (severity > 0 && comment.solutions.length > 0)
      mistakes.current.set(comment.ply, {
        severity,
        mistake: {
          fen: comment.fen,
          played: comment.san,
          solutions: comment.solutions,
          before: comment.before,
          line: comment.best && comment.solutions[0] === comment.best ? comment.bestLine : [],
        },
      });
    const sign = REACTION_SIGN[comment.reaction];
    const better =
      comment.best && ["dubious", "mistake", "blunder"].includes(comment.reaction)
        ? t("Coach.Line.Better", { move: comment.best })
        : "";
    if (comment.reaction !== "brilliant")
      playCoachTone(comment.reaction === "missedMate" ? "blunder" : comment.reaction);
    // Claudes Satz, sonst der feste Spruch; auch dann, wenn Claude gerade
    // dasselbe schon gesagt hat
    if (comment.text && !saidRecently(comment.text))
      speak([{ anim: REACTION_ANIMATION[comment.reaction], text: comment.text, sign, ai: true }]);
    else deliver(REACTION_ANIMATION[comment.reaction], comment.reaction, sign, better);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comment]);

  // Eröffnungs-Sparring: JBL sagt sofort, wenn du dein Repertoire verlässt
  // oder es zu Ende ist.
  useEffect(() => {
    if (!plan?.sparring || !plan.index || gameState !== "playing" || !humanColor) return;
    if (!reported.current.own) {
      const d = repertoireDeparture(root, humanColor, plan.index);
      if (d?.kind === "own") {
        reported.current.own = true;
        speak([
          {
            anim: "dub",
            text: line("offBook", t("Coach.Game.Expected", { moves: d.expected.join(", ") })),
            sign: null,
          },
        ]);
        return;
      }
    }
    if (!reported.current.end && !reported.current.own) {
      let n = root;
      while (n.children.length > 0) n = n.children[0];
      const known = plan.index.get(epdOf(n.fen));
      if (n !== root && known && known.length === 0) {
        reported.current.end = true;
        speak([{ anim: "think", text: line("repEnd"), sign: null }]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, plan, gameState]);

  // En passant: JBL macht einen Salto
  useEffect(() => {
    if (gameState !== "playing" || !humanColor) return;
    let prev = root;
    let n = root;
    while (n.children.length > 0) {
      prev = n;
      n = n.children[0];
    }
    if (!n.move || n.halfMoves <= checkedPly.current) return;
    checkedPly.current = n.halfMoves;
    const mover = n.halfMoves % 2 === 1 ? "white" : "black";
    if (mover === humanColor && isEnPassant(prev.fen, makeUci(n.move)))
      speak([{ anim: "salto", text: line("enPassant"), sign: null }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, gameState]);

  const addLine = async () => {
    if (!plan?.repertoire || !departure || departure.kind !== "gap") return;
    setAdded("busy");
    try {
      const r = await addLineToRepertoire(plan.repertoire.file, root, departure.path, {
        withVariations: false,
        label: "JBL Coach",
      });
      setAdded(r.ok ? "done" : "failed");
    } catch {
      setAdded("failed");
    }
  };

  // Start und Ende der Partie
  const lastState = useRef(gameState);
  useEffect(() => {
    const prev = lastState.current;
    lastState.current = gameState;
    if (prev === gameState) return;
    if (gameState === "playing") {
      stats.current = { brilliants: 0, goods: 0, blunders: 0 };
      combo.current = 0;
      mistakes.current.clear();
      marks.current = {};
      reported.current = { own: false, end: false };
      setDeparture(null);
      setAdded("no");
      setReceipt(null);
      setLog([]);
      setDog(false);
      setCart(false);
      setBlast(false);
      setPenalty(false);
      lambrusco.current = false;
      checkedPly.current = 0;
      history.current = [];
      opening.current = null;
      setReport(null);
      setReportReady(null);
      setReportPending(false);
      setDeep(null);
      const gen = ++speechGen.current;
      const rest: Say[] = [
        ...(attack ? [{ anim: "think" as const, text: line("attack"), sign: null }] : []),
        ...(plan?.announce ?? []).map((key) => ({ anim: null, text: line(key), sign: null })),
        ...(bonusTrack ? [{ anim: "bril" as const, text: line("bonusTrack"), sign: null }] : []),
      ];
      if (boss) speak([{ anim: "think", text: line("bossStart"), sign: null }, ...rest]);
      else
        void eventText("start", line("start")).then(({ text, ai }) => {
          if (gen === speechGen.current) speak([{ anim: "hello", text, sign: null, ai }, ...rest]);
        });
    }
    // Eine Partie, die nicht aus der Grundstellung kam, zählt nicht
    if (gameState === "gameOver" && root.fen.split(" ")[0] !== INITIAL_BOARD_FEN) {
      speak([{ anim: "think", text: t("Coach.Game.NotCounted"), sign: null }]);
      return;
    }
    if (gameState === "gameOver" && humanColor && result && result !== "*") {
      const outcome =
        result === "1/2-1/2"
          ? ("draw" as const)
          : (result === "1-0") === (humanColor === "white")
            ? ("win" as const)
            : ("loss" as const);
      // Gewonnen durch Matt: der letzte Zug der Partie setzt matt
      let lastNode = root;
      while (lastNode.children.length > 0) lastNode = lastNode.children[0];
      const mateWin = outcome === "win" && !!lastNode.san?.endsWith("#");
      playCoachTone(outcome);
      setDiary((d) => addToDiary(d, diaryGame(root, humanColor, outcome, marks.current, today())));
      if (plan?.index) setDeparture(repertoireDeparture(root, humanColor, plan.index));
      const worst = worstMistake(lastNode.halfMoves);
      // Zählt für den weiteren Pfad, bevor die Partie den Tag verändert
      pathEvent("game");
      const done = finishGame({
        result: outcome,
        strength,
        takebacks,
        ...stats.current,
        mistake: worst?.mistake ?? null,
        lambrusco: lambrusco.current,
        boss,
        isAdmin,
        mateWin,
      });
      // Die großen Momente der Partie, nacheinander
      const moments: Parameters<typeof celebration>[0][] = [];
      if (mateWin)
        moments.push({
          tier: "big",
          title: t("Coach.Celebrate.Mate"),
          subtitle: t("Coach.Celebrate.Xp", { xp: XP.mate }),
        });
      if (boss && outcome === "win")
        moments.push({
          tier: "mega",
          title: t("Coach.Celebrate.Boss"),
          subtitle: t("Coach.Celebrate.BossSub"),
        });
      if (done.firstWin)
        moments.push({
          tier: "mega",
          title: t("Coach.Celebrate.FirstWin"),
          subtitle: t("Coach.Celebrate.FirstWinSub", {
            strength: t(`Coach.Strength.${strength}`),
            xp: XP.firstWin,
          }),
        });
      if (done.levelAfter > done.levelBefore)
        moments.push({
          tier: "mega",
          title: t("Coach.Celebrate.LevelUp", { level: done.levelAfter }),
          subtitle: t("Coach.Celebrate.Total", { xp: done.total }),
        });
      if (done.newBest && done.estimate)
        moments.push({
          tier: "mega",
          title: t("Coach.Celebrate.NewBest"),
          subtitle: t("Coach.Celebrate.NewBestSub", { elo: done.estimate }),
        });
      for (const trophy of done.trophies)
        moments.push({
          tier: "big",
          title: t("Coach.Celebrate.Trophy"),
          subtitle: t(`Coach.Trophy.${trophy}.Title`),
        });
      // Eigener Timer: speak() räumt timers auf
      if (moments.length > 0) setTimeout(() => celebrate(...moments), 700);
      const egg = finishEggs({
        result: outcome,
        attack,
        brilliants: stats.current.brilliants,
        blunders: stats.current.blunders,
        takebacks,
        missedMate: worst?.severity === SEVERITY.missedMate,
        kingMate: humanKingMate(root, humanColor),
        knightPromotion: humanKnightPromotion(root, humanColor),
        repertoireMate: !!plan?.index && repertoireToMate(root, humanColor, plan.index),
      });
      const lock = egg.penalty ? MATE_DRILL_TASKS : done.lock;
      // Erst die Reaktion, dann der Kassenzettel, danach was neu ist
      const after: Say[] = [];
      if (done.levelAfter > done.levelBefore) {
        after.push({
          anim: "win",
          text: line("levelUp", t("Coach.Game.NewLevel", { level: done.levelAfter })),
          sign: null,
        });
        for (const item of done.newItems)
          after.push({
            anim: null,
            text: t("Coach.Game.NewItem", { item: t(`Coach.Item.${item}`) }),
            sign: null,
          });
      }
      for (const key of egg.lines)
        after.push({
          anim:
            key === "aaronMate"
              ? "facepalm"
              : key === "bassBeatsBunny"
                ? "bril"
                : key === "patriciaLoss"
                  ? "dub"
                  : "good",
          text: line(key),
          sign: null,
        });
      for (const title of egg.titles)
        after.push({
          anim: null,
          text: t("Coach.Game.NewTitle", { title: t(`Coach.Title.${title}`) }),
          sign: null,
        });
      for (const frame of egg.frames)
        after.push({
          anim: null,
          text: t("Coach.Game.NewFrame", { frame: t(`Coach.Frame.${frame}`) }),
          sign: null,
        });
      if (egg.bunnyBlast) {
        timers.current.push(setTimeout(() => setBlast(true), 900));
        timers.current.push(setTimeout(() => setBlast(false), 3400));
      }
      if (egg.penalty) timers.current.push(setTimeout(() => setPenalty(true), 1800));
      for (const trophy of [...done.trophies, ...egg.trophies])
        after.push({
          anim: "good",
          text: t("Coach.Game.Trophy", { trophy: t(`Coach.Trophy.${trophy}.Title`) }),
          sign: null,
        });
      if (done.questDone)
        after.push({
          anim: null,
          text: t("Coach.Game.QuestDone", { xp: DAILY_QUEST_XP }),
          sign: null,
        });
      if (done.newBest && done.estimate)
        after.push({
          anim: "good",
          text: t("Coach.Game.NewBest", { elo: done.estimate }),
          sign: null,
        });
      if (boss)
        after.unshift({
          anim: outcome === "win" ? "win" : "think",
          text: line(outcome === "win" ? "bossWin" : "bossOther"),
          sign: null,
        });
      if (done.bossNext) after.push({ anim: "think", text: line("bossNext"), sign: null });
      if (done.lines.some((l) => l.key === "tired"))
        after.push({ anim: "think", text: line("tired"), sign: null });
      const gen = ++speechGen.current;
      void eventText(outcome, line(outcome)).then(({ text, ai }) => {
        if (gen !== speechGen.current) return;
        speak([{ anim: outcome === "draw" ? null : outcome, text, sign: null, ai }, ...after]);
      });
      timers.current.push(setTimeout(() => setReceipt({ lines: done.lines, lock }), 2400));
      // Der Partiebericht kommt von selbst, wenn JBL fertig gesprochen hat
      const data: CoachReportData = {
        id: Date.now(),
        outcome,
        opening: opening.current,
        counts: countReactions(history.current.map((m) => m.reaction)),
        moments: reportMoments(history.current),
      };
      setReportReady(data);
      timers.current.push(setTimeout(() => setReport(data), REPORT_DELAY_MS));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, result]);

  // Zurücknehmen nach ? oder ??, aber nie nach zugelassenem Matt in 1.
  const latest = log.at(-1) ?? null;
  const older = log.slice(0, -1).reverse();

  const offerTakeBack =
    gameState === "playing" &&
    comment !== null &&
    (comment.reaction === "mistake" || comment.reaction === "blunder") &&
    lastPly - comment.ply <= 1;

  return (
    <Paper
      withBorder
      radius="md"
      p="sm"
      mt={FIGURE_OVERHANG}
      style={{ overflow: "visible", position: "relative" }}
      data-tour="coach-game"
    >
      {/* JBL groß im Vordergrund (1.2.22): die Figur steht auf einer Bühne und
          ragt weit aus dem Rahmen, daneben groß das Zeichen, darunter die
          Sprechblase über die ganze Breite */}
      <Group wrap="nowrap" align="flex-end" gap="md" justify="center">
        <Box
          style={{
            flexShrink: 0,
            lineHeight: 0,
            marginTop: -FIGURE_OVERHANG - 48,
            marginBottom: -28,
            position: "relative",
            zIndex: 2,
            filter: "drop-shadow(0 14px 18px rgba(0, 0, 0, 0.55))",
          }}
        >
          <CoachFigure ref={figure} size={FIGURE_SIZE} title={t("Coach.Card.Title")} />
          {dog && (
            <Box mt={4} ta="center">
              <CoachDog size={64} />
            </Box>
          )}
        </Box>
        {cart && <LambruscoCart />}
        {blast && <BunnyBlast />}
        {latest?.sign && (
          <Text
            key={`sign-${latest.key}`}
            fw={900}
            fz={64}
            lh={1}
            mb="md"
            c={SIGN_COLOR[latest.sign]}
            className={classes.sign}
            style={{ flexShrink: 0, textShadow: "0 4px 14px rgba(0, 0, 0, 0.5)" }}
          >
            {latest.sign}
          </Text>
        )}
      </Group>
      <Box aria-live="polite" mt="sm" style={{ position: "relative", zIndex: 1 }}>
        {latest ? (
          <Paper
            key={latest.key}
            radius="lg"
            p="sm"
            bg="var(--mantine-color-default-hover)"
            className={classes.bubble}
          >
            <Text size="lg" fw={600} lh={1.3}>
              {latest.text}
              {latest.ai && (
                <>
                  {" "}
                  <AiLabel />
                </>
              )}
            </Text>
          </Paper>
        ) : (
          <Text size="md" c="dimmed" ta="center">
            {t("Coach.Game.Watching")}
          </Text>
        )}
      </Box>
      <Box mt="xs">
        {older.length > 0 && (
          <ScrollArea.Autosize mah={120} viewportRef={logView} type="auto" offsetScrollbars>
            <Stack gap={4}>
              {older.map((b) => (
                <Text key={b.key} size="xs" c="dimmed">
                  {b.sign && (
                    <Text span fw={800} mr={6} c={SIGN_COLOR[b.sign]}>
                      {b.sign}
                    </Text>
                  )}
                  {b.text}
                  {b.ai && (
                    <>
                      {" "}
                      <AiLabel />
                    </>
                  )}
                </Text>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        )}
        {gameState !== "settingUp" && comment && DEEP_REACTIONS.includes(comment.reaction) ? (
          <Button
            mt="xs"
            size="xs"
            variant="light"
            color="red"
            leftSection={<IconBulb size={14} />}
            onClick={() => setDeep(comment)}
          >
            {t("Coach.Deep.Button", { move: comment.san, sign: REACTION_SIGN[comment.reaction] })}
          </Button>
        ) : (
          gameState !== "settingUp" && <CoachWhy comment={comment} />
        )}
        {gameState === "gameOver" && reportReady && (
          <Button
            mt="xs"
            ml={6}
            size="xs"
            variant="light"
            color="orange"
            leftSection={<IconReport size={14} />}
            onClick={() => setReport(reportReady)}
          >
            {t("Coach.Report.Open")}
          </Button>
        )}
        {penalty && (
          <Box mt="xs">
            <PenaltyTicket
              title={t("Coach.Egg.TicketTitle")}
              text={t("Coach.Egg.TicketText", { count: MATE_DRILL_TASKS })}
            />
          </Box>
        )}
        {receipt && <CoachReceipt lines={receipt.lines} lock={receipt.lock} />}
        {receipt && departure && (
          <Paper withBorder radius="md" p="xs" mt="xs">
            <Text size="sm">
              {departure.kind === "own"
                ? t("Coach.Game.LeftOwn", {
                    move: departure.played,
                    expected: departure.expected.join(", "),
                  })
                : departure.played
                  ? t("Coach.Game.LeftGap", { move: departure.jbl, reply: departure.played })
                  : t("Coach.Game.LeftGapNoReply", { move: departure.jbl })}
            </Text>
            {departure.kind === "gap" && departure.played && (
              <Button
                mt={6}
                size="xs"
                variant="light"
                color="orange"
                loading={added === "busy"}
                disabled={added === "done"}
                onClick={addLine}
              >
                {added === "done"
                  ? t("Coach.Game.LineAdded")
                  : added === "failed"
                    ? t("Coach.Game.LineFailed")
                    : t("Coach.Game.AddLine")}
              </Button>
            )}
          </Paper>
        )}
        {offerTakeBack && (
          <Button
            mt="xs"
            size="xs"
            variant="light"
            color="orange"
            leftSection={<IconArrowBackUp size={14} />}
            onClick={() => comment && onTakeBack(Math.max(0, comment.ply - 1 - rootHalfMoves))}
          >
            {t("Coach.Game.TakeBack")}
          </Button>
        )}
      </Box>
      <CoachDeepDive comment={deep} onClose={() => setDeep(null)} />
      <CoachReport
        report={report}
        pending={reportPending}
        onClose={() => {
          setReport(null);
          setReportPending(false);
        }}
        onAnalyze={() => {
          setReport(null);
          setReportPending(false);
          goAnalyze((n) => n + 1);
        }}
      />
    </Paper>
  );
}
