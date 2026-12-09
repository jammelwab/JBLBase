import { error as logError } from "@tauri-apps/plugin-log";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Paper,
  Progress,
  Radio,
  ScrollArea,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Stepper,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { basename, resolve } from "@tauri-apps/api/path";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  IconBook2,
  IconChess,
  IconDatabase,
  IconSearch,
  IconStar,
  IconUser,
  IconWorld,
} from "@tabler/icons-react";
import { useLoaderData } from "@tanstack/react-router";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import { commands, events } from "@/bindings";
import { getDatabases } from "@/utils/db";
import { getDatabasesDir } from "@/utils/directories";
import { hasLichessToken } from "@/utils/repertoireExplorer";
import {
  addLineToRepertoire,
  createRepertoire,
  useMainOwner,
  useRepertoires,
} from "@/utils/repertoires";
import { ConfirmStep, Say, type Target, TryStep } from "./CoachLineWizard";
import { type LineColor, lineText, lineTree, moverAfter, playLine } from "./coachLines";
import {
  allOpenings,
  coachActiveStudyAtom,
  coachOpeningOpenAtom,
  coachOpeningStudiesAtom,
  knownVariations,
  type NamedOpening,
  newStudy,
  openingColor,
  openingOfMoves,
  openingShortName,
  type OpeningPreset,
  type OpeningReference,
  type OpeningStudy,
  popularOpenings,
  searchOpenings,
  studyFen,
} from "./coachOpenings";
import {
  downloadPlayerGames,
  findLichessPlayer,
  gamesAtPosition,
  LichessRateLimitError,
  PLAYER_GAMES,
  playerDownloadId,
  type RefMove,
  referenceMoves,
} from "./coachOpeningReference";
import { curatedPlayers } from "./coachOpeningPlayers";

function colorLabel(t: (k: string) => string, color: LineColor) {
  return t(color === "white" ? "Coach.NewLine.White" : "Coach.NewLine.Black");
}

// Wie die Referenz heißt, für Abzeichen und Texte
export function referenceLabel(
  t: (k: string, o?: Record<string, unknown>) => string,
  ref: OpeningReference | null,
): string {
  if (!ref) return t("Coach.Opening.Ref.None");
  switch (ref.kind) {
    case "player":
      return ref.name;
    case "database":
      return ref.title;
    case "masters":
      return t("Coach.Opening.Ref.Masters");
    case "lichess":
      return t("Coach.Opening.Ref.Lichess");
  }
}

// ---------- Abzeichen oben rechts ----------

export function OpeningBadge({ tabId }: { tabId: string }) {
  const { t } = useTranslation();
  const study = useAtomValue(coachActiveStudyAtom);
  const setOpen = useSetAtom(coachOpeningOpenAtom);
  if (!study) return null;
  return (
    <UnstyledButton
      onClick={() => setOpen({ tabId, step: "build" })}
      title={t("Coach.Opening.Badge.Title")}
      data-coach-opening-badge
    >
      <Badge
        size="lg"
        variant="light"
        color="orange"
        leftSection={<IconChess size={14} />}
        style={{ textTransform: "none", maxWidth: 360 }}
      >
        {openingShortName(study.name)} · {colorLabel(t, study.color)}
        {study.reference ? ` · ${referenceLabel(t, study.reference)}` : ""}
      </Badge>
    </UnstyledButton>
  );
}

// ---------- Karte auf der Coach-Seite ----------

