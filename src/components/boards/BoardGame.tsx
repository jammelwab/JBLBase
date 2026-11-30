import {
  ActionIcon,
  Box,
  Button,
  Checkbox,
  Divider,
  Group,
  NumberInput,
  Paper,
  Portal,
  ScrollArea,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useToggle } from "@mantine/hooks";
import {
  IconArrowsExchange,
  IconFileText,
  IconPlus,
  IconX,
  IconArrowLeft,
  IconLock,
  IconZoomCheck,
} from "@tabler/icons-react";
import { open } from "@tauri-apps/plugin-dialog";
import type { Piece } from "chessops";
import { makeUci, parseUci } from "chessops";
import { INITIAL_FEN } from "chessops/fen";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { match } from "ts-pattern";
import { useStore } from "zustand";
import type { Annotation } from "@/utils/annotation";
import { coachMoveMarksAtom } from "@/components/coach/coachMoveMarks";
import { coachLockAtom } from "@/components/coach/coachProgress";
import { coachAnalyzeAtom, coachReportOpenAtom } from "@/components/coach/coachReportState";
import type { Outcome } from "@/bindings";
import {
  commands,
  type EngineLog,
  events,
  type GameConfig,
  type GameResult,
  type PlayerConfig,
} from "@/bindings";
import type { ChessgroundRef } from "@/chessground/Chessground";
import {
  activeTabAtom,
  coachCoordinatesAtom,
  enginesAtom,
  flipBoardAfterMoveAtom,
  currentGameIdAtom,
  currentGameStateAtom,
  currentPlayersAtom,
  gameInputColorAtom,
  gameOpeningBookEnabledAtom,
  gameOpeningBookMaxPlyAtom,
  gameOpeningBookPathAtom,
  gamePlayer1SettingsAtom,
  gamePlayer2SettingsAtom,
  gameSameTimeControlAtom,
  tabsAtom,
} from "@/state/atoms";
import { positionFromFen } from "@/utils/chessops";
import type { GameHeaders } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import EngineLogsView from "../common/EngineLogsView";
import FileInput from "../common/FileInput";
import GameInfo from "../common/GameInfo";
import GameNotation from "../common/GameNotation";
import MoveControls from "../common/MoveControls";
import { TreeStateContext } from "../common/TreeStateContext";
import Board from "./Board";
import BoardControls from "./BoardControls";
import EditingCard from "./EditingCard";
import { OpponentForm, type OpponentSettings } from "./OpponentForm";
import CoachGameSetup from "@/components/coach/CoachGameSetup";
import CoachGamePanel from "@/components/coach/CoachGamePanel";
import {
  findStockfish,
  jblEngineSetup,
  jblEngineSettings,
  jblRandomMoveChance,
  REACTION_SIGN,
} from "@/components/coach/coachGame";
import {
  BOSS_ELO,
  BOSS_NAME,
  bossEngineSetup,
  coachBossAtom,
  coachBossBookAtom,
} from "@/components/coach/coachBoss";
import {
  ATTACK_LEVEL,
  coachAttackAtom,
  findPatricia,
  patriciaEngineSetup,
} from "@/components/coach/coachEggs";
import {
  COACH_STRENGTHS,
  coachNewGameAtom,
  coachStrengthAtom,
  coachXpAtom,
  levelProgress,
} from "@/components/coach/coachState";
import { useCoachCommentary } from "@/components/coach/useCoachCommentary";
import { rivalBotAtom } from "@/components/rivalry/rivalryBot";
import { coachDiaryAtom } from "@/components/coach/coachDiary";
import { type CoachPlan, coachSparringAtom, prepareCoachGame } from "@/components/coach/coachPlan";

// So lange hält die Partie JBLs Antwortzug höchstens zurück, bis der
// Kommentar zu deinem Zug fertig ist.
const COACH_WAIT_MAX_MS = 7500;
// So lange „denkt“ JBL mindestens über seinen Zug nach (zufällig dazwischen)
const COACH_THINK_MIN_MS = 1500;
const COACH_THINK_MAX_MS = 3500;
const coachThinkTime = () =>
  COACH_THINK_MIN_MS + Math.random() * (COACH_THINK_MAX_MS - COACH_THINK_MIN_MS);

function gameResultToOutcome(result: GameResult): Outcome {
  if (result.type === "whiteWins") return "1-0";
  if (result.type === "blackWins") return "0-1";
  return "1/2-1/2";
}

type BackendMove = { uci: string; clock: number | null };

function mapBackendMoves(moves: { uci: string; clock: bigint | null }[]): BackendMove[] {
  return moves.map((m) => ({
    uci: m.uci,
    clock: m.clock !== null ? Number(m.clock) : null,
  }));
}

