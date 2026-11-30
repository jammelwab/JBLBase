import { Alert, ScrollArea, Stack } from "@mantine/core";
import { IconLock } from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import RivalryPanel from "./RivalryPanel";
import { canSeeRivalry } from "./rivalryStore";

// Rivalität (1.2.46, Standard Aaron gegen Ben): eigene Seite in der Seitenleiste, unter Insights.
// Nur für Admins und Konten mit dem Recht "rivalry".
export default function RivalryPage() {
  const { t } = useTranslation();
  const account = useAtomValue(cloudAccountAtom);
  return (
    <ScrollArea h="100%" px="md" py="sm">
      <Stack maw={1200} mx="auto">
        {canSeeRivalry(account) ? (
          <RivalryPanel />
        ) : (
          <Alert icon={<IconLock size="1rem" />} color="gray" mt="md">
            {t("Rivalry.NoAccess")}
          </Alert>
        )}
      </Stack>
    </ScrollArea>
  );
}
