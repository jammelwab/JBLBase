import { BarChart } from "@mantine/charts";
import {
  Alert,
  Badge,
  Button,
  Card,
  Code,
  Group,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconChartBar, IconRefresh } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type AdminAnalytics as AnalyticsData,
  type AnalyticsEntry,
  analyticsErrorKey,
  flagOf,
  stickiness,
} from "@/utils/cloud/adminAnalytics";
import { fetchAdminAnalytics } from "@/utils/cloud/auth";

type Ready = Extract<AnalyticsData, { configured: true }>;

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="xl" fw={600}>
        {value}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
    </Stack>
  );
}

/** A ranked list with one thin bar per row (magnitude, one hue). */
function Ranking({
  title,
  entries,
  label = (k) => k,
  value = (e) => e.users,
  unit,
  max = 8,
}: {
  title: string;
  entries: AnalyticsEntry[];
  label?: (key: string) => string;
  value?: (e: AnalyticsEntry) => number;
  unit: string;
  max?: number;
}) {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
  const top = Math.max(1, ...entries.map(value));
  const shown = all ? entries : entries.slice(0, max);
  return (
    <Stack gap={6}>
      <Text fw={500} size="sm">
        {title}
      </Text>
      {entries.length === 0 && (
        <Text size="xs" c="dimmed">
          {t("Settings.Analytics.NoData")}
        </Text>
      )}
      {shown.map((e) => (
        <Stack key={e.key} gap={2}>
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Text size="xs" truncate>
              {label(e.key)}
            </Text>
            <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
              {value(e).toLocaleString(i18n.language)} {unit}
            </Text>
          </Group>
          <Progress size="sm" value={(value(e) / top) * 100} aria-hidden />
        </Stack>
      ))}
      {entries.length > max && (
        <Button size="compact-xs" variant="subtle" onClick={() => setAll(!all)}>
          {all
            ? t("Settings.Analytics.ShowLess")
            : t("Settings.Analytics.ShowAll", { total: entries.length })}
        </Button>
      )}
    </Stack>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Stack gap="sm">
      <Text fw={600}>{title}</Text>
      {children}
    </Stack>
  );
}

function Setup({ onSave, saving }: { onSave: (id: string) => void; saving: boolean }) {
  const { t } = useTranslation();
  const [id, setId] = useState("");
  const valid = /^\d{5,15}$/.test(id.trim());
  return (
    <Alert color="blue" title={t("Settings.Analytics.SetupTitle")}>
      <Stack gap="xs">
        <Text size="sm">{t("Settings.Analytics.SetupText")}</Text>
        <Group gap="xs" align="flex-end">
          <TextInput
            size="xs"
            label={t("Settings.Analytics.PropertyId")}
            placeholder="123456789"
            value={id}
            onChange={(e) => setId(e.currentTarget.value)}
          />
          <Button size="xs" disabled={!valid} loading={saving} onClick={() => onSave(id.trim())}>
            {t("Settings.Analytics.Save")}
          </Button>
        </Group>
      </Stack>
    </Alert>
  );
}

