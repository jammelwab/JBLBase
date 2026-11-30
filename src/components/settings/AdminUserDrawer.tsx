import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  CopyButton,
  Drawer,
  Group,
  Modal,
  Progress,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconCheck, IconCopy, IconLock, IconLockOpen, IconTrash } from "@tabler/icons-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { coachTitleKey, levelProgress } from "@/components/coach/coachState";
import {
  adminDeleteUser,
  adminSetAllowed,
  adminSetDisabled,
  adminSetPermissions,
} from "@/utils/cloud/auth";
import {
  type AdminUser,
  accountLevel,
  PERMISSIONS,
  type Permission,
  type Perms,
} from "@/utils/cloud/permissions";
import {
  errorText,
  LEVEL_COLOR,
  LEVEL_LABEL,
  StatusBadges,
  useRelative,
  userLabel,
} from "./adminUserShared";
import classes from "./AdminUsers.module.css";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm" align="flex-start">
      <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>
        {label}
      </Text>
      <Text size="sm" ta="right" component="div" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
        {children}
      </Text>
    </Group>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap={6} className={classes.section}>
      <Text size="xs" fw={700} tt="uppercase" c="dimmed">
        {title}
      </Text>
      {children}
    </Stack>
  );
}

function Num({ label, value }: { label: string; value: string }) {
  return (
    <Stack gap={0}>
      <Text size="lg" fw={600}>
        {value}
      </Text>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
    </Stack>
  );
}

const OS_LABEL: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };

type Props = {
  user: AdminUser | null;
  self: boolean;
  onClose: () => void;
  /** Neuer Stand des Kontos; null, wenn es gelöscht wurde. */
  onChange: (uid: string, change: Partial<AdminUser> | null) => void;
};

