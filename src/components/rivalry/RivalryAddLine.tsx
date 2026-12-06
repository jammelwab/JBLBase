import { Alert, Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconBookUpload } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import { loadOwnRepertoires, pickRepertoire } from "@/components/coach/coachPlan";
import { coachPathEventAtom } from "@/components/coach/coachPath";
import { lineText, lineTree } from "@/utils/gamesTree";
import { folderLabel } from "@/utils/repertoireFolders";
import {
  addLineToRepertoire,
  type Repertoire,
  repertoireVersionAtom,
  useMainOwner,
} from "@/utils/repertoires";
import { START_FEN } from "./RivalryBoard";

/** Repertoires, in die eine Linie geschrieben werden kann: eigene Dateien, keine geteilten. */
export function addLineTargets(all: readonly Repertoire[]): Repertoire[] {
  return all.filter((r) => !r.parts && !r.shared);
}

/**
 * Die Linie, die in der Vorbereitung gerade auf dem Brett steht, in ein Repertoire
 * übernehmen. Vorgeschlagen wird das Repertoire, das die Vorbereitung gerade zeigt;
 * was schon drin ist, wird nicht doppelt eingetragen.
 */
export default function RivalryAddLine({
  line,
  color,
}: {
  line: string[];
  color: "white" | "black";
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  return (
    <>
      <Button
        size="xs"
        variant="light"
        data-tour="riv-prep-addline"
        leftSection={<IconBookUpload size="1rem" />}
        disabled={line.length === 0}
        onClick={() => setOpened(true)}
      >
        {t("Rivalry.Prepare.AddLine.Button")}
      </Button>
      <AddLineModal opened={opened} onClose={() => setOpened(false)} line={line} color={color} />
    </>
  );
}

function AddLineModal({
  opened,
  onClose,
  line,
  color,
}: {
  opened: boolean;
  onClose: () => void;
  line: string[];
  color: "white" | "black";
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const coachPathEvent = useSetAtom(coachPathEventAtom);
  const owner = useMainOwner();
  const version = useAtomValue(repertoireVersionAtom);
  const { data } = useSWR(["rivalry-repertoires", version], loadOwnRepertoires, {
    revalidateOnFocus: false,
  });
  const targets = useMemo(() => addLineTargets(data ?? []), [data]);

  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Vorschlag: das Repertoire, das die Vorbereitung für diese Farbe zeigt
  useEffect(() => {
    if (!opened) return;
    const preferred =
      pickRepertoire(targets, color, owner) ?? targets.find((r) => r.color === color) ?? targets[0];
    setSelected(preferred?.file.path ?? null);
  }, [opened, targets, color, owner]);

  // Eine Liste, nach Spieler und Farbe gruppiert, Ordner als Pfad
  const options = useMemo(() => {
    const groups = new Map<string, { value: string; label: string }[]>();
    for (const r of targets) {
      const c = r.color === "white" ? t("Repertoire.White") : t("Repertoire.Black");
      const group = r.owner === owner ? c : `${r.owner} · ${c}`;
      const label = [folderLabel(r.folder), r.name].filter(Boolean).join(" › ");
      groups.set(group, [...(groups.get(group) ?? []), { value: r.file.path, label }]);
    }
    return [...groups].map(([group, items]) => ({ group, items }));
  }, [targets, owner, t]);

  const target = targets.find((r) => r.file.path === selected);
  const text = lineText(line, 0, "...");

  async function add() {
    if (!target || line.length === 0) return;
    const root = lineTree(START_FEN, 0, line);
    setSaving(true);
    try {
      const result = await addLineToRepertoire(
        target.file,
        root,
        line.map(() => 0),
        {
          withVariations: false,
          label: text,
        },
      );
      if (!result.ok) {
        notifications.show({
          color: "red",
          title: t("Repertoire.Add.Failed"),
          message: t("Repertoire.Add.DifferentStart"),
        });
        return;
      }
      if (result.added > 0) coachPathEvent("line");
      notifications.show({
        color: result.added > 0 ? "green" : "gray",
        title: target.name,
        message:
          result.added > 0
            ? t("Repertoire.Add.Added", { count: result.added })
            : t("Repertoire.Add.AlreadyThere"),
      });
      onClose();
    } catch (e) {
      notifications.show({
        color: "red",
        title: t("Repertoire.Add.Failed"),
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title={t("Rivalry.Prepare.AddLine.Title")}>
      <Stack>
        <Text size="sm">{text}</Text>
        {targets.length === 0 ? (
          <Alert color="blue">
            <Stack gap="xs">
              <Text size="sm">{t("Repertoire.Add.NoRepertoires")}</Text>
              <Group>
                <Button
                  size="xs"
                  onClick={() => {
                    onClose();
                    navigate({ to: "/repertoires" });
                  }}
                >
                  {t("Repertoire.Page.Open")}
                </Button>
              </Group>
            </Stack>
          </Alert>
        ) : (
          <Select
            label={t("Repertoire.Add.Target")}
            data={options}
            value={selected}
            onChange={setSelected}
            searchable
            allowDeselect={false}
            maxDropdownHeight={320}
            comboboxProps={{ withinPortal: true }}
          />
        )}
        {target && target.color !== color && (
          <Text size="xs" c="orange">
            {t("Rivalry.Prepare.AddLine.OtherColor")}
          </Text>
        )}
        <Text size="xs" c="dimmed">
          {t("Rivalry.Prepare.AddLine.Hint")}
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("Common.Cancel")}
          </Button>
          <Button onClick={add} loading={saving} disabled={!target || line.length === 0}>
            {t("Repertoire.Add.Button")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
