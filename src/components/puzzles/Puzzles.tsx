import CoachTip from "@/components/coach/CoachTip";
import {
  Accordion,
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Paper,
  Portal,
  RangeSlider,
  ScrollArea,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core";
import { useSessionStorage } from "@mantine/hooks";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconChartLine,
  IconEyeOff,
  IconFlag,
  IconFlame,
  IconTrophy,
  IconListCheck,
  IconPlus,
  IconSettings,
  IconTargetArrow,
  IconTrash,
  IconX,
  IconZoomCheck,
} from "@tabler/icons-react";
import { isNormal, makeSquare, makeUci, parseUci } from "chessops";
import { parseFen } from "chessops/fen";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { commands, type PuzzleDatabaseInfo } from "@/bindings";
import {
  activeTabAtom,
  currentPuzzleAtom,
  currentPuzzleTimerAtom,
  hidePuzzleRatingAtom,
  jumpToNextPuzzleAtom,
  progressivePuzzlesAtom,
  puzzleBlindSecondsAtom,
  puzzleBlindSquareNamesAtom,
  puzzleBlindTextInputAtom,
  puzzleModeAtom,
  puzzleRatingRangeAtom,
  puzzleThemeAtom,
  selectedPuzzleDbAtom,
  tabsAtom,
  trackPuzzleTimeAtom,
} from "@/state/atoms";
import { positionFromFen } from "@/utils/chessops";
import { formatThemeLabel, formatTime } from "@/utils/format";
import { ensurePuzzleDatabase, preferredPuzzleDb } from "@/utils/lichessPuzzles";
import { type Completion, getPuzzleDatabases, type Puzzle } from "@/utils/puzzles";
import { streakRatingSpans, streakTargetRating } from "@/utils/puzzleStats";
import { createTab } from "@/utils/tabs";
import { defaultTree } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import ChallengeHistory from "../common/ChallengeHistory";
import ConfirmModal from "../common/ConfirmModal";
import GameNotation from "../common/GameNotation";
import MoveControls from "../common/MoveControls";
import { TreeStateContext } from "../common/TreeStateContext";
import AddPuzzle from "./AddPuzzle";
import PuzzleBoard from "./PuzzleBoard";
import PuzzleStatsModal from "./PuzzleStatsModal";
import { getPuzzleStats, recordPuzzleAttempt, usePuzzleStats } from "./usePuzzleStats";
import { coachMateDrillAtom, coachPuzzleDoneAtom } from "@/components/coach/coachProgress";
import { MATE_DRILL_THEME } from "@/components/coach/coachEggs";
import { coachPuzzleStartAtom, puzzleSpans } from "@/components/coach/coachPuzzleStart";
import { coachPathEventAtom } from "@/components/coach/coachPath";
import { ReportedPuzzlesModal, ReportPuzzleModal } from "./PuzzleReports";
import GameTacticSearchModal from "./GameTacticSearchModal";