// Detailansicht eines Kontos im Admin-Fenster (1.2.49).
export default function AdminUserDrawer({ user, self, onClose, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const relative = useRelative();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"admin" | "delete" | null>(null);
  const [typed, setTyped] = useState("");

  const n = (v: number) => v.toLocaleString(i18n.language);
  const date = (s: string | null) =>
    s ? new Date(s).toLocaleDateString(i18n.language, { dateStyle: "medium" }) : "–";
  const dayDate = (d: string) => (d ? date(`${d}T12:00:00`) : "–");

  const run = async (key: string, change: Partial<AdminUser> | null, call: () => Promise<void>) => {
    if (!user) return;
    const before = user;
    setBusy(key);
    setError(null);
    if (change) onChange(user.uid, change);
    try {
      await call();
      if (!change) onChange(user.uid, null);
    } catch (e) {
      if (change) onChange(user.uid, before);
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const setRoles = (admin: boolean, perms: Perms) =>
    user && run("perms", { admin, perms }, () => adminSetPermissions(user.uid, admin, perms));

  const togglePerm = (perm: Permission, on: boolean) => {
    if (!user) return;
    const perms: Perms = { ...user.perms };
    if (on) perms[perm] = true;
    else delete perms[perm];
    void setRoles(user.admin, perms);
  };

  const u = user;
  const x = u?.extras ?? null;
  const level = u ? accountLevel(u) : "user";
  const label = u ? userLabel(u) : "";
  const coach = x?.coachXp != null ? levelProgress(x.coachXp) : null;
  const deleteWord = t("Settings.Admin.UsersDeleteWord");

  return (
    <Drawer
      opened={!!u}
      onClose={onClose}
      position="right"
      size="md"
      title={
        u && (
          <Stack gap={4}>
            <Text fw={700} size="lg">
              {label}
              {self && (
                <Text span size="sm" c="dimmed">
                  {" "}
                  {t("Settings.Admin.UsersYou")}
                </Text>
              )}
            </Text>
            <Group gap={6}>
              <Badge size="sm" variant="light" color={LEVEL_COLOR[level]}>
                {t(LEVEL_LABEL[level])}
              </Badge>
              <StatusBadges u={u} />
            </Group>
          </Stack>
        )
      }
    >
      {u && (
        <Stack gap="md" data-admin-user-detail={u.uid}>
          {error && (
            <Alert color="red" title={t("Settings.Admin.UsersActionError")}>
              <Text size="xs">{error}</Text>
            </Alert>
          )}

          <Section title={t("Settings.Admin.UsersSection.Account")}>
            {u.email && (
              <Row label={t("Settings.Admin.UsersEmail")}>
                {u.email}
                {u.method === "email" && (
                  <Text span size="xs" c={u.emailVerified ? "teal" : "yellow"}>
                    {" "}
                    {u.emailVerified
                      ? t("Settings.Admin.UsersVerified")
                      : t("Settings.Admin.UsersUnverified")}
                  </Text>
                )}
              </Row>
            )}
            <Row label={t("Settings.Admin.UsersMethod")}>
              {u.method === "lichess" ? "Lichess" : t("Settings.Admin.UsersEmail")}
            </Row>
            <Row label={t("Settings.Admin.UsersCreated")}>{date(u.createdAt)}</Row>
            <Row label={t("Settings.Admin.UsersLastSeen")}>
              {date(u.lastSignIn)} ({relative(u.lastSignIn)})
            </Row>
            {x?.consentVersion && (
              <Row label={t("Settings.Admin.UsersConsent")}>
                {t("Settings.Admin.UsersConsentValue", {
                  version: x.consentVersion,
                  date: date(x.consentAt),
                })}
              </Row>
            )}
            <Row label="ID">
              <Group gap={4} justify="flex-end" wrap="nowrap">
                <Text size="xs" ff="monospace" truncate>
                  {u.uid}
                </Text>
                <CopyButton value={u.uid}>
                  {({ copied, copy }) => (
                    <ActionIcon size="sm" variant="subtle" onClick={copy} aria-label="ID">
                      {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                    </ActionIcon>
                  )}
                </CopyButton>
              </Group>
            </Row>
          </Section>

          <Section title={t("Settings.Admin.UsersSection.Linked")}>
            <Row label="Lichess">
              {x?.lichess || (u.method === "lichess" ? u.uid.slice(8) : null) ? (
                <Anchor
                  size="sm"
                  onClick={() =>
                    void openUrl(`https://lichess.org/@/${x?.lichess || u.uid.slice(8)}`).catch(
                      () => {},
                    )
                  }
                >
                  {x?.lichess || u.uid.slice(8)}
                </Anchor>
              ) : (
                "–"
              )}
            </Row>
            <Row label="Chess.com">
              {x?.chesscom ? (
                <Anchor
                  size="sm"
                  onClick={() =>
                    void openUrl(`https://www.chess.com/member/${x.chesscom}`).catch(() => {})
                  }
                >
                  {x.chesscom}
                </Anchor>
              ) : (
                "–"
              )}
            </Row>
          </Section>

          {x ? (
            <>
              <Section title={t("Settings.Admin.UsersSection.Coach")}>
                {coach ? (
                  <>
                    <Group justify="space-between">
                      <Text size="sm" fw={600}>
                        {t("Settings.Admin.UsersCoachLevel", { level: coach.level })} ·{" "}
                        {t(`Coach.Title.${coachTitleKey(coach.level)}`)}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {n(x.coachXp ?? 0)} XP
                      </Text>
                    </Group>
                    <Progress
                      size="sm"
                      color="grape"
                      value={coach.needed > 0 ? (coach.intoLevel / coach.needed) * 100 : 100}
                    />
                    <Row label={t("Settings.Admin.UsersStreak")}>
                      {t("Settings.Admin.UsersDays", { count: x.coachStreak ?? 0 })}
                    </Row>
                    <Row label={t("Settings.Admin.UsersCoachSeen")}>
                      {relative(x.coachUpdatedAt)}
                    </Row>
                  </>
                ) : (
                  <Text size="sm" c="dimmed">
                    {t("Settings.Admin.UsersNoCoach")}
                  </Text>
                )}
              </Section>

              <Section title={t("Settings.Admin.UsersSection.Usage", { days: 30 })}>
                <SimpleGrid cols={3} spacing="xs">
                  <Num
                    label={t("Settings.Admin.UsersActiveDays")}
                    value={n(x.activity.activeDays)}
                  />
                  <Num label={t("Settings.Admin.Reads")} value={n(x.activity.reads)} />
                  <Num label={t("Settings.Admin.Writes")} value={n(x.activity.writes)} />
                  <Num label={t("Settings.Admin.UsersRepertoires")} value={n(x.repertoires ?? 0)} />
                  <Num label={t("Settings.Admin.UsersCards")} value={n(x.cards ?? 0)} />
                  <Num
                    label={t("Settings.Admin.UsersDevices")}
                    value={n(x.activity.devices.length)}
                  />
                </SimpleGrid>
                {x.activity.devices.map((d, i) => (
                  <Row
                    key={d.id}
                    label={`${t("Settings.Admin.UsersDevice", { n: i + 1 })}: ${
                      d.os ? (OS_LABEL[d.os] ?? d.os) : "?"
                    }`}
                  >
                    {d.version ? `JBLBase ${d.version}` : t("Settings.Admin.UsersVersionUnknown")}
                    <Text span size="xs" c="dimmed">
                      {" · "}
                      {dayDate(d.lastDay)}
                    </Text>
                  </Row>
                ))}
              </Section>
            </>
          ) : (
            <Text size="xs" c="dimmed">
              {t("Settings.Admin.UsersNoExtras")}
            </Text>
          )}

          <Section title={t("Settings.Admin.UsersSection.Rights")}>
            <Switch
              color="orange"
              label={t("Settings.Cloud.RoleAdmin")}
              description={
                self ? t("Settings.Admin.UsersSelfAdmin") : t("Settings.Admin.UsersAdminDesc")
              }
              checked={u.admin}
              disabled={self || busy !== null}
              onChange={(e) => {
                if (e.currentTarget.checked) setConfirm("admin");
                else void setRoles(false, u.perms);
              }}
            />
            {PERMISSIONS.map((p) => (
              <Switch
                key={p}
                color="grape"
                label={t(`Settings.Cloud.Perm.${p}`)}
                description={t(`Settings.Cloud.Perm.${p}.Desc`)}
                // Admins haben jedes Recht
                checked={u.admin || u.perms[p] === true}
                disabled={u.admin || busy !== null}
                onChange={(e) => togglePerm(p, e.currentTarget.checked)}
              />
            ))}
          </Section>

          <Section title={t("Settings.Admin.UsersSection.Access")}>
            <Group justify="space-between" wrap="nowrap">
              <Text size="sm">
                {u.admin
                  ? t("Settings.Admin.UsersAccessAdmin")
                  : u.allowed
                    ? t("Settings.Admin.UsersAccessOn")
                    : t("Settings.Admin.UsersAccessOff")}
              </Text>
              {!u.admin && (
                <Button
                  size="xs"
                  style={{ flexShrink: 0 }}
                  variant={u.allowed ? "default" : "filled"}
                  color={u.allowed ? undefined : "teal"}
                  loading={busy === "allowed"}
                  disabled={
                    busy !== null || (u.method === "email" && !u.allowed && !u.emailVerified)
                  }
                  onClick={() =>
                    void run("allowed", { allowed: !u.allowed }, () =>
                      adminSetAllowed(u.uid, !u.allowed),
                    )
                  }
                >
                  {u.allowed ? t("Settings.Admin.UsersRevoke") : t("Settings.Admin.UsersAllow")}
                </Button>
              )}
            </Group>
            {u.method === "email" && !u.emailVerified && !u.allowed && (
              <Text size="xs" c="dimmed">
                {t("Settings.Admin.UsersAllowNeedsVerify")}
              </Text>
            )}
          </Section>

          {!self && (
            <Stack gap="xs" className={classes.danger}>
              <Text size="xs" fw={700} tt="uppercase" c="red">
                {t("Settings.Admin.UsersSection.Danger")}
              </Text>
              {u.admin ? (
                <Text size="xs" c="dimmed">
                  {t("Settings.Admin.UsersAdminProtected")}
                </Text>
              ) : (
                <Group grow>
                  <Tooltip label={t("Settings.Admin.UsersDisableDesc")} multiline w={240} withArrow>
                    <Button
                      size="xs"
                      variant="light"
                      color={u.disabled ? "teal" : "yellow"}
                      leftSection={u.disabled ? <IconLockOpen size={14} /> : <IconLock size={14} />}
                      loading={busy === "disabled"}
                      disabled={busy !== null}
                      onClick={() =>
                        void run("disabled", { disabled: !u.disabled }, () =>
                          adminSetDisabled(u.uid, !u.disabled),
                        )
                      }
                    >
                      {u.disabled
                        ? t("Settings.Admin.UsersEnable")
                        : t("Settings.Admin.UsersDisable")}
                    </Button>
                  </Tooltip>
                  <Button
                    size="xs"
                    variant="light"
                    color="red"
                    leftSection={<IconTrash size={14} />}
                    loading={busy === "delete"}
                    disabled={busy !== null}
                    onClick={() => setConfirm("delete")}
                  >
                    {t("Settings.Admin.UsersDelete")}
                  </Button>
                </Group>
              )}
            </Stack>
          )}
        </Stack>
      )}

      <Modal
        opened={confirm === "admin"}
        onClose={() => setConfirm(null)}
        title={t("Settings.Admin.UsersMakeAdmin")}
        centered
      >
        <Stack>
          <Text size="sm">{t("Settings.Admin.UsersMakeAdminText", { name: label })}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirm(null)}>
              {t("Common.Cancel")}
            </Button>
            <Button
              color="orange"
              onClick={() => {
                if (u) void setRoles(true, u.perms);
                setConfirm(null);
              }}
            >
              {t("Settings.Admin.UsersMakeAdmin")}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={confirm === "delete"}
        onClose={() => setConfirm(null)}
        title={t("Settings.Admin.UsersDeleteTitle", { name: label })}
        centered
      >
        <Stack>
          <Text size="sm">{t("Settings.Admin.UsersDeleteText")}</Text>
          <TextInput
            label={t("Settings.Admin.UsersDeleteType", { word: deleteWord })}
            value={typed}
            onChange={(e) => setTyped(e.currentTarget.value)}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirm(null)}>
              {t("Common.Cancel")}
            </Button>
            <Button
              color="red"
              disabled={typed.trim().toLowerCase() !== deleteWord.toLowerCase()}
              onClick={() => {
                setConfirm(null);
                setTyped("");
                // Nach dem Löschen fällt das Konto aus der Liste, die Ansicht schließt sich
                if (u) void run("delete", null, () => adminDeleteUser(u.uid));
              }}
            >
              {t("Settings.Admin.UsersDelete")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Drawer>
  );
}
