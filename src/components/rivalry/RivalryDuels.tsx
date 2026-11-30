import { Badge, Button, Group, Paper, Progress, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconChess } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import {
  coachRivalAtom,
  type Duel,
  duelPosition,
  duelWinner,
  hasRivalAtom,
} from "@/components/coach/coachDuelState";
import { coachProfileAtom } from "@/components/coach/coachProfile";
import { coachXpAtom, levelProgress } from "@/components/coach/coachState";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { cloudFirestoreLive } from "@/utils/cloud/auth";
import { fetchRivalLevels, listenDuels } from "@/utils/cloud/duelCloud";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import { createTab } from "@/utils/tabs";
import { type RivalId, rivalPlayer, RIVAL_PLAYERS } from "./rivalryGames";

type Level = { id: RivalId; uid: string | null; level: number; xp: number };

// Name im Coach-Profil -> Aaron oder Ben
function rivalIdOf(name: string | undefined): RivalId | null {
  const n = (name ?? "").toLowerCase();
  return RIVAL_PLAYERS.find((p) => n.includes(p.id))?.id ?? null;
}

/**
 * Wo die beiden im Coach stehen und ihre Partien in der App (Duelle).
 * Aaron und Ben sehen sich gegenseitig über das Rivalen-Profil, ein Admin
 * sieht beide.
 */
function useLevels(me: RivalId): {
  levels: Level[];
  duelUid: string | null;
  reason: string | null;
} {
  const account = useAtomValue(cloudAccountAtom);
  const hasRival = useAtomValue(hasRivalAtom);
  const rival = useAtomValue(coachRivalAtom);
  const profile = useAtomValue(coachProfileAtom);
  const xp = useAtomValue(coachXpAtom);
  const isAdmin = account?.role === "admin";
  const { data: adminLevels } = useSWR(
    isAdmin && !hasRival ? ["rivalry-levels", account?.uid] : null,
    async () => fetchRivalLevels(await cloudFirestoreLive()),
  );
  if (!account) return { levels: [], duelUid: null, reason: "signedOut" };
  if (hasRival && rival) {
    const meId = rivalIdOf(profile.name) ?? me;
    const rivalId = rivalIdOf(rival.name) ?? (meId === "aaron" ? "ben" : "aaron");
    return {
      levels: [
        { id: meId, uid: account.uid, level: levelProgress(xp).level, xp },
        { id: rivalId, uid: rival.uid, level: rival.level, xp: rival.xp },
      ],
      duelUid: account.uid,
      reason: null,
    };
  }
  if (isAdmin) {
    const levels: Level[] = [];
    for (const p of RIVAL_PLAYERS) {
      const l = adminLevels?.find((x) => rivalIdOf(x.name) === p.id);
      if (l) levels.push({ id: p.id, uid: l.uid, level: l.level, xp: l.xp });
    }
    return {
      levels,
      duelUid: levels[0]?.uid ?? null,
      reason: adminLevels && levels.length === 0 ? "noLevels" : null,
    };
  }
  return { levels: [], duelUid: null, reason: "noRival" };
}

