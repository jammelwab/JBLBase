import { Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { IconUsers } from "@tabler/icons-react";
import { useAtom } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_PAIR, parsePair, type RivalPair, validChesscomName } from "./rivalryGames";
import { refreshRivalry, rivalryPlayersAtom } from "./rivalryStore";

type Draft = { name: string; chesscom: string }[];

/**
 * „Spieler ändern“ (1.2.48): wer in der Rivalität steht. Ohne Einstellung
 * Aaron gegen Ben; die Wahl bleibt auf dem Gerät.
 */
export default function PlayersButton() {
  const { t } = useTranslation();
  const [players, setPlayers] = useAtom(rivalryPlayersAtom);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>([]);

  const start = () => {
    setDraft(players.map((p) => ({ name: p.name, chesscom: p.chesscom })));
    setOpen(true);
  };
  const same =
    draft.length === 2 &&
    draft[0].chesscom.trim().toLowerCase() === draft[1].chesscom.trim().toLowerCase();
  const valid = draft.length === 2 && draft.every((d) => validChesscomName(d.chesscom)) && !same;

  function save(pair: RivalPair | null) {
    setPlayers(pair);
    setOpen(false);
    void refreshRivalry({ force: true });
  }

  const set = (i: number, key: "name" | "chesscom", value: string) =>
    setDraft(draft.map((d, j) => (j === i ? { ...d, [key]: value } : d)));

  return (
    <>
      <Button
        variant="default"
        data-tour="riv-players"
        leftSection={<IconUsers size="1rem" />}
        onClick={start}
      >
        {t("Rivalry.Players.Change")}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title={t("Rivalry.Players.Title")}>
        <Stack>
          <Text size="sm" c="dimmed">
            {t("Rivalry.Players.Desc")}
          </Text>
          {draft.map((d, i) => (
            <Group key={i} grow align="flex-start">
              <TextInput
                label={t("Rivalry.Players.Name", { n: i + 1 })}
                value={d.name}
                maxLength={30}
                onChange={(e) => set(i, "name", e.currentTarget.value)}
              />
              <TextInput
                label={t("Rivalry.Players.Chesscom")}
                value={d.chesscom}
                error={
                  d.chesscom && !validChesscomName(d.chesscom)
                    ? t("Rivalry.Players.Invalid")
                    : undefined
                }
                onChange={(e) => set(i, "chesscom", e.currentTarget.value)}
              />
            </Group>
          ))}
          {same && (
            <Text size="sm" c="red">
              {t("Rivalry.Players.Same")}
            </Text>
          )}
          <Group justify="space-between">
            <Button variant="subtle" onClick={() => save(null)}>
              {t("Rivalry.Players.Reset", {
                a: DEFAULT_PAIR[0].name,
                b: DEFAULT_PAIR[1].name,
              })}
            </Button>
            <Button disabled={!valid} onClick={() => save(parsePair(draft))}>
              {t("Rivalry.Players.Save")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
