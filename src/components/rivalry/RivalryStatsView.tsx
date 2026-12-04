import {
  Badge,
  Button,
  Group,
  Paper,
  Progress,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { IconChess, IconLock } from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { coachXpAtom, levelProgress, xpForLevel } from "@/components/coach/coachState";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import { ARROW_COLORS } from "./RivalryBoard";
import { useOpenRivalGame } from "./RivalryPanel";
import { otherRival, type RivalGame, type RivalId, rivalPlayer } from "./rivalryGames";
import {
  blindSpots,
  h2hSpeeds,
  isUnlocked,
  moveLabel,
  PHASES,
  phaseStats,
  RIVALRY_UNLOCKS,
  type RivalryFeature,
  ratingHistory,
  scoreTimeline,
  streaks,
} from "./rivalryStats";
import { rivalryPlayersAtom, rivalryScansAtom } from "./rivalryStore";

/** Coach-Level und ob man Admin ist (Admins sehen zum Testen alles). */
export function useRivalryLevel(): { level: number; xp: number; admin: boolean } {
  const xp = useAtomValue(coachXpAtom);
  const account = useAtomValue(cloudAccountAtom);
  return { level: levelProgress(xp).level, xp, admin: account?.role === "admin" };
}

/** Karte für eine Funktion, die erst ab einem Coach-Level frei ist. */
export function LockedCard({ feature }: { feature: RivalryFeature }) {
  const { t } = useTranslation();
  const { level, xp } = useRivalryLevel();
  const need = RIVALRY_UNLOCKS[feature];
  const from = xpForLevel(level);
  const to = xpForLevel(need);
  return (
    <Paper withBorder p="md">
      <Group gap="xs" mb={4}>
        <IconLock size="1rem" />
        <Text fw={600}>{t(`Rivalry.Unlock.${feature}`)}</Text>
        <Badge variant="light" tt="none">
          {t("Rivalry.Unlock.From", { level: need })}
        </Badge>
      </Group>
      <Text size="sm" c="dimmed" mb="xs">
        {t("Rivalry.Unlock.Desc", { level: need, xp: Math.max(0, to - xp) })}
      </Text>
      <Progress value={to > from ? ((xp - from) / (to - from)) * 100 : 100} size="sm" />
    </Paper>
  );
}

/** Zeigt `children` erst ab dem nötigen Coach-Level, sonst die gesperrte Karte. */
export function Unlockable({
  feature,
  children,
}: {
  feature: RivalryFeature;
  children: React.ReactNode;
}) {
  const { level, admin } = useRivalryLevel();
  return isUnlocked(feature, level, admin) ? children : <LockedCard feature={feature} />;
}

const tooltipStyle = {
  backgroundColor: "var(--mantine-color-body)",
  border: "1px solid var(--mantine-color-default-border)",
};

/** Reiter „Statistik“: Wertung, Bilanz über die Zeit, Serien, Fehler je Phase. */
export default function RivalryStatsView({ games, me }: { games: RivalGame[]; me: RivalId }) {
  const { t } = useTranslation();
  const players = useAtomValue(rivalryPlayersAtom);
  const scans = useAtomValue(rivalryScansAtom);
  const meP = rivalPlayer(players, me);
  const opp = rivalPlayer(players, otherRival(me));
  const mine = meP.chesscom.toLowerCase();
  const theirs = opp.chesscom.toLowerCase();
  const speeds = useMemo(() => h2hSpeeds(games, mine, theirs), [games, mine, theirs]);
  const [speedPick, setSpeed] = useState<string | null>(null);
  const speed = speedPick && speeds.includes(speedPick) ? speedPick : (speeds[0] ?? "rapid");
  // Die Wertungskurven hängen an den Plätzen a/b (dataKey = p.id), nicht an „ich“/„Gegner“
  const slotA = players[0].chesscom;
  const slotB = players[1].chesscom;
  const ratings = useMemo(
    () => ratingHistory(games, slotA, slotB, speed),
    [games, slotA, slotB, speed],
  );
  const timeline = useMemo(() => scoreTimeline(games, mine, theirs), [games, mine, theirs]);
  const runs = useMemo(() => streaks(games, mine, theirs), [games, mine, theirs]);
  const phases = useMemo(
    () => [phaseStats(games, scans, mine), phaseStats(games, scans, theirs)] as const,
    [games, scans, mine, theirs],
  );
  const color = (id: RivalId) => (id === "a" ? ARROW_COLORS.a : ARROW_COLORS.b);

  return (
    <Unlockable feature="stats">
      <Stack>
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          <Paper withBorder p="md">
            <Group justify="space-between" mb="xs">
              <Text fw={600}>{t("Rivalry.Stats.Rating")}</Text>
              {speeds.length > 1 && (
                <SegmentedControl
                  size="xs"
                  value={speed}
                  onChange={setSpeed}
                  data={speeds.map((s) => ({
                    value: s,
                    label: t(`Rivalry.Speed.${s}`, { defaultValue: t("Rivalry.Speed.other") }),
                  }))}
                />
              )}
            </Group>
            {ratings.length < 2 ? (
              <Text size="sm" c="dimmed">
                {t("Rivalry.Stats.NoRating")}
              </Text>
            ) : (
              <div style={{ height: 200 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={ratings} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
                    <CartesianGrid
                      stroke="var(--mantine-color-default-border)"
                      strokeOpacity={0.5}
                      vertical={false}
                    />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} />
                    <YAxis
                      domain={[
                        (min: number) => Math.floor(min / 50) * 50,
                        (max: number) => Math.ceil(max / 50) * 50,
                      ]}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend />
                    {players.map((p) => (
                      <Line
                        key={p.id}
                        type="monotone"
                        dataKey={p.id}
                        name={p.name}
                        stroke={color(p.id)}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Paper>
          <Paper withBorder p="md">
            <Text fw={600} mb="xs">
              {t("Rivalry.Stats.Score")}
            </Text>
            {timeline.length < 2 ? (
              <Text size="sm" c="dimmed">
                {t("Rivalry.Stats.NoGames")}
              </Text>
            ) : (
              <div style={{ height: 200 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={timeline} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
                    <CartesianGrid
                      stroke="var(--mantine-color-default-border)"
                      strokeOpacity={0.5}
                      vertical={false}
                    />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend />
                    <Line
                      type="stepAfter"
                      dataKey="me"
                      name={meP.name}
                      stroke={color(meP.id)}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="stepAfter"
                      dataKey="opp"
                      name={opp.name}
                      stroke={color(opp.id)}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Paper>
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          <Paper withBorder p="md">
            <Text fw={600} mb="xs">
              {t("Rivalry.Stats.Streaks")}
            </Text>
            <Stack gap={4}>
              <Text size="sm">
                {t("Rivalry.Stats.BestStreak", { name: meP.name, count: runs.me })}
              </Text>
              <Text size="sm">
                {t("Rivalry.Stats.BestStreak", { name: opp.name, count: runs.opp })}
              </Text>
              <Text size="sm" c="dimmed">
                {runs.current === 0
                  ? t("Rivalry.Stats.NoStreak")
                  : t("Rivalry.Stats.CurrentStreak", {
                      name: runs.current > 0 ? meP.name : opp.name,
                      count: Math.abs(runs.current),
                    })}
              </Text>
            </Stack>
          </Paper>
          <Paper withBorder p="md">
            <Text fw={600} mb={4}>
              {t("Rivalry.Stats.Phases")}
            </Text>
            {phases[0].games + phases[1].games === 0 ? (
              <Text size="sm" c="dimmed">
                {t("Rivalry.Coach.NoScan")}
              </Text>
            ) : (
              <Stack gap={6}>
                <Text size="xs" c="dimmed">
                  {t("Rivalry.Stats.PhasesDesc")}
                </Text>
                {PHASES.map((phase) => {
                  const per = phases.map((p) => (p.games ? (p[phase] / p.games) * 10 : 0));
                  const max = Math.max(
                    1,
                    ...PHASES.flatMap((ph) =>
                      phases.map((p) => (p.games ? (p[ph] / p.games) * 10 : 0)),
                    ),
                  );
                  return (
                    <div key={phase}>
                      <Text size="sm">{t(`Rivalry.Phase.${phase}`)}</Text>
                      {[meP, opp].map((p, i) => (
                        <Group key={p.id} gap="xs" wrap="nowrap">
                          <Text size="xs" w={70} truncate>
                            {p.name}
                          </Text>
                          <Progress
                            value={(per[i] / max) * 100}
                            color={color(p.id)}
                            size="sm"
                            style={{ flex: 1 }}
                          />
                          <Text size="xs" w={30} ta="right">
                            {per[i].toFixed(1)}
                          </Text>
                        </Group>
                      ))}
                    </div>
                  );
                })}
              </Stack>
            )}
          </Paper>
        </SimpleGrid>
        <Unlockable feature="blindSpots">
          <BlindSpotsCard games={games} me={mine} opp={theirs} oppName={opp.name} />
        </Unlockable>
      </Stack>
    </Unlockable>
  );
}

function BlindSpotsCard({
  games,
  me,
  opp,
  oppName,
}: {
  games: RivalGame[];
  me: string;
  opp: string;
  oppName: string;
}) {
  const { t, i18n } = useTranslation();
  const scans = useAtomValue(rivalryScansAtom);
  const open = useOpenRivalGame();
  const spots = useMemo(() => blindSpots(games, scans, me, opp), [games, scans, me, opp]);
  return (
    <Paper withBorder p="md">
      <Text fw={600}>{t("Rivalry.Blind.Title", { opp: oppName })}</Text>
      <Text size="sm" c="dimmed" mb="xs">
        {t("Rivalry.Blind.Desc", { opp: oppName })}
      </Text>
      {spots.moments.length === 0 ? (
        <Text size="sm" c="dimmed">
          {spots.games === 0
            ? t("Rivalry.Blind.NoScan")
            : t("Rivalry.Blind.None", { opp: oppName })}
        </Text>
      ) : (
        <Stack gap="sm">
          <Group gap={6}>
            {spots.motifs.map((m) => (
              <Badge key={m.motif} variant="light" color={m.lost ? "red" : "gray"} tt="none">
                {t(`Rivalry.Motif.${m.motif}`)} {m.count}×
              </Badge>
            ))}
          </Group>
          {spots.moments.map((x) => (
            <Group key={`${x.game.id}-${x.ply}`} justify="space-between" wrap="nowrap">
              <Text size="sm">
                <Text span size="xs" c="dimmed" mr={6}>
                  {new Date(x.game.end * 1000).toLocaleDateString(i18n.language)}
                </Text>
                {t("Rivalry.Blind.Moment", {
                  move: moveLabel(x.ply, x.san),
                  motif: t(`Rivalry.Motif.${x.motif}`),
                  drop: x.drop,
                })}{" "}
                {x.lost && (
                  <Badge size="xs" color="red" variant="light" tt="none">
                    {t("Rivalry.Blind.Lost")}
                  </Badge>
                )}
              </Text>
              <Button
                size="compact-xs"
                variant="light"
                leftSection={<IconChess size="0.8rem" />}
                onClick={() => void open(x.game)}
              >
                {t("Rivalry.OpenGame")}
              </Button>
            </Group>
          ))}
        </Stack>
      )}
    </Paper>
  );
}