export function AnalyticsDashboard({ data }: { data: Ready }) {
  const { t, i18n } = useTranslation();
  const n = (v: number) => v.toLocaleString(i18n.language);
  const countries = useMemo(() => {
    try {
      return new Intl.DisplayNames([i18n.language], { type: "region" });
    } catch {
      return null;
    }
  }, [i18n.language]);
  const countryLabel = (code: string) => {
    const name = /^[A-Z]{2}$/.test(code)
      ? (countries?.of(code) ?? code)
      : t("Settings.Analytics.Unknown");
    return `${flagOf(code)} ${name}`.trim();
  };
  const notSet = (k: string) =>
    k === "(not set)" || k === "?" ? t("Settings.Analytics.Unknown") : k;
  const eventLabel = (k: string) => t(`Settings.Analytics.Event.${k}`, { defaultValue: k });
  const u = data.users;
  const minutes = Math.round(u.engagementPerUser / 60);
  const crashColor =
    data.stability.crashFree >= 99 ? "teal" : data.stability.crashFree >= 95 ? "yellow" : "red";
  const daily = data.daily.map((d) => ({ ...d, label: d.day.slice(5) }));

  return (
    <Stack gap="xl">
      {data.missing.length > 0 && (
        <Alert color="yellow" title={t("Settings.Analytics.MissingTitle")}>
          <Text size="sm">{t("Settings.Analytics.MissingText")}</Text>
          <Group gap={6} mt={6}>
            {data.missing.map((m) => (
              <Badge key={m.name} variant="light" color="gray">
                {m.name} · {t(`Settings.Analytics.Scope.${m.scope}`)}
              </Badge>
            ))}
          </Group>
        </Alert>
      )}

      <Section title={t("Settings.Analytics.Users")}>
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <Tile label={t("Settings.Analytics.Dau")} value={n(u.day)} />
          <Tile label={t("Settings.Analytics.Wau")} value={n(u.week)} />
          <Tile
            label={t("Settings.Analytics.Mau")}
            value={n(u.month)}
            hint={t("Settings.Analytics.Stickiness", { percent: stickiness(u.day, u.month) })}
          />
          <Tile
            label={t("Settings.Analytics.New")}
            value={n(u.newUsers)}
            hint={t("Settings.Analytics.Returning", { count: u.returning })}
          />
          <Tile label={t("Settings.Analytics.Sessions")} value={n(u.sessions)} />
          <Tile
            label={t("Settings.Analytics.Engagement")}
            value={t("Settings.Analytics.Minutes", { count: minutes })}
            hint={t("Settings.Analytics.EngagementHint")}
          />
        </SimpleGrid>
        {daily.length > 0 && (
          <BarChart
            h={160}
            data={daily}
            dataKey="label"
            series={[{ name: "users", label: t("Settings.Analytics.DailyUsers"), color: "blue.6" }]}
            barProps={{ radius: [4, 4, 0, 0] }}
            gridAxis="y"
            tickLine="none"
            withLegend={false}
            aria-label={t("Settings.Analytics.DailyUsers")}
          />
        )}
      </Section>

      <Section title={t("Settings.Analytics.Stability")}>
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <Stack gap={2}>
            <Text size="xs" c="dimmed">
              {t("Settings.Analytics.CrashFree")}
            </Text>
            <Group gap="xs">
              <Text size="xl" fw={600}>
                {data.stability.crashFree.toLocaleString(i18n.language)} %
              </Text>
              <Badge color={crashColor} variant="light">
                {t(`Settings.Analytics.Health.${crashColor}`)}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed">
              {t("Settings.Analytics.CrashUsers", { count: data.stability.crashUsers })}
            </Text>
          </Stack>
          {data.stability.events
            .filter((e) => e.key !== "app_crash")
            .map((e) => (
              <Tile
                key={e.key}
                label={eventLabel(e.key)}
                value={n(e.count ?? 0)}
                hint={t("Settings.Analytics.AffectedUsers", { count: e.users })}
              />
            ))}
        </SimpleGrid>
        {data.stability.byVersion.length > 0 && (
          <Table striped withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("Settings.Analytics.Version")}</Table.Th>
                <Table.Th ta="right">{t("Settings.Analytics.Crashes")}</Table.Th>
                <Table.Th ta="right">{t("Settings.Analytics.Errors")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.stability.byVersion.map((v) => (
                <Table.Tr key={v.version}>
                  <Table.Td>{notSet(v.version)}</Table.Td>
                  <Table.Td ta="right">{n(v.crashes)}</Table.Td>
                  <Table.Td ta="right">{n(v.errors)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        {data.stability.kinds.length > 0 && (
          <Ranking
            title={t("Settings.Analytics.ErrorKinds")}
            entries={data.stability.kinds}
            value={(e) => e.count ?? 0}
            unit={t("Settings.Analytics.Times")}
          />
        )}
      </Section>

      <Section title={t("Settings.Analytics.Audience")}>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
          <Ranking
            title={t("Settings.Analytics.Countries")}
            entries={data.countries}
            label={countryLabel}
            unit={t("Settings.Analytics.UsersUnit")}
          />
          <Ranking
            title={t("Settings.Analytics.Versions")}
            entries={data.versions}
            label={notSet}
            unit={t("Settings.Analytics.UsersUnit")}
          />
          <Ranking
            title={t("Settings.Analytics.Systems")}
            entries={data.systems}
            label={notSet}
            unit={t("Settings.Analytics.UsersUnit")}
          />
          <Ranking
            title={t("Settings.Analytics.Languages")}
            entries={data.languages}
            label={notSet}
            unit={t("Settings.Analytics.UsersUnit")}
          />
          {data.accounts.length > 0 && (
            <Ranking
              title={t("Settings.Analytics.AccountKinds")}
              entries={data.accounts}
              label={(k) => t(`Settings.Analytics.Account.${k}`, { defaultValue: notSet(k) })}
              unit={t("Settings.Analytics.UsersUnit")}
            />
          )}
        </SimpleGrid>
      </Section>

      <Section title={t("Settings.Analytics.Usage")}>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
          <Ranking
            title={t("Settings.Analytics.Features")}
            entries={data.features}
            label={eventLabel}
            value={(e) => e.users}
            unit={t("Settings.Analytics.UsersUnit")}
            max={12}
          />
          <Ranking
            title={t("Settings.Analytics.Pages")}
            entries={data.pages}
            label={(k) => t(`Settings.Analytics.Page.${k}`, { defaultValue: notSet(k) })}
            value={(e) => e.count ?? 0}
            unit={t("Settings.Analytics.Views")}
            max={12}
          />
        </SimpleGrid>
      </Section>
    </Stack>
  );
}

// Nutzungsstatistik (1.2.54): Zahlen aus Google Analytics für alle, die die
// anonyme Statistik eingeschaltet haben, auch ohne Konto. Die Function
// adminAnalytics fragt die Data API ab; nur Admins dürfen sie aufrufen.
export default function AdminAnalytics() {
  const { t } = useTranslation();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ key: string; detail: string } | null>(null);

  const load = useCallback(async (opts: { propertyId?: string; fresh?: boolean } = {}) => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAdminAnalytics(opts));
    } catch (e) {
      setError({ key: analyticsErrorKey(e), detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card withBorder radius="md" p="md" data-admin-analytics>
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <IconChartBar size={24} />
            <Stack gap={0}>
              <Text fw={600}>{t("Settings.Analytics.Title")}</Text>
              <Text size="xs" c="dimmed">
                {data?.configured
                  ? t("Settings.Analytics.Desc", { days: data.days })
                  : t("Settings.Analytics.DescShort")}
              </Text>
            </Stack>
          </Group>
          <Tooltip label={t("Settings.Analytics.ReloadHint")}>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconRefresh size="0.9rem" />}
              loading={loading}
              onClick={() => void load({ fresh: true })}
            >
              {t("Settings.Admin.Reload")}
            </Button>
          </Tooltip>
        </Group>

        {error && (
          <Alert color="red" title={t("Settings.Analytics.ErrorTitle")}>
            <Text size="sm">{t(`Settings.Analytics.Error.${error.key}`)}</Text>
            <Code mt={4} block>
              {error.detail}
            </Code>
          </Alert>
        )}

        {data && !data.configured && (
          <Setup saving={loading} onSave={(propertyId) => void load({ propertyId })} />
        )}
        {data?.configured && <AnalyticsDashboard data={data} />}
      </Stack>
    </Card>
  );
}
