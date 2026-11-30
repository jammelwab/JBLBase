import { Button, Group, Paper, Text } from "@mantine/core";
import { IconRobot } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { coachNewGameAtom } from "@/components/coach/coachState";
import { activeTabAtom, gameInputColorAtom, tabsAtom } from "@/state/atoms";
import { createTab } from "@/utils/tabs";
import { makeRivalBot, rivalBotAtom } from "./rivalryBot";
import type { RivalGame, RivalPlayer } from "./rivalryGames";
import { h2hSpeeds } from "./rivalryStats";

/**
 * „Gegen {Rivale}-Bot spielen“ (1.2.51): öffnet eine Coach-Partie, in der
 * der Bot die Eröffnungen des Rivalen spielt, auf seiner Chess.com-Wertung.
 */
export default function RivalBotCard({
  games,
  me,
  opp,
  color,
}: {
  games: RivalGame[];
  me: RivalPlayer;
  opp: RivalPlayer;
  color: "white" | "black";
}) {
  const { t } = useTranslation();
  const setBot = useSetAtom(rivalBotAtom);
  const setTabs = useSetAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const setNewGame = useSetAtom(coachNewGameAtom);
  const setColor = useSetAtom(gameInputColorAtom);
  const pending = useAtomValue(rivalBotAtom);
  const navigate = useNavigate();
  const mine = me.chesscom.toLowerCase();
  const theirs = opp.chesscom.toLowerCase();
  const bot = useMemo(
    () => makeRivalBot(games, opp, mine, color, h2hSpeeds(games, mine, theirs)[0]),
    [games, opp, mine, theirs, color],
  );
  const known = bot.book.length > 0;

  async function play() {
    setBot(bot);
    setColor(color);
    const id = await createTab({
      tab: { name: t("Rivalry.Bot.TabName", { name: opp.name }), type: "play", coach: true },
      setTabs,
      setActiveTab,
    });
    setNewGame(id);
    void navigate({ to: "/" });
  }

  return (
    <Paper withBorder p="sm">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <div>
          <Text fw={600} size="sm">
            {t("Rivalry.Bot.Title", { name: opp.name })}
          </Text>
          <Text size="xs" c="dimmed">
            {t(`Rivalry.Bot.Desc.${color}`, { name: opp.name, elo: bot.elo })}
          </Text>
          {!known && (
            <Text size="xs" c="dimmed" mt={4}>
              {t("Rivalry.Bot.NoGames", { name: opp.name })}
            </Text>
          )}
          {pending && (
            <Text size="xs" c="grape" mt={4}>
              {t("Rivalry.Bot.Pending", { name: pending.name })}
            </Text>
          )}
        </div>
        <Button
          size="xs"
          color="grape"
          leftSection={<IconRobot size="1rem" />}
          onClick={() => void play()}
        >
          {t("Rivalry.Bot.Play")}
        </Button>
      </Group>
    </Paper>
  );
}