export function OpeningStudyCard({ tabId }: { tabId: string }) {
  const { t } = useTranslation();
  const study = useAtomValue(coachActiveStudyAtom);
  const setOpen = useSetAtom(coachOpeningOpenAtom);
  return (
    <Card withBorder radius="md" p="lg" data-coach-opening-card>
      <Group justify="space-between" wrap="wrap" gap="sm">
        <Group gap="md" wrap="nowrap" style={{ flex: "1 1 320px", minWidth: 0 }}>
          <Box c="orange" style={{ lineHeight: 0 }}>
            <IconBook2 size={32} />
          </Box>
          <Box style={{ minWidth: 0 }}>
            <Title order={4}>{t("Coach.Opening.Card.Title")}</Title>
            {study ? (
              <Text size="sm" c="dimmed">
                {t("Coach.Opening.Card.Active", {
                  name: study.name,
                  color: colorLabel(t, study.color),
                  reference: referenceLabel(t, study.reference),
                })}
              </Text>
            ) : (
              <Text size="sm" c="dimmed">
                {t("Coach.Opening.Card.Desc")}
              </Text>
            )}
          </Box>
        </Group>
        <Group gap="xs">
          {study && (
            <Button variant="default" size="sm" onClick={() => setOpen({ tabId, step: "choose" })}>
              {t("Coach.Opening.Card.Other")}
            </Button>
          )}
          <Button
            color="orange"
            variant="light"
            size="sm"
            onClick={() => setOpen({ tabId, step: study ? "build" : "choose" })}
          >
            {study ? t("Coach.Opening.Card.Continue") : t("Coach.Opening.Card.Start")}
          </Button>
        </Group>
      </Group>
    </Card>
  );
}

// ---------- Das Fenster ----------

export default function CoachOpeningStudy({ tabId }: { tabId: string }) {
  const [open, setOpen] = useAtom(coachOpeningOpenAtom);
  if (open?.tabId !== tabId) return null;
  return (
    <StudyModal
      key={open.preset ? `${open.preset.opening.name} ${open.preset.color}` : "own"}
      initial={open.step}
      preset={open.preset}
      onClose={() => setOpen(null)}
    />
  );
}