function BoardGame() {
  const { t } = useTranslation();
  const activeTab = useAtomValue(activeTabAtom);
  const coachLock = useAtomValue(coachLockAtom);

  const [editingMode, toggleEditingMode] = useToggle();
  const [selectedPiece, setSelectedPiece] = useState<Piece | null>(null);

  const [inputColor, setInputColor] = useAtom(gameInputColorAtom);
  function cycleColor() {
    setInputColor((prev) =>
      match(prev)
        .with("white", () => "black" as const)
        .with("black", () => "random" as const)
        .with("random", () => "white" as const)
        .exhaustive(),
    );
  }

  const [player1Settings, setPlayer1Settings] = useAtom(gamePlayer1SettingsAtom);
  const [player2Settings, setPlayer2Settings] = useAtom(gamePlayer2SettingsAtom);

  // Partie gegen JBL: Gegner und Stärke kommen vom Coach, nicht aus dem Formular.
  const allTabs = useAtomValue(tabsAtom);
  const isCoachGame = allTabs.find((x) => x.value === activeTab)?.coach === true;
  const coachCoordinates = useAtomValue(coachCoordinatesAtom);
  const coachStrength = useAtomValue(coachStrengthAtom);
  // Stärke und Rücknahmen der laufenden Coach-Partie (für den Kassenzettel)
  const [coachGameStrength, setCoachGameStrength] = useState(coachStrength);
  const [coachTakebacks, setCoachTakebacks] = useState(0);
  // Zugbuch, Sparring und Repertoire der laufenden Coach-Partie
  const [coachPlan, setCoachPlan] = useState<CoachPlan | null>(null);
  const coachDiary = useAtomValue(coachDiaryAtom);
  const coachSparring = useAtomValue(coachSparringAtom);
  const allEngines = useAtomValue(enginesAtom);
  const stockfish = findStockfish(allEngines);
  // Angriffsmodus: ab Level 5 spielt Patricia statt Stockfish
  const patricia = findPatricia(allEngines);
  const coachAttack = useAtomValue(coachAttackAtom);
  const coachLevel = levelProgress(useAtomValue(coachXpAtom)).level;
  const attackNow = coachAttack && coachLevel >= ATTACK_LEVEL && patricia !== null;
  const [coachGameAttack, setCoachGameAttack] = useState(false);
  // Boss-Challenge: statt JBL spielt „Jannick“
  const bossPending = useAtomValue(coachBossAtom).pending;
  const bossBook = useAtomValue(coachBossBookAtom);
  const [coachGameBoss, setCoachGameBoss] = useState(false);
  // Gegner-Bot aus der Rivalität (1.2.51): spielt die nächste Coach-Partie
  const [rivalBot, setRivalBot] = useAtom(rivalBotAtom);

  function getPlayers() {
    let isPlayer1White = inputColor === "white";

    if (inputColor === "random") {
      isPlayer1White = Math.random() > 0.5;
    }

    if (isCoachGame && stockfish && rivalBot) {
      const human: OpponentSettings = { type: "human", name: t("Coach.Game.You") };
      const names = new Set([...rivalBot.options.map((o) => o.name), "MultiPV", "Skill Level"]);
      const bot: OpponentSettings = {
        type: "engine",
        engine: {
          ...stockfish,
          name: t("Rivalry.Bot.EngineName", { name: rivalBot.name }),
          elo: rivalBot.elo,
        },
        go: rivalBot.go,
        engineSettings: [
          ...(stockfish.settings ?? []).filter(
            (s) => !names.has(s.name) && s.name !== "UCI_LimitStrength" && s.name !== "UCI_Elo",
          ),
          ...rivalBot.options,
        ],
      };
      return isPlayer1White ? { white: human, black: bot } : { white: bot, black: human };
    }

    if (isCoachGame && stockfish) {
      const human: OpponentSettings = { type: "human", name: t("Coach.Game.You") };
      const elo = COACH_STRENGTHS.find((s) => s.id === coachStrength)?.elo ?? null;
      const jbl: OpponentSettings = bossPending
        ? {
            type: "engine",
            engine: { ...stockfish, name: BOSS_NAME, elo: BOSS_ELO },
            go: bossEngineSetup().go,
            engineSettings: [
              ...(stockfish.settings ?? []).filter(
                (s) => !["UCI_LimitStrength", "UCI_Elo", "Skill Level", "MultiPV"].includes(s.name),
              ),
              ...bossEngineSetup().options,
            ],
          }
        : attackNow && patricia
          ? {
              type: "engine",
              engine: { ...patricia, name: "JBL", elo },
              go: patriciaEngineSetup(coachStrength).go,
              engineSettings: [
                ...(patricia.settings ?? []).filter(
                  (s) => s.name !== "Skill_Level" && s.name !== "MultiPV",
                ),
                ...patriciaEngineSetup(coachStrength).options,
              ],
            }
          : {
              type: "engine",
              engine: { ...stockfish, name: "JBL", elo },
              go: jblEngineSetup(coachStrength).go,
              engineSettings: jblEngineSettings(stockfish, coachStrength),
            };
      return isPlayer1White ? { white: human, black: jbl } : { white: jbl, black: human };
    }

    return {
      white: isPlayer1White ? player1Settings : player2Settings,
      black: isPlayer1White ? player2Settings : player1Settings,
    };
  }

  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const headers = useStore(store, (s) => s.headers);
  const setFen = useStore(store, (s) => s.setFen);
  const setHeaders = useStore(store, (s) => s.setHeaders);
  const setResult = useStore(store, (s) => s.setResult);
  const appendMove = useStore(store, (s) => s.appendMove);
  const resetTree = useStore(store, (s) => s.reset);

  const [, setTabs] = useAtom(tabsAtom);
  const autoFlipBoard = useAtomValue(flipBoardAfterMoveAtom);

  const boardRef = useRef(null);
  const cgRef = useRef<ChessgroundRef>(null);
  const [gameState, setGameState] = useAtom(currentGameStateAtom);
  const [players, setPlayers] = useAtom(currentPlayersAtom);

  const [whiteTime, setWhiteTime] = useState<number | null>(null);
  const [blackTime, setBlackTime] = useState<number | null>(null);
  const [gameId, setGameId] = useAtom(currentGameIdAtom);

  const [logsOpened, toggleLogsOpened] = useToggle();
  const [logsColor, setLogsColor] = useState<"white" | "black">("white");
  const [engineLogs, setEngineLogs] = useState<EngineLog[]>([]);
  const [openingBookPath, setOpeningBookPath] = useAtom(gameOpeningBookPathAtom);
  const [openingBookEnabled, setOpeningBookEnabled] = useAtom(gameOpeningBookEnabledAtom);
  const [openingBookMaxPly, setOpeningBookMaxPly] = useAtom(gameOpeningBookMaxPlyAtom);

  const hasEngine = players.white.type === "engine" || players.black.type === "engine";

  const isPlayerVsEngine =
    (players.white.type === "human" && players.black.type === "engine") ||
    (players.black.type === "human" && players.white.type === "engine");

  const isHumanVsHuman = players.white.type === "human" && players.black.type === "human";

  const coachHumanColor = isCoachGame
    ? players.white.type === "human"
      ? ("white" as const)
      : players.black.type === "human"
        ? ("black" as const)
        : null
    : null;
  const {
    comment: coachComment,
    enabled: coachCommenting,
    signs: coachSigns,
  } = useCoachCommentary(root, coachHumanColor, isCoachGame && gameState === "playing");
  // Das Zeichen des Coaches (!!, ?, ...) steht auch in der Zugliste, Theorie
  // und solide Züge werden dort eingefärbt.
  const setAnnotationAt = useStore(store, (s) => s.setAnnotationAt);
  const setCoachMarks = useSetAtom(coachMoveMarksAtom);
  useEffect(() => {
    if (!coachComment) return;
    const r = coachComment.reaction;
    if (r === "book" || r === "solid") setCoachMarks((m) => ({ ...m, [coachComment.fenAfter]: r }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachComment?.id]);
  // Zeichen für beide Seiten (!!, !, !?, ?!, ?, ??, N, □) an die Züge schreiben
  useEffect(() => {
    let n = root;
    const path: number[] = [];
    while (n.children.length > 0) {
      n = n.children[0];
      path.push(0);
      const sign = coachSigns[n.fen];
      if (sign && !n.annotations.includes(sign as Annotation))
        setAnnotationAt([...path], sign as Annotation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachSigns]);
  const lastPly = useMemo(() => {
    let n = root;
    while (n.children.length > 0) n = n.children[0];
    return n.halfMoves;
  }, [root]);
  // Matt in 1 zugelassen: kein Zurücknehmen, JBL spielt es aus.
  const takeBackBlocked =
    isCoachGame && coachComment?.reaction === "missedMate" && lastPly - coachComment.ply <= 1;

  const fetchEngineLogs = useCallback(async () => {
    if (!gameId || !hasEngine) return;
    let color = logsColor;
    if (players.white.type === "human" && players.black.type === "engine") {
      color = "black";
    } else if (players.black.type === "human" && players.white.type === "engine") {
      color = "white";
    }
    const result = await commands.getGameEngineLogs(gameId, color);
    if (result.status === "ok") {
      setEngineLogs(result.data);
    }
  }, [gameId, logsColor, hasEngine, players.white.type, players.black.type]);

  useEffect(() => {
    if (logsOpened) {
      fetchEngineLogs();
    }
  }, [logsOpened, fetchEngineLogs]);

  const syncTreeWithMoves = useCallback(
    (backendMoves: BackendMove[]) => {
      const treeMoves: string[] = [];
      let node = root;
      while (node.children.length > 0) {
        node = node.children[0];
        if (node.move) {
          treeMoves.push(makeUci(node.move));
        }
      }

      let needsReset = false;
      for (let i = 0; i < treeMoves.length; i++) {
        if (i >= backendMoves.length || treeMoves[i] !== backendMoves[i].uci) {
          needsReset = true;
          break;
        }
      }

      if (needsReset) {
        setFen(root.fen);
        for (const move of backendMoves) {
          const parsed = parseUci(move.uci);
          if (parsed) {
            appendMove({
              payload: parsed,
              clock: move.clock !== null ? Number(move.clock) : undefined,
            });
          }
        }
        return true;
      }

      if (backendMoves.length > treeMoves.length) {
        for (let i = treeMoves.length; i < backendMoves.length; i++) {
          const move = backendMoves[i];
          const parsed = parseUci(move.uci);
          if (parsed) {
            appendMove({
              payload: parsed,
              clock: move.clock !== null ? Number(move.clock) : undefined,
            });
          }
        }
        return true;
      }

      return false;
    },
    [root, setFen, appendMove],
  );

  // Nach der Partie zurück zur Coach-Übersicht (im selben Tab)
  function backToCoach() {
    setTabs((prev) =>
      prev.map((tab) =>
        tab.value === activeTab
          ? { ...tab, type: "coach", name: t("Coach.Card.Title"), coach: undefined }
          : tab,
      ),
    );
  }

  const openCoachReport = useSetAtom(coachReportOpenAtom);
  const coachAnalyze = useAtomValue(coachAnalyzeAtom);
  const seenAnalyze = useRef(coachAnalyze);
  useEffect(() => {
    if (coachAnalyze === seenAnalyze.current) return;
    seenAnalyze.current = coachAnalyze;
    if (isCoachGame) changeToAnalysisMode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachAnalyze]);

  function changeToAnalysisMode() {
    setTabs((prev) =>
      prev.map((tab) => (tab.value === activeTab ? { ...tab, type: "analysis" } : tab)),
    );
  }

  // „Gegen JBL spielen“: immer eine neue Partie, auch wenn im Tab noch eine
  // alte Partie oder ein Puzzle steht
  const [coachNewGame, setCoachNewGame] = useAtom(coachNewGameAtom);
  useEffect(() => {
    if (!isCoachGame || coachNewGame !== activeTab) return;
    setCoachNewGame(null);
    if (gameId && gameState === "playing") commands.abortGame(gameId).catch(() => {});
    void handleNewGame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCoachGame, coachNewGame, activeTab]);

  // Vor der Partie gegen JBL zeigt das Brett die Grundstellung, nicht das,
  // was vorher im Tab stand
  useEffect(() => {
    if (!isCoachGame || gameState !== "settingUp") return;
    if (root.fen !== INITIAL_FEN || root.children.length > 0) resetTree();
  }, [isCoachGame, gameState, root, resetTree]);

  const [pos, error] = useMemo(() => {
    let node = root;
    while (node.children.length > 0) {
      node = node.children[0];
    }
    return positionFromFen(node.fen);
  }, [root]);

  useEffect(() => {
    if (gameState !== "playing" || !isHumanVsHuman || !autoFlipBoard || !pos) return;

    const { headers, setHeaders } = store.getState();
    if (headers.orientation !== pos.turn) {
      setHeaders({ ...headers, orientation: pos.turn });
    }
  }, [gameState, isHumanVsHuman, autoFlipBoard, pos, headers.orientation, store]);

  function toPlayerConfig(settings: OpponentSettings): PlayerConfig {
    if (settings.type === "human") {
      return {
        type: "human",
        name: settings.name ?? "Player",
      };
    }
    return {
      type: "engine",
      name: settings.engine?.name ?? "Engine",
      path: settings.engine?.path ?? "",
      options: (settings.engineSettings ?? settings.engine?.settings ?? [])
        .filter((s) => s.name !== "MultiPV")
        .map((s) => ({
          name: s.name,
          value: s.value?.toString() ?? "",
        })),
      go: settings.timeControl ? null : settings.go,
    };
  }

  function getTreeMoves(): string[] {
    const moves: string[] = [];
    let node = root;
    while (node.children.length > 0) {
      node = node.children[0];
      if (node.move) {
        moves.push(makeUci(node.move));
      }
    }
    return moves;
  }

  async function startGame() {
    const playerSettings = getPlayers();
    // Der Bot gilt nur für diese eine Partie
    const bot = isCoachGame && stockfish ? rivalBot : null;
    if (bot) setRivalBot(null);
    const boss = isCoachGame && bossPending && !bot;
    setCoachGameStrength(bot ? bot.strength : boss ? "fairlyHard" : coachStrength);
    setCoachGameAttack(isCoachGame && attackNow && !boss && !bot);
    setCoachGameBoss(boss);
    setCoachTakebacks(0);
    setPlayers(playerSettings);

    const boardOrientation =
      playerSettings.black.type === "human" && playerSettings.white.type === "engine"
        ? "black"
        : "white";

    const newGameId = `${activeTab}-game`;
    setGameId(newGameId);

    // Gegen JBL immer aus der Grundstellung, ohne Züge aus dem Tab davor
    // (z. B. einem Puzzle im selben Tab)
    const initialMoves = isCoachGame ? [] : getTreeMoves();

    let plan: CoachPlan | null = null;
    if (isCoachGame) {
      const humanColor = playerSettings.white.type === "human" ? "white" : "black";
      // Gegen den Bot: das eigene Repertoire wie sonst, das Buch aber vom Rivalen
      plan = bot
        ? {
            ...(await prepareCoachGame(humanColor, [], false)),
            book: bot.book,
            announce: [],
            sparring: false,
          }
        : boss
          ? { book: bossBook, announce: [], sparring: false, repertoire: null, index: null }
          : await prepareCoachGame(humanColor, coachDiary, coachSparring);
    }
    setCoachPlan(plan);

    const config: GameConfig = {
      white: toPlayerConfig(playerSettings.white),
      black: toPlayerConfig(playerSettings.black),
      whiteTimeControl: playerSettings.white.timeControl
        ? {
            initialTime: playerSettings.white.timeControl.seconds,
            increment: playerSettings.white.timeControl.increment ?? 0,
          }
        : null,
      blackTimeControl: playerSettings.black.timeControl
        ? {
            initialTime: playerSettings.black.timeControl.seconds,
            increment: playerSettings.black.timeControl.increment ?? 0,
          }
        : null,
      initialFen: isCoachGame || root.fen === INITIAL_FEN ? null : root.fen,
      initialMoves,
      openingBook:
        !isCoachGame && openingBookEnabled && openingBookPath
          ? { path: openingBookPath, maxPly: Math.max(1, openingBookMaxPly) }
          : null,
      moveBook: plan?.book ?? [],
      // Die leichten Stufen machen echte Anfängerfehler (nicht der Boss)
      randomMoveChance: bot
        ? bot.randomMoveChance || null
        : isCoachGame && !boss
          ? jblRandomMoveChance(coachStrength)
          : null,
    } as GameConfig;

    try {
      const result = await commands.startGame(newGameId, config);
      const state = unwrap(result);

      setWhiteTime(state.whiteTime !== null ? Number(state.whiteTime) : null);
      setBlackTime(state.blackTime !== null ? Number(state.blackTime) : null);

      setGameState("playing");

      setFen(state.initialFen);
      for (const move of mapBackendMoves(state.moves)) {
        const parsed = parseUci(move.uci);
        if (parsed) {
          appendMove({
            payload: parsed,
            clock: move.clock ?? undefined,
          });
        }
      }

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ".");
      const timeStr = now.toISOString().slice(11, 19);

      const whiteIsEngine = playerSettings.white.type === "engine";
      const blackIsEngine = playerSettings.black.type === "engine";
      let eventStr = "Casual Game";
      if (whiteIsEngine && blackIsEngine) {
        eventStr = "Engine Match";
      } else if (whiteIsEngine || blackIsEngine) {
        eventStr = "Player vs Engine";
      } else {
        eventStr = "Player Match";
      }

      const formatTimeControl = (settings: OpponentSettings): string => {
        if (!settings.timeControl) return "-";
        const seconds = settings.timeControl.seconds / 1000;
        const increment = (settings.timeControl.increment ?? 0) / 1000;
        return increment ? `${seconds}+${increment}` : `${seconds}`;
      };

      const whiteTimeControl = formatTimeControl(playerSettings.white);
      const blackTimeControl = formatTimeControl(playerSettings.black);
      const sameTimeControl = whiteTimeControl === blackTimeControl;

      const newHeaders: Partial<GameHeaders> = {
        white: state.whitePlayer,
        black: state.blackPlayer,
        event: eventStr,
        site: "JBLBase",
        date: dateStr,
        time: timeStr,
        time_control: undefined,
        orientation: boardOrientation,
      };

      if (sameTimeControl) {
        if (whiteTimeControl !== "-") {
          newHeaders.time_control = whiteTimeControl;
        }
      } else {
        newHeaders.white_time_control = whiteTimeControl;
        newHeaders.black_time_control = blackTimeControl;
      }

      if (playerSettings.white.type === "engine") {
        newHeaders.white_elo = playerSettings.white.engine?.elo ?? undefined;
      }

      if (playerSettings.black.type === "engine") {
        newHeaders.black_elo = playerSettings.black.engine?.elo ?? undefined;
      }

      setHeaders({
        ...headers,
        ...newHeaders,
        fen: state.initialFen,
      });

      setTabs((prev) =>
        prev.map((tab) =>
          tab.value === activeTab
            ? { ...tab, name: `${state.whitePlayer} vs. ${state.blackPlayer}` }
            : tab,
        ),
      );
    } catch (err) {
      console.error("Failed to start game:", err);
    }
  }

  const handleHumanMove = useCallback(
    async (uci: string) => {
      if (!gameId || gameState !== "playing") return;
      try {
        await commands.makeGameMove(gameId, uci);
      } catch (err) {
        console.error("Failed to make move:", err);
      }
    },
    [gameId, gameState],
  );

  const pendingMovesRef = useRef<{ uci: string; clock: number | null }[] | null>(null);
  const pendingTimesRef = useRef<{
    white: number | null;
    black: number | null;
  } | null>(null);
  const throttleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const THROTTLE_MS = 150;

  const syncTreeWithMovesRef = useRef(syncTreeWithMoves);
  syncTreeWithMovesRef.current = syncTreeWithMoves;

  // JBL Coach: JBLs Antwortzug erscheint erst, wenn Bewertung und Kommentar
  // zu deinem Zug fertig sind (höchstens COACH_WAIT_MAX_MS), damit alles
  // zusammen kommt.
  const coachGateRef = useRef({
    enabled: false,
    human: null as "white" | "black" | null,
    commented: 0,
    rootHalf: 0,
  });
  coachGateRef.current = {
    enabled: coachCommenting,
    human: coachHumanColor,
    commented: coachComment?.ply ?? 0,
    rootHalf: root.halfMoves,
  };
  const coachWaitRef = useRef(0);
  const coachThinkRef = useRef({ ply: -1, until: 0 });
  const applyRef = useRef<() => void>(() => {});

  const applyPendingUpdates = useCallback(() => {
    const gate = coachGateRef.current;
    if (pendingMovesRef.current && gate.enabled && gate.human) {
      const plies = gate.rootHalf + pendingMovesRef.current.length;
      const humanLast = (plies % 2 === 1) === (gate.human === "white");
      const lastHuman = humanLast ? plies : plies - 1;
      if (!humanLast && lastHuman > gate.rootHalf) {
        const now = Date.now();
        if (!coachWaitRef.current) coachWaitRef.current = now;
        // JBL „denkt“ sichtbar nach, statt sofort zu ziehen
        if (coachThinkRef.current.ply !== plies)
          coachThinkRef.current = { ply: plies, until: now + coachThinkTime() };
        const waitComment =
          lastHuman > gate.commented && now - coachWaitRef.current < COACH_WAIT_MAX_MS;
        if (waitComment || now < coachThinkRef.current.until) {
          throttleTimerRef.current = setTimeout(() => applyRef.current(), 100);
          return;
        }
      }
      coachWaitRef.current = 0;
    }
    if (pendingMovesRef.current) {
      syncTreeWithMovesRef.current(pendingMovesRef.current);
      pendingMovesRef.current = null;
    }
    if (pendingTimesRef.current) {
      setWhiteTime(pendingTimesRef.current.white);
      setBlackTime(pendingTimesRef.current.black);
      pendingTimesRef.current = null;
    }
    throttleTimerRef.current = null;

    setTimeout(() => {
      cgRef.current?.playPremove();
    }, 0);
  }, []);
  applyRef.current = applyPendingUpdates;

  const scheduleUpdate = useCallback(() => {
    if (!throttleTimerRef.current) {
      throttleTimerRef.current = setTimeout(applyPendingUpdates, THROTTLE_MS);
    }
  }, [applyPendingUpdates]);

  const onTakeBack = useCallback(
    async (keepPlies: number | null = null) => {
      if (!gameId || gameState !== "playing") return;
      try {
        unwrap(await commands.takeBackGameMove(gameId, keepPlies));
        setCoachTakebacks((n) => n + 1);
      } catch {
        // unwrap already logged the error and showed a notification
      }
    },
    [gameId, gameState],
  );

  useEffect(() => {
    if (gameState !== "playing" || !gameId) return;

    const currentGameId = gameId;

    const unlistenMove = events.gameMoveEvent.listen(({ payload }) => {
      if (payload.gameId !== currentGameId) return;

      pendingMovesRef.current = mapBackendMoves(payload.moves);
      pendingTimesRef.current = {
        white: payload.whiteTime !== null ? Number(payload.whiteTime) : null,
        black: payload.blackTime !== null ? Number(payload.blackTime) : null,
      };
      scheduleUpdate();
    });

    const unlistenClock = events.clockUpdateEvent.listen(({ payload }) => {
      if (payload.gameId !== currentGameId) return;
      setWhiteTime(payload.whiteTime !== null ? Number(payload.whiteTime) : null);
      setBlackTime(payload.blackTime !== null ? Number(payload.blackTime) : null);
    });

    const unlistenGameOver = events.gameOverEvent.listen(({ payload }) => {
      if (payload.gameId !== currentGameId) return;

      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      pendingMovesRef.current = null;
      pendingTimesRef.current = null;

      syncTreeWithMovesRef.current(mapBackendMoves(payload.moves));

      setGameState("gameOver");
      setResult(gameResultToOutcome(payload.result));
    });

    return () => {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      unlistenMove.then((f) => f());
      unlistenClock.then((f) => f());
      unlistenGameOver.then((f) => f());
    };
  }, [gameId, gameState, scheduleUpdate, setGameState, setResult]);

  useEffect(() => {
    if (gameState === "playing" && gameId) {
      commands.getGameState(gameId).then((result) => {
        if (result.status === "ok") {
          const state = result.data;

          syncTreeWithMovesRef.current(mapBackendMoves(state.moves));

          setWhiteTime(state.whiteTime !== null ? Number(state.whiteTime) : null);
          setBlackTime(state.blackTime !== null ? Number(state.blackTime) : null);

          if (state.status !== "playing") {
            setGameState("gameOver");
            if (typeof state.status === "object" && "finished" in state.status) {
              setResult(gameResultToOutcome(state.status.finished.result));
            }
          }
        }
      });
    }
  }, [gameId, gameState, setGameState, setResult]);

  const movable = useMemo(() => {
    if (players.white.type === "human" && players.black.type === "human") {
      return "turn";
    }
    if (players.white.type === "human") {
      return "white";
    }
    if (players.black.type === "human") {
      return "black";
    }
    return "none";
  }, [players]);

  const [sameTimeControl, setSameTimeControl] = useAtom(gameSameTimeControlAtom);

  const onePlayerIsEngine = players.white.type !== players.black.type;
  const isEngineVsEngine = players.white.type === "engine" && players.black.type === "engine";

  function getResignationLosingColor(): "white" | "black" {
    if (isPlayerVsEngine) {
      return players.white.type === "human" ? "white" : "black";
    }
    return pos?.turn === "white" ? "white" : "black";
  }

  async function handleAbort() {
    if (!gameId) return;
    await commands.abortGame(gameId);
    setGameState("gameOver");
    setResult("*");
  }

  async function handleResign() {
    if (!gameId) return;
    const losingColor = getResignationLosingColor();
    await commands.resignGame(gameId, losingColor);
  }

  async function handleNewGame() {
    setGameId(null);
    setGameState("settingUp");
    setWhiteTime(null);
    setBlackTime(null);
    resetTree();
  }

  async function handleSelectOpeningBook() {
    const selected = await open({
      multiple: false,
      filters: [
        {
          name: "Opening Book",
          extensions: ["pgn", "epd", "bin", "zip"],
        },
      ],
    });

    if (typeof selected === "string") {
      setOpeningBookPath(selected);
    }
  }

  return (
    <>
      <Portal target="#left" style={{ height: "100%" }}>
        <Board
          editingMode={gameState === "settingUp" && editingMode}
          viewOnly={gameState !== "playing" && !editingMode}
          disableVariations
          boardRef={boardRef}
          movable={gameState === "settingUp" && editingMode ? "none" : movable}
          whiteTime={gameState === "playing" ? (whiteTime ?? undefined) : undefined}
          blackTime={gameState === "playing" ? (blackTime ?? undefined) : undefined}
          onMove={handleHumanMove}
          selectedPiece={selectedPiece}
          cgRef={cgRef}
          enablePremoves={isPlayerVsEngine && gameState === "playing"}
          coordinates={isCoachGame ? coachCoordinates : undefined}
        />
      </Portal>
      <Portal target="#topRight" style={{ height: "100%", overflow: "hidden" }}>
        <Paper withBorder shadow="sm" p="md" h="100%">
          {logsOpened ? (
            <EngineLogsView
              logs={engineLogs}
              onRefresh={fetchEngineLogs}
              additionalControls={
                <>
                  {players.white.type === "engine" && players.black.type === "engine" ? (
                    <SegmentedControl
                      value={logsColor}
                      onChange={(value) => setLogsColor(value as "white" | "black")}
                      data={[
                        { value: "white", label: "White" },
                        { value: "black", label: "Black" },
                      ]}
                    />
                  ) : (
                    <div />
                  )}
                  <ActionIcon flex={0} onClick={() => toggleLogsOpened()}>
                    <IconX size="1.2rem" />
                  </ActionIcon>
                </>
              }
            />
          ) : (
            <>
              {gameState === "settingUp" && isCoachGame && (
                <CoachGameSetup
                  hasEngine={stockfish !== null}
                  hasPatricia={patricia !== null}
                  boss={bossPending && !rivalBot}
                  rivalBot={rivalBot ? { name: rivalBot.name, elo: rivalBot.elo } : null}
                  onCancelRivalBot={() => setRivalBot(null)}
                  canStart={error === null}
                  onStart={startGame}
                />
              )}
              {gameState === "settingUp" && !isCoachGame && (
                <Stack h="100%" gap={0}>
                  <ScrollArea style={{ flex: 1 }} offsetScrollbars>
                    <Stack>
                      <Group>
                        <Text flex={1} ta="center" fz="lg" fw="bold">
                          {match(inputColor)
                            .with("white", () => "White")
                            .with("random", () => "Random")
                            .with("black", () => "Black")
                            .exhaustive()}
                        </Text>
                        <ActionIcon onClick={cycleColor}>
                          <IconArrowsExchange />
                        </ActionIcon>
                        <Text flex={1} ta="center" fz="lg" fw="bold">
                          {match(inputColor)
                            .with("white", () => "Black")
                            .with("random", () => "Random")
                            .with("black", () => "White")
                            .exhaustive()}
                        </Text>
                      </Group>
                      <Box flex={1}>
                        <Group style={{ alignItems: "start" }}>
                          <OpponentForm
                            sameTimeControl={sameTimeControl}
                            opponent={player1Settings}
                            setOpponent={setPlayer1Settings}
                            setOtherOpponent={setPlayer2Settings}
                          />
                          <Divider orientation="vertical" />
                          <OpponentForm
                            sameTimeControl={sameTimeControl}
                            opponent={player2Settings}
                            setOpponent={setPlayer2Settings}
                            setOtherOpponent={setPlayer1Settings}
                          />
                        </Group>
                      </Box>

                      <Paper withBorder p="sm">
                        <Stack>
                          <Checkbox
                            label={t("Board.Opponent.SameTimeControl")}
                            checked={sameTimeControl}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSameTimeControl(checked);
                              if (checked) {
                                setPlayer2Settings((prev) => ({
                                  ...prev,
                                  timeControl: player1Settings.timeControl,
                                  timeUnit: player1Settings.timeUnit,
                                  incrementUnit: player1Settings.incrementUnit,
                                }));
                              }
                            }}
                          />

                          <Divider variant="dashed" />

                          <Checkbox
                            label={t("Board.Opponent.EnableOpeningBook")}
                            checked={openingBookEnabled}
                            onChange={(e) => setOpeningBookEnabled(e.currentTarget.checked)}
                          />

                          {openingBookEnabled && (
                            <>
                              <FileInput
                                label="Opening book (.pgn/.epd/.bin/.zip)"
                                description={t("Import.PGN.ClickToSelect")}
                                filename={openingBookPath}
                                onClick={handleSelectOpeningBook}
                              />
                              {openingBookPath?.includes(".bin") && (
                                <NumberInput
                                  label="Polyglot max plies"
                                  description="Maximum number of plies from the starting position that the opening book will be used for."
                                  min={1}
                                  value={openingBookMaxPly}
                                  onChange={(value) => {
                                    if (typeof value === "number" && Number.isFinite(value)) {
                                      setOpeningBookMaxPly(Math.max(1, Math.trunc(value)));
                                    }
                                  }}
                                />
                              )}
                            </>
                          )}
                        </Stack>
                      </Paper>
                    </Stack>
                  </ScrollArea>

                  <Divider pb="sm" />
                  <Button onClick={startGame} fullWidth variant="light" disabled={error !== null}>
                    {t("Board.Opponent.StartGame")}
                  </Button>
                </Stack>
              )}
              {(gameState === "playing" || gameState === "gameOver") && (
                <Stack h="100%">
                  {isCoachGame && (
                    <CoachGamePanel
                      comment={coachComment}
                      gameState={gameState}
                      result={headers.result}
                      humanColor={coachHumanColor}
                      lastPly={lastPly}
                      rootHalfMoves={root.halfMoves}
                      onTakeBack={onTakeBack}
                      strength={coachGameStrength}
                      takebacks={coachTakebacks}
                      plan={coachPlan}
                      root={root}
                      attack={coachGameAttack}
                      boss={coachGameBoss}
                    />
                  )}
                  <Box flex={1}>
                    <GameInfo headers={headers} />
                  </Box>
                  <Group grow>
                    {gameState === "playing" && (
                      <Button
                        variant="default"
                        color="red"
                        onClick={isEngineVsEngine ? handleAbort : handleResign}
                        leftSection={<IconX />}
                      >
                        {isEngineVsEngine ? "Abort" : "Resign"}
                      </Button>
                    )}
                    {gameState === "gameOver" && isCoachGame && (
                      <Button color="orange" onClick={backToCoach} leftSection={<IconArrowLeft />}>
                        {t("Coach.Game.BackToCoach")}
                      </Button>
                    )}
                    {/* Gegen JBL nach einer Niederlage: erst die Aufgaben beim Coach */}
                    {gameState === "gameOver" && !(isCoachGame && coachLock > 0) && (
                      <Button variant="default" onClick={handleNewGame} leftSection={<IconPlus />}>
                        New Game
                      </Button>
                    )}
                    {isCoachGame && gameState === "playing" ? (
                      // Gegen JBL: Analyse erst nach der Partie, sonst kommt man nicht zurück
                      <Tooltip label={t("Coach.Game.AnalyzeLocked")}>
                        <Button
                          variant="default"
                          data-disabled
                          onClick={(e) => e.preventDefault()}
                          leftSection={<IconLock />}
                        >
                          Analyze
                        </Button>
                      </Tooltip>
                    ) : (
                      <Button
                        variant="default"
                        onClick={() =>
                          // Gegen JBL: erst der Partiebericht, von dort zur Analyse
                          isCoachGame && gameState === "gameOver"
                            ? openCoachReport((n) => n + 1)
                            : changeToAnalysisMode()
                        }
                        leftSection={<IconZoomCheck />}
                      >
                        Analyze
                      </Button>
                    )}

                    {hasEngine && (
                      <Button
                        variant="default"
                        onClick={() => toggleLogsOpened()}
                        leftSection={<IconFileText size="1rem" />}
                      >
                        Engine Logs
                      </Button>
                    )}
                  </Group>
                </Stack>
              )}
            </>
          )}
        </Paper>
      </Portal>
      <Portal target="#bottomRight" style={{ height: "100%" }}>
        {gameState === "settingUp" && editingMode ? (
          <EditingCard
            boardRef={boardRef}
            setEditingMode={toggleEditingMode}
            selectedPiece={selectedPiece}
            setSelectedPiece={setSelectedPiece}
          />
        ) : (
          <Stack h="100%" gap="xs">
            <GameNotation
              topBar
              controls={
                <BoardControls
                  editingMode={gameState === "settingUp" && editingMode}
                  toggleEditingMode={toggleEditingMode}
                  dirty={false}
                  canTakeBack={onePlayerIsEngine && !takeBackBlocked}
                  onTakeBack={() => onTakeBack()}
                  disableVariations
                  allowEditing={gameState === "settingUp"}
                />
              }
            />
            <MoveControls />
          </Stack>
        )}
      </Portal>
    </>
  );
}

export default BoardGame;