function Puzzles({ id }: { id: string }) {
  const { t } = useTranslation();
  const coachPuzzleDone = useSetAtom(coachPuzzleDoneAtom);
  const coachPathEvent = useSetAtom(coachPathEventAtom);
  const store = useContext(TreeStateContext)!;
  const setFen = useStore(store, (s) => s.setFen);
  const goToStart = useStore(store, (s) => s.goToStart);
  const reset = useStore(store, (s) => s.reset);
  const makeMove = useStore(store, (s) => s.makeMove);
  const setShapes = useStore(store, (s) => s.setShapes);
  const currentMove = useStore(store, (s) => s.currentNode().move);
  const [puzzles, setPuzzles] = useSessionStorage<Puzzle[]>({
    key: `${id}-puzzles`,
    defaultValue: [],
  });
  const [currentPuzzle, setCurrentPuzzle] = useAtom(currentPuzzleAtom);

  const [puzzleDbs, setPuzzleDbs] = useState<PuzzleDatabaseInfo[]>([]);
  const [selectedDb, setSelectedDb] = useAtom(selectedPuzzleDbAtom);

  const [settingsOpened, setSettingsOpened] = useState(false);
  const [statsOpened, setStatsOpened] = useState(false);

  const [mode, setMode] = useAtom(puzzleModeAtom);
  const streakMode = mode === "streak";
  const stats = usePuzzleStats();
  const [blindSeconds, setBlindSeconds] = useAtom(puzzleBlindSecondsAtom);
  const [blindSquareNames, setBlindSquareNames] = useAtom(puzzleBlindSquareNamesAtom);
  const [blindTextInput, setBlindTextInput] = useAtom(puzzleBlindTextInputAtom);

  useEffect(() => {
    // Ohne Datenbank lädt die kleine Puzzle-Auswahl (1.2.37); die Lichess-Puzzles
    // werden ausgewählt, sobald sie da sind
    getPuzzleDatabases()
      .then(ensurePuzzleDatabase)
      .then((databases) => {
        setPuzzleDbs(databases);
        setSelectedDb((current) => preferredPuzzleDb(databases, current));
      });
  }, [setSelectedDb]);

  const [ratingRange, setRatingRange] = useAtom(puzzleRatingRangeAtom);

  const [selectedTheme, setSelectedTheme] = useAtom(puzzleThemeAtom);
  // Nach den Matt-in-1-Strafaufgaben des Coaches wieder alle Themen. Auch
  // beim Öffnen der Seite: endeten die Strafaufgaben, während sie zu war,
  // blieb sonst Matt in 1 hängen und es kamen nur noch Ein-Zug-Puzzles.
  const mateDrill = useAtomValue(coachMateDrillAtom);
  const wasDrill = useRef(true);
  useEffect(() => {
    if (wasDrill.current && !mateDrill && selectedTheme === MATE_DRILL_THEME)
      setSelectedTheme(null);
    wasDrill.current = mateDrill;
  }, [mateDrill, selectedTheme, setSelectedTheme]);
  const [availableThemes, setAvailableThemes] = useState<string[]>([]);
  const [themesTableMissing, setThemesTableMissing] = useState(false);
  const effectiveSelectedTheme =
    selectedTheme && availableThemes.includes(selectedTheme) ? selectedTheme : null;

  useEffect(() => {
    setThemesTableMissing(false);

    if (!selectedDb) {
      setAvailableThemes([]);
      return;
    }

    commands.getPuzzleThemes(selectedDb).then((res) => {
      if (res.status === "ok") {
        setAvailableThemes(res.data);
        return;
      }

      setAvailableThemes([]);

      if (typeof res.error === "string" && res.error.includes("no such table")) {
        setThemesTableMissing(true);
      }
    });
  }, [selectedDb]);

  const [jumpToNextPuzzleImmediately, setJumpToNextPuzzleImmediately] =
    useAtom(jumpToNextPuzzleAtom);

  const wonPuzzles = puzzles.filter((p) => p.completion === "correct");
  const lostPuzzles = puzzles.filter((p) => p.completion === "incorrect");

  const totalCompleted = wonPuzzles.length + lostPuzzles.length;
  const accuracy =
    totalCompleted > 0 ? Math.round((wonPuzzles.length / totalCompleted) * 100) : null;

  let currentStreak = 0;
  for (let i = puzzles.length - 1; i >= 0; i--) {
    if (puzzles[i].completion === "correct") currentStreak++;
    else if (puzzles[i].completion === "incorrect") break;
  }

  const avgTimeSeconds =
    wonPuzzles.length > 0
      ? wonPuzzles.reduce((acc, p) => acc + (p.timeSpent || 0), 0) / wonPuzzles.length / 1000
      : 0;

  function setPuzzle(puzzle: { fen: string; moves: string[] }) {
    setFen(puzzle.fen);
    makeMove({ payload: parseUci(puzzle.moves[0])! });
  }

  const solutionAbortRef = useRef<AbortController | null>(null);

  // The next puzzle of the streak: as hard as the streak is long, a little
  // wider if the database has nothing at exactly that rating.
  async function fetchStreakPuzzle(db: string) {
    const target = streakTargetRating(getPuzzleStats());
    const [first, ...wider] = streakRatingSpans(target);
    let res = await commands.getPuzzle(db, first[0], first[1], effectiveSelectedTheme);
    for (const [min, max] of wider) {
      if (res.status === "ok") break;
      res = await commands.getPuzzle(db, min, max, effectiveSelectedTheme);
    }
    return res;
  }

  async function generatePuzzle(db: string, force: boolean = false) {
    // A streak has no puzzles waiting: it always continues with a harder one
    let nextIndex = streakMode
      ? -1
      : puzzles.findIndex((p, i) => i > currentPuzzle && p.completion === "incomplete");
    if (nextIndex === -1 && !streakMode) {
      nextIndex = puzzles.findIndex((p, i) => i < currentPuzzle && p.completion === "incomplete");
    }

    if (nextIndex !== -1 && !force) {
      solutionAbortRef.current?.abort();
      setIsPlayingSolution(false);
      setCurrentPuzzle(nextIndex);
      setPuzzle(puzzles[nextIndex]);
      if (trackTime) {
        setTimerStart(Date.now() - (puzzles[nextIndex].timeSpent || 0));
      }
      return;
    }

    solutionAbortRef.current?.abort();
    setIsPlayingSolution(false);

    let range = ratingRange;
    if (progressive && !streakMode) {
      const rating = puzzles[currentPuzzle]?.rating;
      if (rating) {
        range = [rating + 50, rating + 100];
        setRatingRange([rating + 50, rating + 100]);
      }
    }
    const res = streakMode
      ? await fetchStreakPuzzle(db)
      : await commands.getPuzzle(db, range[0], range[1], effectiveSelectedTheme);
    addPuzzle(unwrap(res), db, streakMode);
  }

  function addPuzzle(
    puzzle: Omit<Puzzle, "moves" | "completion"> & { moves: string },
    db: string,
    streak: boolean,
  ) {
    const newPuzzle: Puzzle = {
      ...puzzle,
      moves: puzzle.moves.split(" "),
      completion: "incomplete",
      streak,
      db,
    };
    setPuzzles((puzzles) => {
      return [...puzzles, newPuzzle];
    });
    setCurrentPuzzle(puzzles.length);
    setPuzzle(newPuzzle);
    if (trackTime) {
      setTimerStart(Date.now());
    }
  }

  // Aus dem Coach geöffnet: sofort ein Puzzle in der geschätzten Stärke,
  // notfalls mit weiterem Wertungsfenster
  async function startCoachPuzzle(db: string, elo: number) {
    solutionAbortRef.current?.abort();
    setIsPlayingSolution(false);
    for (const [min, max] of puzzleSpans(elo)) {
      const res = await commands.getPuzzle(db, min, max, effectiveSelectedTheme);
      if (res.status !== "ok") continue;
      setRatingRange([min, max]);
      addPuzzle(res.data, db, false);
      return;
    }
  }

  async function changeCompletion(completion: Completion) {
    const timeSpent = timerStart !== null ? Date.now() - timerStart : 0;
    const puzzle = puzzles[currentPuzzle];
    // Only the first result of a puzzle counts for rating, statistics and streak
    const firstResult = puzzle?.completion === "incomplete" && completion !== "incomplete";
    const endedStreak =
      firstResult && puzzle.streak && completion === "incorrect"
        ? getPuzzleStats().run.length
        : undefined;
    setPuzzles((puzzles) => {
      puzzles[currentPuzzle].completion = completion;
      puzzles[currentPuzzle].timeSpent = timeSpent;
      if (endedStreak !== undefined) puzzles[currentPuzzle].endedStreak = endedStreak;
      return [...puzzles];
    });
    setTimerStart(null);

    if (firstResult) {
      // Erst der weitere Pfad, dann der Tag (sonst zählt das Tagespuzzle mit)
      if (completion === "correct") coachPathEvent("puzzle");
      coachPuzzleDone(completion === "correct");
      await recordPuzzleAttempt({
        rating: puzzle.rating,
        correct: completion === "correct",
        timeMs: timeSpent,
        streak: puzzle.streak === true,
      });
    }

    if (selectedDb && puzzle?.id) {
      const res = await commands.getThemesForPuzzle(selectedDb, puzzle.id);
      if (res.status === "ok") {
        setPuzzles((puzzles) => {
          puzzles[currentPuzzle].themes = res.data;
          return [...puzzles];
        });
      }
    }
  }

  const [addOpened, setAddOpened] = useState(false);
  const [reportOpened, setReportOpened] = useState(false);
  const [reportsOpened, setReportsOpened] = useState(false);
  const [gameTacticsOpened, setGameTacticsOpened] = useState(false);
  const [deleteModalOpened, setDeleteModalOpened] = useState(false);
  const [isPlayingSolution, setIsPlayingSolution] = useState(false);

  const [progressive, setProgressive] = useAtom(progressivePuzzlesAtom);
  const [hideRating, setHideRating] = useAtom(hidePuzzleRatingAtom);
  const [trackTime, setTrackTime] = useAtom(trackPuzzleTimeAtom);

  const [timerStart, setTimerStart] = useAtom(currentPuzzleTimerAtom);
  const [, setTick] = useState(0);
  const isPuzzleIncomplete = puzzles[currentPuzzle]?.completion === "incomplete";
  const elapsedTime =
    timerStart && isPuzzleIncomplete && trackTime
      ? Date.now() - timerStart
      : puzzles[currentPuzzle]?.timeSpent || 0;

  useEffect(() => {
    if (trackTime && isPuzzleIncomplete && timerStart === null) {
      setTimerStart(Date.now());
    }
  }, [trackTime, isPuzzleIncomplete, timerStart, setTimerStart]);

  useEffect(() => {
    if (!trackTime || !isPuzzleIncomplete || timerStart === null) return;

    const displayInterval = setInterval(() => {
      setTick((t) => t + 1);
    }, 100);

    return () => clearInterval(displayInterval);
  }, [trackTime, isPuzzleIncomplete, timerStart]);

  useEffect(() => {
    return () => {
      if (trackTime && timerStart !== null && isPuzzleIncomplete) {
        const finalElapsed = Date.now() - timerStart;
        setPuzzles((prev) => {
          const newPuzzles = [...prev];
          if (newPuzzles[currentPuzzle]) {
            newPuzzles[currentPuzzle].timeSpent = finalElapsed;
          }
          return newPuzzles;
        });
      }
    };
  }, [trackTime, timerStart, currentPuzzle, isPuzzleIncomplete, setPuzzles]);

  const [tabs, setTabs] = useAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  // Aus dem Coach geöffnet: Knopf zurück zur Coach-Übersicht (1.2.14)
  const fromCoach = tabs.find((tab) => tab.value === id)?.coach === true;
  const backToCoach = () =>
    setTabs((prev) =>
      prev.map((tab) =>
        tab.value === id
          ? { ...tab, type: "coach", name: t("Coach.Card.Title"), coach: undefined }
          : tab,
      ),
    );
  const [coachStart, setCoachStart] = useAtom(coachPuzzleStartAtom);
  useEffect(() => {
    if (coachStart === null || !selectedDb || !puzzleDbs.some((db) => db.path === selectedDb))
      return;
    setCoachStart(null);
    if (streakMode) setMode("normal");
    void startCoachPuzzle(selectedDb, coachStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachStart, selectedDb, puzzleDbs]);

  const current: Puzzle | undefined = puzzles[currentPuzzle];
  // In a streak the open puzzle has to be answered before the next one comes
  const streakPuzzleOpen = streakMode && current?.streak === true && isPuzzleIncomplete;
  const streakOver = streakMode && current?.endedStreak !== undefined;

  const turnToMove =
    puzzles[currentPuzzle] !== undefined
      ? positionFromFen(puzzles[currentPuzzle]?.fen)[0]?.turn
      : null;

  const currentlyOnLastMoveOrNoLastMove = (): boolean => {
    if (!currentMove) return true;

    const moves = puzzles[currentPuzzle]?.moves;
    if (!moves) return true;

    const lastMoveIndex = moves.indexOf(makeUci(currentMove));
    return lastMoveIndex + 1 === moves.length;
  };

  const nextMoveUci = () => {
    const curPuzzle = puzzles[currentPuzzle];
    if (!curPuzzle || !currentMove) return;

    const indexOfNextMoveToPlay = curPuzzle.moves.indexOf(makeUci(currentMove)) + 1;
    const nextMoveUci = curPuzzle.moves[indexOfNextMoveToPlay];
    if (!nextMoveUci) return;

    const nextMove = parseUci(nextMoveUci);
    if (!nextMove || !isNormal(nextMove)) return;

    return nextMove;
  };

  return (
    <>
      <Portal target="#left" style={{ height: "100%" }}>
        <PuzzleBoard
          puzzles={puzzles}
          currentPuzzle={currentPuzzle}
          changeCompletion={changeCompletion}
          generatePuzzle={generatePuzzle}
          db={selectedDb}
        />
      </Portal>
      <Portal target="#topRight" style={{ height: "100%" }}>
        <Paper
          h="100%"
          withBorder
          p="md"
          style={{
            overflow: "hidden",
          }}
        >
          <AddPuzzle
            puzzleDbs={puzzleDbs}
            opened={addOpened}
            setOpened={setAddOpened}
            setPuzzleDbs={setPuzzleDbs}
          />
          <ConfirmModal
            title="Delete Puzzle Database"
            description="Are you sure you want to delete this puzzle database?"
            opened={deleteModalOpened}
            onClose={() => setDeleteModalOpened(false)}
            onConfirm={async () => {
              if (selectedDb) {
                await commands.deletePuzzleDatabase(selectedDb);
                setPuzzleDbs((dbs) => dbs.filter((db) => db.path !== selectedDb));
                setSelectedDb(null);
                setPuzzles([]);
                reset();
                setTimerStart(null);
                setIsPlayingSolution(false);
              }
              setDeleteModalOpened(false);
            }}
          />
          <Box pt="lg" mb="sm">
            <CoachTip place="puzzles" />
          </Box>
          {reportOpened && puzzles[currentPuzzle] && (
            <ReportPuzzleModal
              puzzle={puzzles[currentPuzzle]}
              db={puzzles[currentPuzzle].db ?? selectedDb ?? ""}
              onClose={() => setReportOpened(false)}
            />
          )}
          {reportsOpened && (
            <ReportedPuzzlesModal
              onClose={() => setReportsOpened(false)}
              onChanged={async () => setPuzzleDbs(await getPuzzleDatabases())}
            />
          )}
          {gameTacticsOpened && (
            <GameTacticSearchModal
              onClose={() => setGameTacticsOpened(false)}
              onDone={async () => setPuzzleDbs(await getPuzzleDatabases())}
            />
          )}
          {fromCoach && (
            <Button
              fullWidth
              mb="sm"
              color="orange"
              variant={puzzles[currentPuzzle]?.completion === "incomplete" ? "light" : "filled"}
              leftSection={<IconArrowLeft size={18} />}
              onClick={backToCoach}
            >
              {t("Coach.Game.BackToCoach")}
            </Button>
          )}
          <Group justify="space-between" pb="sm">
            <Select
              style={{ flex: 1 }}
              data-tour="puz-db"
              data={puzzleDbs
                .map((p) => ({
                  label: p.title.replace(/\.(duckdb|db3)$/i, ""),
                  value: p.path,
                }))
                .concat({ label: `+ ${t("Common.AddNew")}`, value: "add" })}
              value={selectedDb}
              clearable={false}
              placeholder={t("Puzzle.SelectDatabase")}
              onChange={(v) => {
                if (v === "add") {
                  setAddOpened(true);
                } else {
                  setSelectedDb(v);
                }
              }}
            />
            <Group gap="xs">
              <Tooltip label={t("GameTactics.Title")}>
                <ActionIcon onClick={() => setGameTacticsOpened(true)} data-tour="puz-game-tactics">
                  <IconTargetArrow size={20} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Puzzle.Reports.Title")}>
                <ActionIcon onClick={() => setReportsOpened(true)}>
                  <IconListCheck size={20} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Delete database">
                <ActionIcon
                  color="red"
                  disabled={!selectedDb}
                  onClick={() => setDeleteModalOpened(true)}
                >
                  <IconTrash size={20} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Puzzle.Stats.Title")}>
                <ActionIcon onClick={() => setStatsOpened(true)} data-tour="puz-stats">
                  <IconChartLine size={20} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("SideBar.Settings")}>
                <ActionIcon onClick={() => setSettingsOpened((o) => !o)}>
                  <IconSettings size={20} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          <PuzzleStatsModal opened={statsOpened} onClose={() => setStatsOpened(false)} />
          <SegmentedControl
            fullWidth
            mb="sm"
            data-tour="puz-mode"
            value={mode}
            onChange={(v) => setMode(v === "streak" ? "streak" : "normal")}
            data={[
              { label: t("Puzzle.Mode.Normal"), value: "normal" },
              { label: t("Puzzle.Mode.Streak"), value: "streak" },
            ]}
          />
          <Group gap="xs" mb="sm" wrap="nowrap" data-tour="puz-blind">
            <Tooltip label={t("Puzzle.Blind.Desc")} multiline w={260}>
              <Group gap={4} wrap="nowrap">
                <IconEyeOff size={18} />
                <Text size="sm" fw={500}>
                  {t("Puzzle.Blind.Label")}
                </Text>
              </Group>
            </Tooltip>
            <SegmentedControl
              size="xs"
              style={{ flex: 1 }}
              value={String(blindSeconds)}
              onChange={(v) => setBlindSeconds(Number(v))}
              data={[
                { label: t("Puzzle.Blind.Off"), value: "0" },
                { label: "30 s", value: "30" },
                { label: "20 s", value: "20" },
                { label: "10 s", value: "10" },
              ]}
            />
          </Group>
          {blindSeconds > 0 && (
            <Group gap="lg" mb="sm">
              <Switch
                size="xs"
                label={t("Puzzle.Blind.SquareNames")}
                checked={blindSquareNames}
                onChange={(event) => setBlindSquareNames(event.currentTarget.checked)}
              />
              <Switch
                size="xs"
                label={t("Puzzle.Blind.TextInput")}
                checked={blindTextInput}
                onChange={(event) => setBlindTextInput(event.currentTarget.checked)}
              />
            </Group>
          )}
          <Accordion
            value={settingsOpened ? "settings" : null}
            onChange={(v) => setSettingsOpened(v === "settings")}
            mb="sm"
          >
            <Accordion.Item value="settings">
              <Accordion.Panel>
                <Stack gap="md">
                  {themesTableMissing && (
                    <Alert
                      icon={<IconAlertTriangle />}
                      title="Puzzle database outdated"
                      color="yellow"
                    >
                      This database does not support themes. Update to the latest puzzle DB.
                    </Alert>
                  )}
                  <div>
                    <Text size="sm" fw={500} mb={4}>
                      {t("Puzzle.RatingRange")}
                    </Text>
                    <RangeSlider
                      min={600}
                      my="md"
                      max={2800}
                      value={ratingRange}
                      onChange={setRatingRange}
                      disabled={progressive || streakMode}
                      marks={[
                        { value: 600, label: "600" },
                        { value: 1700, label: "1700" },
                        { value: 2800, label: "2800" },
                      ]}
                    />
                  </div>
                  <Select
                    label="Theme"
                    placeholder="All themes"
                    data={availableThemes.map((theme) => ({
                      label: formatThemeLabel(theme),
                      value: theme,
                    }))}
                    value={effectiveSelectedTheme}
                    onChange={setSelectedTheme}
                    clearable
                    searchable
                  />
                  <SimpleGrid cols={2} spacing="sm">
                    <Switch
                      label={t("Puzzle.Progressive")}
                      description={t("Puzzle.Progressive.Desc")}
                      checked={progressive}
                      disabled={streakMode}
                      onChange={(event) => setProgressive(event.currentTarget.checked)}
                    />
                    <Switch
                      label={t("Puzzle.HideRating")}
                      description={t("Puzzle.HideRating.Desc")}
                      checked={hideRating}
                      onChange={(event) => setHideRating(event.currentTarget.checked)}
                    />
                    <Switch
                      label={t("Puzzle.JumpToNextPuzzleImmediately")}
                      description={t("Puzzle.JumpToNextPuzzleImmediately.Desc")}
                      checked={jumpToNextPuzzleImmediately}
                      onChange={(event) =>
                        setJumpToNextPuzzleImmediately(event.currentTarget.checked)
                      }
                    />
                    <Switch
                      label={t("Puzzle.TrackPuzzleTime")}
                      description={t("Puzzle.TrackPuzzleTime.Desc")}
                      checked={trackTime}
                      onChange={(event) => {
                        if (!event.currentTarget.checked) {
                          setTimerStart(null);
                          setTrackTime(false);
                        } else {
                          setTrackTime(true);
                        }
                      }}
                    />
                  </SimpleGrid>
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
          <Group grow>
            <Paper withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t("Puzzle.Rating")}
              </Text>
              <Text fw={700} size="lg">
                {isPuzzleIncomplete && hideRating && puzzles[currentPuzzle]?.rating
                  ? "?"
                  : puzzles[currentPuzzle]?.rating || "-"}
              </Text>
            </Paper>

            {trackTime && (
              <Paper withBorder p="xs">
                <Text size="xs" c="dimmed">
                  {t("Puzzle.Time")}
                </Text>
                <Text fw={700} size="lg" ff="monospace">
                  {formatTime(elapsedTime)}
                </Text>
              </Paper>
            )}

            <Paper withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t("Puzzle.Elo")}
              </Text>
              <Text fw={700} size="lg">
                {stats.elo}
              </Text>
            </Paper>

            <Paper withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t("Puzzle.Accuracy")}
              </Text>
              <Text
                fw={700}
                size="lg"
                c={accuracy === null ? "dimmed" : accuracy >= 50 ? "teal" : "orange"}
              >
                {accuracy !== null ? `${accuracy}%` : "-"}
              </Text>
            </Paper>

            <Paper withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t("Puzzle.Streak")}
              </Text>
              <Group gap={2}>
                <Text fw={700} size="lg">
                  {streakMode ? stats.run.length : currentStreak}
                </Text>
                <IconFlame size={20} color="orange" />
              </Group>
            </Paper>

            {streakMode && (
              <Paper withBorder p="xs">
                <Text size="xs" c="dimmed">
                  {t("Puzzle.Streak.Record")}
                </Text>
                <Group gap={2}>
                  <Text fw={700} size="lg">
                    {stats.bestStreak}
                  </Text>
                  <IconTrophy size={20} color="var(--mantine-color-yellow-6)" />
                </Group>
              </Paper>
            )}

            {trackTime && avgTimeSeconds > 0 && (
              <Paper withBorder p="xs">
                <Text size="xs" c="dimmed">
                  {t("Puzzle.AvgTime")}
                </Text>
                <Text fw={700} size="lg">
                  {avgTimeSeconds.toFixed(1)}s
                </Text>
              </Paper>
            )}
          </Group>
          <Divider my="sm" />
          {streakMode && (
            <Alert
              mb="sm"
              color={streakOver ? "red" : "orange"}
              icon={<IconFlame />}
              title={
                <Group gap="xs">
                  {streakOver
                    ? t("Puzzle.Streak.Over", { count: current?.endedStreak ?? 0 })
                    : t("Puzzle.Streak.Running", { count: stats.run.length })}
                  {/* Die laufende Serie ist gerade der Rekord */}
                  {!streakOver && stats.run.length > 0 && stats.run.length >= stats.bestStreak && (
                    <Badge color="yellow" leftSection={<IconTrophy size={12} />}>
                      {t("Puzzle.Streak.NewRecord")}
                    </Badge>
                  )}
                </Group>
              }
            >
              <Stack gap="xs" align="flex-start">
                <Text size="sm">
                  {streakOver
                    ? t("Puzzle.Streak.OverDesc", { best: stats.bestStreak })
                    : t("Puzzle.Streak.Desc", { best: stats.bestStreak })}
                </Text>
                {!streakPuzzleOpen && (
                  <Button
                    size="xs"
                    color={streakOver ? "red" : "orange"}
                    disabled={!selectedDb}
                    onClick={() => generatePuzzle(selectedDb!, true)}
                  >
                    {streakOver || stats.run.length === 0
                      ? t("Puzzle.Streak.Start")
                      : t("Puzzle.Streak.Next")}
                  </Button>
                )}
              </Stack>
            </Alert>
          )}
          {!isPuzzleIncomplete && (puzzles[currentPuzzle]?.themes?.length ?? 0) > 0 && (
            <Group gap="xs" mb="sm">
              {puzzles[currentPuzzle]?.themes?.map((theme) => (
                <Badge key={theme} variant="light" size="sm">
                  {formatThemeLabel(theme)}
                </Badge>
              ))}
            </Group>
          )}
          <Group justify="space-between">
            <Group gap="xs" wrap="nowrap">
              {turnToMove && (
                <Box
                  aria-hidden="true"
                  w="1.25rem"
                  h="1.25rem"
                  style={{
                    flexShrink: 0,
                    backgroundColor: turnToMove === "white" ? "#000" : "#fff",
                    border: "1px solid var(--mantine-color-gray-6)",
                    borderRadius: "2px",
                  }}
                />
              )}
              <Text fz="1.75rem" fw={500}>
                {!turnToMove
                  ? ""
                  : turnToMove === "white"
                    ? t("Fen.BlackToMove")
                    : t("Fen.WhiteToMove")}
              </Text>
            </Group>
            <Group gap="xs">
              <Tooltip label={t("Puzzle.NewPuzzle")}>
                <ActionIcon
                  disabled={!selectedDb || streakPuzzleOpen}
                  onClick={() => generatePuzzle(selectedDb!, true)}
                >
                  <IconPlus />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Puzzle.AnalyzePosition")}>
                <ActionIcon
                  disabled={!selectedDb}
                  onClick={() =>
                    createTab({
                      tab: {
                        name: "Puzzle Analysis",
                        type: "analysis",
                      },
                      setTabs,
                      setActiveTab,
                      pgn: puzzles[currentPuzzle]?.moves.join(" "),
                      headers: {
                        ...defaultTree().headers,
                        fen: puzzles[currentPuzzle]?.fen,
                        orientation:
                          parseFen(puzzles[currentPuzzle].fen).unwrap().turn === "white"
                            ? "black"
                            : "white",
                      },
                    })
                  }
                >
                  <IconZoomCheck />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Puzzle.Report.Button")}>
                <ActionIcon
                  disabled={!puzzles[currentPuzzle] || !(puzzles[currentPuzzle].db ?? selectedDb)}
                  onClick={() => setReportOpened(true)}
                >
                  <IconFlag />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Puzzle.ClearSession")}>
                <ActionIcon
                  onClick={() => {
                    setPuzzles([]);
                    reset();
                    setTimerStart(null);
                    setIsPlayingSolution(false);
                  }}
                >
                  <IconX />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          <Group grow>
            <Button
              mt="sm"
              variant="light"
              fullWidth
              onClick={async () => {
                solutionAbortRef.current?.abort();
                setIsPlayingSolution(false);
                const abortController = new AbortController();
                solutionAbortRef.current = abortController;
                const curPuzzle = puzzles[currentPuzzle];

                if (curPuzzle.completion === "incomplete") {
                  changeCompletion("incorrect");
                }

                if (currentlyOnLastMoveOrNoLastMove()) return;

                const nextMove = nextMoveUci();
                if (!nextMove) return;

                const from = makeSquare(nextMove.from);
                const to = makeSquare(nextMove.to);
                const currentShapes = store.getState().currentNode().shapes;

                // Progressive hints: circle > arrow > clear
                const hasCircle = currentShapes.some((s) => s.orig === from && !s.dest);
                const hasArrow = currentShapes.some((s) => s.orig === from && s.dest === to);

                if (hasArrow) {
                  // Third click: Remove all hint shapes for this move
                  setShapes(
                    currentShapes.filter((s) => !(s.orig === from && (!s.dest || s.dest === to))),
                  );
                } else if (hasCircle) {
                  // Second click: Replace circle with arrow
                  setShapes([
                    ...currentShapes.filter((s) => !(s.orig === from && !s.dest)),
                    { orig: from, dest: to, brush: "green" },
                  ]);
                } else {
                  // First click: Add circle
                  setShapes([...currentShapes, { orig: from, dest: undefined, brush: "green" }]);
                }
              }}
              // Erst nach einem Fehlzug (oder gezeigter Lösung) gibt es einen Hinweis
              disabled={
                puzzles.length === 0 ||
                puzzles[currentPuzzle]?.completion !== "incorrect" ||
                currentlyOnLastMoveOrNoLastMove() ||
                isPlayingSolution
              }
            >
              {t("Puzzle.GetAHint")}
            </Button>
            <Button
              mt="sm"
              variant="light"
              fullWidth
              onClick={async () => {
                solutionAbortRef.current?.abort();
                const abortController = new AbortController();
                solutionAbortRef.current = abortController;

                const curPuzzle = puzzles[currentPuzzle];
                if (curPuzzle.completion === "incomplete") {
                  changeCompletion("incorrect");
                }
                setIsPlayingSolution(true);
                goToStart();
                for (let i = 0; i < curPuzzle.moves.length; i++) {
                  if (abortController.signal.aborted) break;
                  makeMove({
                    payload: parseUci(curPuzzle.moves[i])!,
                    mainline: true,
                  });
                  await new Promise((r) => setTimeout(r, 500));
                }
                setIsPlayingSolution(false);
              }}
              disabled={puzzles.length === 0}
            >
              {t("Puzzle.ViewSolution")}
            </Button>
          </Group>
        </Paper>
      </Portal>
      <Portal target="#bottomRight" style={{ height: "100%" }}>
        <Stack h="100%" gap="xs">
          <Paper withBorder p="md" mih="5rem">
            <ScrollArea h="100%" offsetScrollbars>
              <ChallengeHistory
                challenges={puzzles.map((p) => ({
                  ...p,
                  label: p.rating?.toString() ?? "-",
                }))}
                current={currentPuzzle}
                select={(i) => {
                  if (i === currentPuzzle) return;
                  solutionAbortRef.current?.abort();
                  setIsPlayingSolution(false);
                  setCurrentPuzzle(i);
                  setPuzzle(puzzles[i]);
                  if (puzzles[i].completion === "incomplete") {
                    setTimerStart(Date.now() - (puzzles[i].timeSpent || 0));
                  } else {
                    setTimerStart(null);
                  }
                }}
              />
            </ScrollArea>
          </Paper>
          <Stack flex={1} gap="xs">
            <GameNotation />
            <MoveControls readOnly />
          </Stack>
        </Stack>
      </Portal>
    </>
  );
}

export default Puzzles;