function StudyModal({
  initial,
  preset,
  onClose,
}: {
  initial: "choose" | "build";
  preset?: OpeningPreset;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [study, setStudy] = useAtom(coachActiveStudyAtom);
  const [opening, setOpening] = useState<NamedOpening | null>(preset?.opening ?? null);
  const [step, setStep] = useState(preset ? 1 : initial === "build" && study ? 2 : 0);

  return (
    <Modal
      opened
      onClose={onClose}
      size={1080}
      centered
      styles={{ title: { flex: 1, minWidth: 0 } }}
      title={
        <Group justify="space-between" wrap="nowrap" gap="sm" pr="sm">
          <Text fw={700}>{t("Coach.Opening.Title")}</Text>
          {/* Die gewählte Eröffnung steht immer oben rechts */}
          {study && step >= 2 && (
            <Badge
              size="lg"
              variant="light"
              color="orange"
              leftSection={<IconChess size={14} />}
              style={{ textTransform: "none", minWidth: 0 }}
              data-coach-opening-modal-badge
            >
              {openingShortName(study.name)} · {colorLabel(t, study.color)} ·{" "}
              {referenceLabel(t, study.reference)}
            </Badge>
          )}
        </Group>
      }
    >
      <Stepper active={step} size="sm" allowNextStepsSelect={false} onStepClick={setStep}>
        <Stepper.Step label={t("Coach.Opening.Step.Opening")}>
          <ChooseOpening
            onChosen={(o) => {
              setOpening(o);
              setStep(1);
            }}
          />
        </Stepper.Step>
        <Stepper.Step label={t("Coach.Opening.Step.Setup")}>
          {opening && (
            <SetupStep
              opening={opening}
              preset={preset?.opening === opening ? preset : undefined}
              onBack={() => setStep(0)}
              onReady={(s) => {
                setStudy(s);
                setStep(2);
              }}
            />
          )}
        </Stepper.Step>
        <Stepper.Step label={t("Coach.Opening.Step.Build")}>
          {study && step === 2 && (
            <BuildStep
              study={study}
              onChange={setStudy}
              onBack={() => setStep(0)}
              onClose={onClose}
            />
          )}
        </Stepper.Step>
      </Stepper>
    </Modal>
  );
}

// ---------- Schritt 1: Eröffnung wählen ----------

function OpeningRow({ opening, onClick }: { opening: NamedOpening; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <UnstyledButton onClick={onClick} data-opening={opening.name}>
      <Paper withBorder radius="md" p="sm">
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Box style={{ minWidth: 0 }}>
            <Text size="sm" fw={600} truncate>
              {opening.name}
            </Text>
            <Text size="xs" c="dimmed" truncate>
              {lineText(opening.moves)}
            </Text>
          </Box>
          <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
            {opening.eco && (
              <Badge variant="default" size="sm">
                {opening.eco}
              </Badge>
            )}
            <Badge variant="light" color="orange" size="sm">
              {colorLabel(t, openingColor(opening))}
            </Badge>
          </Group>
        </Group>
      </Paper>
    </UnstyledButton>
  );
}

function ChooseOpening({ onChosen }: { onChosen: (o: NamedOpening) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const studies = useAtomValue(coachOpeningStudiesAtom);
  const results = useMemo(() => searchOpenings(query), [query]);
  const popular = useMemo(() => popularOpenings(), []);
  const total = allOpenings().length;
  const fromStudy = (s: OpeningStudy): NamedOpening => ({
    eco: s.eco,
    name: s.name,
    moves: s.moves,
  });

  return (
    <Stack gap="md" mt="md">
      <Say>{t("Coach.Opening.Say.Choose", { count: total })}</Say>
      <TextInput
        autoFocus
        leftSection={<IconSearch size={16} />}
        placeholder={t("Coach.Opening.Search")}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        data-coach-opening-search
      />
      {query.trim() ? (
        results.length ? (
          <ScrollArea.Autosize mah={420} type="auto">
            <Stack gap={6}>
              {results.map((o) => (
                <OpeningRow
                  key={`${o.name} ${o.moves.join(" ")}`}
                  opening={o}
                  onClick={() => onChosen(o)}
                />
              ))}
            </Stack>
          </ScrollArea.Autosize>
        ) : (
          <Text size="sm" c="dimmed">
            {t("Coach.Opening.NoResult")}
          </Text>
        )
      ) : (
        <>
          {studies.length > 0 && (
            <Stack gap={6}>
              <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                {t("Coach.Opening.Started")}
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={6}>
                {studies.map((s) => (
                  <OpeningRow
                    key={s.id}
                    opening={fromStudy(s)}
                    onClick={() => onChosen(fromStudy(s))}
                  />
                ))}
              </SimpleGrid>
            </Stack>
          )}
          <Stack gap={6}>
            <Text size="xs" c="dimmed" fw={600} tt="uppercase">
              {t("Coach.Opening.Popular")}
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={6}>
              {popular.map((o) => (
                <OpeningRow key={o.name} opening={o} onClick={() => onChosen(o)} />
              ))}
            </SimpleGrid>
          </Stack>
        </>
      )}
    </Stack>
  );
}

// ---------- Schritt 2: Farbe, Repertoire, Referenz ----------

type RefChoice = "curated" | "player" | "database" | "masters" | "lichess" | "none";

type PlayerCheck =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "missing" }
  | { state: "failed"; limited?: boolean }
  | { state: "loading"; name: string; progress: number }
  | { state: "done"; name: string; path: string; games: number };

function SetupStep({
  opening,
  preset,
  onBack,
  onReady,
}: {
  opening: NamedOpening;
  preset?: OpeningPreset;
  onBack: () => void;
  onReady: (study: OpeningStudy) => void;
}) {
  const { t } = useTranslation();
  const { documentDir } = useLoaderData({ from: "/" });
  const owner = useMainOwner();
  const studies = useAtomValue(coachOpeningStudiesAtom);
  const previous = studies.find(
    (s) => s.name === opening.name && s.moves.join(" ") === opening.moves.join(" "),
  );
  const [color, setColor] = useState<LineColor>(
    preset?.color ?? previous?.color ?? openingColor(opening),
  );
  const { data: repertoires } = useRepertoires(documentDir);
  const own = useMemo(
    () =>
      (repertoires ?? []).filter(
        (r) => r.owner === owner && !r.shared && !r.parts && r.color === color,
      ),
    [repertoires, owner, color],
  );
  const [repertoire, setRepertoire] = useState<string>(previous?.repertoire?.path ?? "new");
  const [repName, setRepName] = useState(openingShortName(opening.name));
  const curated = curatedPlayers(opening.name, color);
  // Vorgegebener Spieler: aus der Liste, wenn er drin steht, sonst als freier Name
  const presetCurated = preset?.player
    ? curated?.players.find((p) => p.name.toLowerCase() === preset.player?.toLowerCase())
    : undefined;
  const [choice, setChoice] = useState<RefChoice>(
    preset?.player && !presetCurated ? "player" : curated ? "curated" : "player",
  );
  const [curatedName, setCuratedName] = useState<string | null>(
    presetCurated?.name ?? curated?.players[0]?.name ?? null,
  );
  const [playerName, setPlayerName] = useState(presetCurated ? "" : (preset?.player ?? ""));
  const [check, setCheck] = useState<PlayerCheck>({ state: "idle" });
  const [dbPath, setDbPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loggedIn = hasLichessToken();
  const { data: databases, mutate: reloadDatabases } = useSWR(
    "coach-opening-databases",
    getDatabases,
  );
  const dbOptions = (databases ?? [])
    .filter((d) => d.type === "success")
    .map((d) => ({ value: d.file, label: d.title || d.filename }));
  const fen = studyFen(opening.moves) ?? "";

  // Fortschritt des Downloads
  const loadingName = check.state === "loading" ? check.name : null;
  useEffect(() => {
    if (!loadingName) return;
    const id = playerDownloadId(loadingName, color);
    const unlisten = events.progressEvent.listen((e) => {
      if (e.payload.id !== id) return;
      setCheck((prev) =>
        prev.state === "loading" ? { ...prev, progress: e.payload.progress } : prev,
      );
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [loadingName, color]);

  // Neue Farbe: die Vorauswahl der Spieler passt nicht mehr
  const changeColor = (next: LineColor) => {
    setColor(next);
    const c = curatedPlayers(opening.name, next);
    setCuratedName(c?.players[0]?.name ?? null);
    setChoice((prev) => (prev === "curated" && !c ? "player" : !c ? prev : "curated"));
    setCheck({ state: "idle" });
  };

  const loadPlayer = async (raw: string) => {
    setCheck({ state: "checking" });
    let player;
    try {
      player = await findLichessPlayer(raw);
    } catch (e) {
      logError(`Coach: Lichess-Spieler ${raw} nicht geprüft: ${String(e)}`);
      setCheck({ state: "failed", limited: e instanceof LichessRateLimitError });
      return null;
    }
    if (!player) {
      setCheck({ state: "missing" });
      return null;
    }
    setCheck({ state: "loading", name: player.username, progress: 0 });
    try {
      const { path } = await downloadPlayerGames(player.username, color);
      const games = await gamesAtPosition(path, fen, color, player.username);
      const done = { state: "done" as const, name: player.username, path, games };
      setCheck(done);
      void reloadDatabases();
      return done;
    } catch (e) {
      logError(`Coach: Partien von ${player.username} nicht geladen: ${String(e)}`);
      setCheck({ state: "failed", limited: /\b429\b/.test(String(e)) });
      return null;
    }
  };

  const importPgn = async () => {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: "PGN", extensions: ["pgn", "pgn.zst"] }],
    });
    if (typeof selected !== "string") return;
    setBusy(true);
    try {
      const title = (await basename(selected)).replace(/\.pgn(\.zst)?$/i, "");
      const path = await resolve(await getDatabasesDir(), `${title}.duckdb`);
      const res = await commands.convertPgn([selected], path, null, title, null);
      if (res.status === "error") throw new Error(res.error);
      await reloadDatabases();
      setDbPath(path);
    } catch {
      setError(t("Coach.Opening.ImportFailed"));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      // Referenz
      let reference: OpeningReference | null = null;
      if (choice === "curated" || choice === "player") {
        const name = choice === "curated" ? curatedName : playerName;
        if (!name) return;
        const done =
          check.state === "done" && check.name.toLowerCase() === name.toLowerCase()
            ? check
            : await loadPlayer(name);
        if (!done) return;
        reference = { kind: "player", name: done.name, path: done.path, games: done.games };
      } else if (choice === "database") {
        const db = dbOptions.find((d) => d.value === dbPath);
        if (!db) return;
        reference = { kind: "database", path: db.value, title: db.label };
      } else if (choice === "masters" || choice === "lichess") {
        reference = { kind: choice };
      }

      // Repertoire: neu oder vorhanden, die Hauptlinie der Eröffnung kommt gleich hinein
      const existing = own.find((r) => r.file.path === repertoire);
      let file = existing?.file ?? null;
      let repNameFinal = existing?.name ?? "";
      if (!file) {
        repNameFinal = repName.trim() || openingShortName(opening.name);
        const created = await createRepertoire({
          name: repNameFinal,
          color,
          owner,
          dir: documentDir,
        });
        if (!created.isOk) {
          setError(t("Coach.NewLine.CreateFailed"));
          return;
        }
        file = created.value;
      }
      const tree = lineTree(opening.moves);
      if (tree)
        await addLineToRepertoire(file, tree.root, tree.path, {
          withVariations: false,
          label: t("Coach.Opening.Label"),
        });
      const rep = { path: file.path, name: repNameFinal };
      const base = previous ?? newStudy(opening, color);
      onReady({ ...base, color, repertoire: rep, reference, last: opening.moves });
    } catch (e) {
      console.error("Eröffnung lernen: Start fehlgeschlagen", e);
      setError(t("Coach.Opening.StartFailed"));
    } finally {
      setBusy(false);
    }
  };

  const loading = check.state === "checking" || check.state === "loading";

  return (
    <Stack gap="md" mt="md">
      <Say>
        {curated
          ? t("Coach.Opening.Say.SetupCurated", {
              name: opening.name,
              count: curated.players.length,
            })
          : t("Coach.Opening.Say.Setup", { name: opening.name })}
      </Say>

      <Paper withBorder radius="md" p="sm">
        <Text size="sm" fw={600}>
          {opening.name}
        </Text>
        <Text size="xs" c="dimmed">
          {lineText(opening.moves)}
        </Text>
      </Paper>

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <Stack gap="xs">
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            {t("Coach.Opening.Color")}
          </Text>
          <SegmentedControl
            value={color}
            onChange={(v) => changeColor(v as LineColor)}
            data={[
              { value: "white", label: t("Coach.NewLine.White") },
              { value: "black", label: t("Coach.NewLine.Black") },
            ]}
          />
          {color !== openingColor(opening) && (
            <Text size="xs" c="dimmed">
              {t("Coach.Opening.AgainstHint", { color: colorLabel(t, openingColor(opening)) })}
            </Text>
          )}
        </Stack>
        <Stack gap="xs">
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            {t("Coach.Opening.Repertoire")}
          </Text>
          <Select
            value={own.some((r) => r.file.path === repertoire) ? repertoire : "new"}
            onChange={(v) => v && setRepertoire(v)}
            allowDeselect={false}
            data={[
              { value: "new", label: t("Coach.Opening.NewRepertoire") },
              ...own.map((r) => ({
                value: r.file.path,
                label: `${r.name} · ${t("Coach.NewLine.Moves", { count: r.stats.moves })}`,
              })),
            ]}
          />
          {!own.some((r) => r.file.path === repertoire) && (
            <TextInput
              size="xs"
              label={t("Coach.NewLine.Name")}
              value={repName}
              onChange={(e) => setRepName(e.currentTarget.value)}
            />
          )}
        </Stack>
      </SimpleGrid>

      <Stack gap="xs">
        <Text size="xs" c="dimmed" fw={600} tt="uppercase">
          {t("Coach.Opening.Reference")}
        </Text>
        <Radio.Group value={choice} onChange={(v) => setChoice(v as RefChoice)}>
          <Stack gap={8}>
            {curated && (
              <Radio
                value="curated"
                label={
                  <Group gap={6}>
                    <IconStar size={14} />
                    <Text size="sm">{t("Coach.Opening.Ref.Curated")}</Text>
                  </Group>
                }
              />
            )}
            {curated && choice === "curated" && (
              <SimpleGrid
                cols={{ base: 1, sm: Math.min(3, curated.players.length) }}
                spacing={6}
                pl="lg"
              >
                {curated.players.map((p) => (
                  <UnstyledButton
                    key={p.name}
                    onClick={() => setCuratedName(p.name)}
                    data-curated-player={p.name}
                  >
                    <Paper
                      withBorder
                      radius="md"
                      p="sm"
                      style={
                        curatedName === p.name
                          ? { borderColor: "var(--mantine-color-orange-6)", borderWidth: 2 }
                          : undefined
                      }
                    >
                      <Group gap={6} wrap="nowrap">
                        {p.title && (
                          <Badge size="xs" color="orange" variant="filled">
                            {p.title}
                          </Badge>
                        )}
                        <Text size="sm" fw={700} truncate>
                          {p.name}
                        </Text>
                      </Group>
                      <Text size="xs" c="dimmed">
                        {t("Coach.Opening.Curated.Games", { games: p.games, of: p.of })}
                      </Text>
                    </Paper>
                  </UnstyledButton>
                ))}
              </SimpleGrid>
            )}
            <Radio
              value="player"
              label={
                <Group gap={6}>
                  <IconUser size={14} />
                  <Text size="sm">
                    {t(curated ? "Coach.Opening.Ref.Player" : "Coach.Opening.Ref.PlayerOnly")}
                  </Text>
                </Group>
              }
            />
            {choice === "player" && (
              <TextInput
                pl="lg"
                placeholder={t("Coach.Opening.PlayerPlaceholder")}
                value={playerName}
                onChange={(e) => {
                  setPlayerName(e.currentTarget.value);
                  setCheck({ state: "idle" });
                }}
                rightSectionWidth={90}
                rightSection={
                  <Button
                    size="compact-xs"
                    variant="light"
                    color="orange"
                    disabled={!playerName.trim() || loading}
                    onClick={() => void loadPlayer(playerName)}
                  >
                    {t("Coach.Opening.Check")}
                  </Button>
                }
              />
            )}
            <Radio
              value="database"
              label={
                <Group gap={6}>
                  <IconDatabase size={14} />
                  <Text size="sm">{t("Coach.Opening.Ref.Database")}</Text>
                </Group>
              }
            />
            {choice === "database" && (
              <Group pl="lg" gap="xs" wrap="nowrap">
                <Select
                  style={{ flex: 1 }}
                  placeholder={t("Coach.Opening.DatabasePlaceholder")}
                  data={dbOptions}
                  value={dbPath}
                  onChange={setDbPath}
                  searchable
                />
                <Button variant="default" size="sm" onClick={importPgn} loading={busy}>
                  {t("Coach.Opening.ImportPgn")}
                </Button>
              </Group>
            )}
            <Radio
              value="masters"
              disabled={!loggedIn}
              label={
                <Group gap={6}>
                  <IconWorld size={14} />
                  <Text size="sm">
                    {t("Coach.Opening.Ref.Masters")}
                    {!loggedIn ? ` (${t("Coach.Opening.NeedsLichess")})` : ""}
                  </Text>
                </Group>
              }
            />
            <Radio
              value="lichess"
              disabled={!loggedIn}
              label={
                <Group gap={6}>
                  <IconWorld size={14} />
                  <Text size="sm">
                    {t("Coach.Opening.Ref.Lichess")}
                    {!loggedIn ? ` (${t("Coach.Opening.NeedsLichess")})` : ""}
                  </Text>
                </Group>
              }
            />
            <Radio value="none" label={t("Coach.Opening.Ref.None")} />
          </Stack>
        </Radio.Group>
        <PlayerCheckInfo check={check} color={color} />
      </Stack>

      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between">
        <Button variant="subtle" color="gray" onClick={onBack}>
          {t("Coach.NewLine.Back")}
        </Button>
        <Button
          color="orange"
          loading={busy || loading}
          disabled={
            (choice === "player" && !playerName.trim()) ||
            (choice === "curated" && !curatedName) ||
            (choice === "database" && !dbPath)
          }
          onClick={start}
        >
          {t("Coach.Opening.Start")}
        </Button>
      </Group>
    </Stack>
  );
}

function PlayerCheckInfo({ check, color }: { check: PlayerCheck; color: LineColor }) {
  const { t } = useTranslation();
  switch (check.state) {
    case "idle":
      return null;
    case "checking":
      return (
        <Group gap="xs">
          <Loader size="xs" />
          <Text size="sm" c="dimmed">
            {t("Coach.Opening.Checking")}
          </Text>
        </Group>
      );
    case "missing":
      return (
        <Alert color="red" variant="light" p="xs">
          <Text size="sm">{t("Coach.Opening.PlayerMissing")}</Text>
        </Alert>
      );
    case "failed":
      return (
        <Alert color="red" variant="light" p="xs">
          <Text size="sm">
            {t(check.limited ? "Coach.Opening.PlayerLimited" : "Coach.Opening.PlayerFailed")}
          </Text>
        </Alert>
      );
    case "loading":
      return (
        <Stack gap={4}>
          <Text size="sm" c="dimmed">
            {t("Coach.Opening.Loading", {
              name: check.name,
              count: PLAYER_GAMES,
              color: colorLabel(t, color),
            })}
          </Text>
          <Progress value={check.progress} color="orange" size="sm" animated />
        </Stack>
      );
    case "done":
      return (
        <Alert color={check.games > 0 ? "teal" : "yellow"} variant="light" p="xs">
          <Text size="sm">
            {check.games > 0
              ? t("Coach.Opening.Verified", { name: check.name, count: check.games })
              : t("Coach.Opening.NotPlayed", { name: check.name })}
          </Text>
        </Alert>
      );
  }
}

// ---------- Schritt 3: aufbauen ----------

function ReferencePanel({
  study,
  fen,
  onPlay,
}: {
  study: OpeningStudy;
  fen: string;
  onPlay: (san: string) => void;
}) {
  const { t } = useTranslation();
  const ref = study.reference;
  const { data, error, isLoading } = useSWR(
    ref && fen ? ["coach-opening-ref", JSON.stringify(ref), study.color, fen] : null,
    () => referenceMoves(ref!, fen, study.color),
  );
  if (!ref) return null;
  const total = (data ?? []).reduce((s, m) => s + m.games, 0);
  return (
    <Paper withBorder radius="md" p="sm" data-coach-opening-reference>
      <Text size="xs" c="dimmed" fw={600} tt="uppercase" mb={4}>
        {t("Coach.Opening.RefTitle", { name: referenceLabel(t, ref) })}
      </Text>
      {isLoading ? (
        <Loader size="xs" />
      ) : error ? (
        <Text size="sm" c="dimmed">
          {t("Coach.Opening.RefFailed")}
        </Text>
      ) : total === 0 ? (
        <Text size="sm" c="dimmed">
          {t("Coach.Opening.RefNoGames")}
        </Text>
      ) : (
        <Stack gap={4}>
          {(data ?? []).slice(0, 4).map((m) => (
            <UnstyledButton key={m.san} onClick={() => onPlay(m.san)}>
              <Group gap="sm" wrap="nowrap">
                <Text size="sm" fw={700} w={48} ta="right">
                  {Math.round((m.games / total) * 100)} %
                </Text>
                <Text size="sm" fw={600} w={56}>
                  {m.san}
                </Text>
                <Text size="xs" c="dimmed">
                  {t("Coach.NewLine.Tools.Games", { count: m.games })}
                  {m.score !== null ? ` · ${t("Coach.Opening.Score", { score: m.score })}` : ""}
                </Text>
              </Group>
            </UnstyledButton>
          ))}
        </Stack>
      )}
    </Paper>
  );
}

function VariationsPanel({
  study,
  onPick,
}: {
  study: OpeningStudy;
  onPick: (moves: string[]) => void;
}) {
  const { t } = useTranslation();
  const list = useMemo(
    () => knownVariations({ eco: study.eco, name: study.name, moves: study.moves }),
    [study.eco, study.name, study.moves],
  );
  return (
    <Paper withBorder radius="md" p="sm" data-coach-opening-book>
      <Text size="xs" c="dimmed" fw={600} tt="uppercase" mb={4}>
        {t("Coach.Opening.Book")}
      </Text>
      <Stack gap={2}>
        <UnstyledButton onClick={() => onPick(study.moves)}>
          <Text size="sm" fw={600}>
            {t("Coach.Opening.MainLine")}{" "}
            <Text span size="xs" c="dimmed">
              {lineText(study.moves)}
            </Text>
          </Text>
        </UnstyledButton>
        {list.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t("Coach.Opening.NoVariations")}
          </Text>
        ) : (
          <ScrollArea.Autosize mah={150} type="auto">
            <Stack gap={2}>
              {list.map((v) => (
                <UnstyledButton
                  key={`${v.name} ${v.moves.join(" ")}`}
                  onClick={() => onPick(v.moves)}
                >
                  <Text size="sm">
                    {openingShortName(v.name)}{" "}
                    <Text span size="xs" c="dimmed">
                      {lineText(v.moves.slice(study.moves.length), study.moves.length)}
                    </Text>
                  </Text>
                </UnstyledButton>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        )}
      </Stack>
    </Paper>
  );
}

// Was JBL in der Stellung sagt: mit Referenz konkret, sonst allgemein
function useBuildSay(study: OpeningStudy, moves: string[], fen: string): ReactNode {
  const { t } = useTranslation();
  const ref = study.reference;
  const { data } = useSWR<RefMove[]>(
    ref && fen ? ["coach-opening-ref", JSON.stringify(ref), study.color, fen] : null,
    () => referenceMoves(ref!, fen, study.color),
  );
  const mine = moverAfter(moves) === study.color;
  const named = openingOfMoves(moves);
  const top = data?.[0];
  const name = ref ? referenceLabel(t, ref) : "";
  if (moves.length < study.moves.length)
    return t("Coach.Opening.Say.BeforeMain", { name: openingShortName(study.name) });
  if (top && ref)
    return mine
      ? t("Coach.Opening.Say.RefMine", { name, move: top.san, count: top.games })
      : t("Coach.Opening.Say.RefTheirs", { name, move: top.san, count: top.games });
  if (ref && data && data.length === 0)
    return t("Coach.Opening.Say.RefOut", { name, opening: named?.name ?? study.name });
  return mine ? t("Coach.NewLine.Say.YourMove") : t("Coach.NewLine.Say.TheirMove");
}

function BuildStep({
  study,
  onChange,
  onBack,
  onClose,
}: {
  study: OpeningStudy;
  onChange: (s: OpeningStudy) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { documentDir } = useLoaderData({ from: "/" });
  const { data: repertoires, isLoading } = useRepertoires(documentDir);
  const rep = (repertoires ?? []).find((r) => r.file.path === study.repertoire?.path) ?? null;
  const [moves, setMovesState] = useState<string[]>(
    playLine(study.last) ? study.last : study.moves,
  );
  const [confirming, setConfirming] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [root, setRoot] = useState<Target["root"] | null>(null);
  const setMoves = (next: string[]) => {
    setMovesState(next);
    onChange({ ...study, last: next });
  };
  const fen = playLine(moves)?.fen ?? "";
  const say = useBuildSay(study, moves, fen);

  if (isLoading) return <Loader size="sm" />;
  if (!rep)
    return (
      <Stack gap="md" mt="md">
        <Alert color="yellow">{t("Coach.Opening.RepertoireMissing")}</Alert>
        <Group>
          <Button variant="default" onClick={onBack}>
            {t("Coach.Opening.Card.Other")}
          </Button>
        </Group>
      </Stack>
    );
  const target: Target = {
    file: rep.file,
    name: rep.name,
    color: rep.color,
    root: root ?? rep.root,
  };

  if (confirming)
    return (
      <ConfirmStep
        target={target}
        moves={moves}
        added={added}
        onBack={() => setConfirming(false)}
        onAdded={(n, r) => {
          setAdded(n);
          setRoot(r);
        }}
        onAnother={() => {
          setAdded(null);
          setConfirming(false);
          setMoves(study.moves);
        }}
        onClose={onClose}
      />
    );

  const play = (san: string) => setMoves([...moves, san]);
  return (
    <TryStep
      target={target}
      moves={moves}
      setMoves={setMoves}
      start={study.moves}
      onBack={onBack}
      onNext={() => setConfirming(true)}
      say={say}
      aside={
        <>
          <ReferencePanel study={study} fen={fen} onPlay={play} />
          <VariationsPanel study={study} onPick={setMoves} />
        </>
      }
    />
  );
}