export default function RivalryDuels({ me }: { me: RivalId }) {
  const { t, i18n } = useTranslation();
  const { levels, duelUid, reason } = useLevels(me);
  const [duels, setDuels] = useState<Duel[]>([]);
  const setTabs = useSetAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const navigate = useNavigate();

  useEffect(() => {
    if (!duelUid) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void cloudFirestoreLive().then((lf) => {
      if (cancelled) return;
      stop = listenDuels(lf, duelUid, setDuels, () => setDuels([]));
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [duelUid]);

  // uid -> Aaron/Ben, aus den Leveln oder den Namen im Duell
  const nameOf = (duel: Duel, uid: string) => {
    const id = levels.find((l) => l.uid === uid)?.id ?? rivalIdOf(duel.names[uid]);
    return id ? rivalPlayer(id).name : (duel.names[uid] ?? "?");
  };
  const finished = duels.filter((d) => d.result !== "*");
  const score = useMemo(() => {
    const s: Record<string, number> = {};
    for (const d of finished) {
      const w = duelWinner(d);
      if (w) s[w] = (s[w] ?? 0) + 1;
    }
    return s;
  }, [finished]);

  async function open(duel: Duel) {
    const { sans } = duelPosition(duel.moves);
    const moves = sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(" ");
    const white = nameOf(duel, duel.white);
    const black = nameOf(duel, duel.black);
    await createTab({
      tab: { name: `${white} - ${black}`, type: "analysis" },
      setTabs,
      setActiveTab,
      pgn: `[White "${white}"]\n[Black "${black}"]\n[Result "${duel.result}"]\n\n${moves} ${duel.result}`,
    });
    void navigate({ to: "/" });
  }

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }}>
      <Paper withBorder p="md">
        <Text fw={600} mb="xs">
          {t("Rivalry.Levels.Title")}
        </Text>
        {levels.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t(`Rivalry.Levels.${reason ?? "noLevels"}`)}
          </Text>
        ) : (
          <Stack gap="sm">
            {[...levels]
              .sort((a, b) => b.level - a.level || b.xp - a.xp)
              .map((l) => {
                const p = levelProgress(l.xp);
                return (
                  <div key={l.id}>
                    <Group justify="space-between">
                      <Text size="sm" fw={600}>
                        {rivalPlayer(l.id).name}
                      </Text>
                      <Text size="sm">
                        {t("Rivalry.Levels.Level", { level: l.level, xp: l.xp })}
                      </Text>
                    </Group>
                    <Progress
                      value={p.needed ? (p.intoLevel / p.needed) * 100 : 0}
                      color={l.id === "aaron" ? "blue" : "orange"}
                      size="sm"
                      radius="xl"
                    />
                  </div>
                );
              })}
          </Stack>
        )}
      </Paper>
      <Paper withBorder p="md">
        <Group justify="space-between" mb="xs">
          <Text fw={600}>{t("Rivalry.Duels.Title")}</Text>
          {finished.length > 0 && (
            <Text size="sm">
              {Object.keys(score).length === 0
                ? t("Rivalry.Duels.AllDrawn")
                : Object.entries(score)
                    .map(([uid, n]) => `${nameOf(finished[0], uid)} ${n}`)
                    .join(" : ")}
            </Text>
          )}
        </Group>
        {duels.length === 0 ? (
          <Text size="sm" c="dimmed">
            {duelUid ? t("Rivalry.Duels.None") : t(`Rivalry.Levels.${reason ?? "noLevels"}`)}
          </Text>
        ) : (
          <Stack gap={4}>
            {duels.slice(0, 10).map((d) => {
              const winner = duelWinner(d);
              return (
                <Group key={d.id} justify="space-between" wrap="nowrap">
                  <Text size="sm">
                    {d.updatedAt > 0 && (
                      <Text span size="xs" c="dimmed" mr={6}>
                        {new Date(d.updatedAt).toLocaleDateString(i18n.language)}
                      </Text>
                    )}
                    {nameOf(d, d.white)} – {nameOf(d, d.black)}{" "}
                    <Badge
                      size="sm"
                      variant="light"
                      color={d.result === "*" ? "blue" : winner ? "teal" : "gray"}
                      tt="none"
                    >
                      {d.result === "*"
                        ? t("Rivalry.Duels.Running", { moves: d.moves.length })
                        : winner
                          ? t("Rivalry.Duels.Winner", { name: nameOf(d, winner) })
                          : t("Rivalry.Duels.Draw")}
                    </Badge>
                  </Text>
                  <Button
                    size="compact-xs"
                    variant="light"
                    leftSection={<IconChess size="0.8rem" />}
                    disabled={d.moves.length === 0}
                    onClick={() => void open(d)}
                  >
                    {t("Rivalry.OpenGame")}
                  </Button>
                </Group>
              );
            })}
          </Stack>
        )}
      </Paper>
    </SimpleGrid>
  );
}
