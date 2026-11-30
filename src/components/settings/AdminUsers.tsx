import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  Group,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { IconChevronRight, IconRefresh, IconSearch, IconUsers } from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { levelProgress } from "@/components/coach/coachState";
import { adminListUsers } from "@/utils/cloud/auth";
import {
  type AdminUser,
  accountLevel,
  filterUsers,
  matchesFilter,
  USER_FILTERS,
  type UserFilter,
} from "@/utils/cloud/permissions";
import { cloudAccountAtom } from "@/utils/cloud/sync";
import AdminUserDrawer from "./AdminUserDrawer";
import classes from "./AdminUsers.module.css";
import {
  errorText,
  initials,
  LEVEL_COLOR,
  LEVEL_LABEL,
  StatusBadges,
  useRelative,
  userLabel,
} from "./adminUserShared";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={600} size="lg">
        {value}
      </Text>
    </Stack>
  );
}

// Admin-Fenster (1.2.35, neu in 1.2.49): eine schmale Liste aller Konten mit
// den wichtigsten Infos; ein Klick öffnet die Detailansicht mit Rechten,
// Coach, Nutzung, Geräten, Freigabe, Sperren und Löschen. Liste und
// Änderungen laufen über Functions, die nur Admins aufrufen dürfen.
export default function AdminUsers() {
  const { t } = useTranslation();
  const me = useAtomValue(cloudAccountAtom);
  const relative = useRelative();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const [openUid, setOpenUid] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await adminListUsers());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => filterUsers(users ?? [], query, filter), [users, query, filter]);
  const count = (f: UserFilter) => (users ?? []).filter((u) => matchesFilter(u, f)).length;
  const active30 = (users ?? []).filter((u) => (u.extras?.activity.activeDays ?? 0) > 0).length;
  const opened = users?.find((u) => u.uid === openUid) ?? null;

  const update = (uid: string, change: Partial<AdminUser> | null) =>
    setUsers(
      (list) =>
        list?.flatMap((u) => (u.uid !== uid ? [u] : change ? [{ ...u, ...change }] : [])) ?? null,
    );

  return (
    <Card withBorder radius="md" p="md" data-admin-users>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <IconUsers size={24} />
            <Stack gap={0}>
              <Text fw={600}>{t("Settings.Admin.Users")}</Text>
              <Text size="xs" c="dimmed">
                {t("Settings.Admin.UsersDesc")}
              </Text>
            </Stack>
          </Group>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconRefresh size="0.9rem" />}
            loading={loading}
            onClick={() => void load()}
          >
            {t("Settings.Admin.Reload")}
          </Button>
        </Group>

        {users && (
          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
            <Stat label={t("Settings.Admin.Accounts")} value={users.length} />
            <Stat label={t("Settings.Admin.UsersActive30")} value={active30} />
            <Stat label={t("Settings.Admin.UsersFilter.notListed")} value={count("notListed")} />
            <Stat label={t("Settings.Admin.UsersFilter.disabled")} value={count("disabled")} />
          </SimpleGrid>
        )}

        <TextInput
          size="xs"
          leftSection={<IconSearch size="0.9rem" />}
          placeholder={t("Settings.Admin.UsersSearch")}
          aria-label={t("Settings.Admin.UsersSearch")}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
        {users && (
          <Chip.Group value={filter} onChange={(v) => setFilter(v as UserFilter)}>
            <Group gap={6}>
              {USER_FILTERS.map((f) => (
                <Chip key={f} value={f} size="xs" variant="light">
                  {t(`Settings.Admin.UsersFilter.${f}`)} ({count(f)})
                </Chip>
              ))}
            </Group>
          </Chip.Group>
        )}

        {error && (
          <Alert color="red" title={t("Settings.Admin.UsersError")}>
            {t("Settings.Admin.UsersErrorHint")}
            <Text size="xs" c="dimmed" mt={4}>
              {error}
            </Text>
          </Alert>
        )}

        {users && (
          <Stack gap={0} className={classes.list}>
            {shown.map((u) => {
              const level = accountLevel(u);
              const label = userLabel(u);
              const x = u.extras;
              const handles = [
                u.method === "lichess"
                  ? t("Settings.Admin.UsersViaLichess")
                  : u.name
                    ? u.email
                    : null,
                x?.lichess && u.method !== "lichess" ? `Lichess: ${x.lichess}` : null,
                x?.chesscom ? `Chess.com: ${x.chesscom}` : null,
              ].filter(Boolean);
              return (
                <UnstyledButton
                  key={u.uid}
                  className={classes.row}
                  data-admin-user={u.uid}
                  data-disabled={u.disabled || undefined}
                  onClick={() => setOpenUid(u.uid)}
                >
                  <Group wrap="nowrap" gap="sm">
                    <Avatar color={LEVEL_COLOR[level]} radius="xl" size="md">
                      {initials(label)}
                    </Avatar>
                    <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                      <Group gap={6} wrap="wrap">
                        <Text size="sm" fw={600} truncate>
                          {label}
                        </Text>
                        {u.uid === me?.uid && (
                          <Text span size="xs" c="dimmed">
                            {t("Settings.Admin.UsersYou")}
                          </Text>
                        )}
                        <Badge size="xs" variant="light" color={LEVEL_COLOR[level]}>
                          {t(LEVEL_LABEL[level])}
                        </Badge>
                        <StatusBadges u={u} />
                      </Group>
                      {handles.length > 0 && (
                        <Text size="xs" c="dimmed" truncate>
                          {handles.join(" · ")}
                        </Text>
                      )}
                    </Stack>
                    <Stack gap={0} align="flex-end" className={classes.meta}>
                      <Text size="xs">
                        {x?.coachXp != null
                          ? t("Settings.Admin.UsersCoachLevel", {
                              level: levelProgress(x.coachXp).level,
                            })
                          : ""}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {relative(u.lastSignIn)}
                      </Text>
                    </Stack>
                    <IconChevronRight size={16} opacity={0.5} />
                  </Group>
                </UnstyledButton>
              );
            })}
          </Stack>
        )}
        {users && shown.length === 0 && (
          <Text size="sm" c="dimmed">
            {t("Settings.Admin.UsersNone")}
          </Text>
        )}
        <Text size="xs" c="dimmed">
          {t("Settings.Admin.UsersHint")}
        </Text>
      </Stack>

      <AdminUserDrawer
        // Neues Konto: Meldungen und Nachfragen vom vorigen weg
        key={openUid ?? ""}
        user={opened}
        self={opened?.uid === me?.uid}
        onClose={() => setOpenUid(null)}
        onChange={update}
      />
    </Card>
  );
}
