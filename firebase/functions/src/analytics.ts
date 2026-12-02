// Nutzungsstatistik im Admin-Fenster (1.2.54): die Function fragt die
// Google Analytics Data API ab und gibt dem Admin-Fenster fertige Zahlen.
// Die Daten selbst schickt die App nur mit eingeschalteter Statistik
// (src/utils/usageStats.ts); hier wird nur zusammengefasst gelesen.
//
// Hier stehen nur die reinen Hilfsfunktionen, damit sie testbar sind.

/** Wie viele Tage die Statistik zurückschaut (GA4: "28 Tage"). */
export const ANALYTICS_DAYS = 28;

/** Ereignisse, die für Stabilität stehen. */
export const STABILITY_EVENTS = [
    "app_crash",
    "app_error",
    "engine_error",
    "sync_error",
    "download_error",
] as const;

/** Ereignisse, die nur Technik sind und nicht als Funktion zählen. */
const TECH_EVENTS = new Set<string>([
    ...STABILITY_EVENTS,
    "page_view",
    "app_open",
    "session_start",
    "first_visit",
    "user_engagement",
    "sync_run",
    "sync_paused",
    "engine_start",
    "eval_cache_day",
]);

/** Benutzerdefinierte Dimensionen, die die App sendet (müssen in GA4 angelegt sein). */
export const CUSTOM_DIMENSIONS = {
    version: "customUser:app_version",
    language: "customUser:app_language",
    account: "customUser:account",
    osVersion: "customUser:os_version",
    errorName: "customEvent:error_name",
} as const;

export type ReportRequest = {
    dateRanges: { startDate: string; endDate: string }[];
    dimensions?: { name: string }[];
    metrics: { name: string }[];
    dimensionFilter?: unknown;
    orderBys?: unknown[];
    limit?: number;
};

export type ReportRow = {
    dimensionValues?: { value?: string }[];
    metricValues?: { value?: string }[];
};
export type Report = { rows?: ReportRow[] };

/** Eine Zeile mit Namen und Zahlen, für die Listen im Admin-Fenster. */
export type Entry = { key: string; users: number; count?: number };

export type DayEntry = { day: string; users: number; newUsers: number };

export type AnalyticsResult = {
    configured: true;
    days: number;
    /** Benutzerdefinierte Dimensionen, die in GA4 noch fehlen. */
    missing: MissingDimension[];
    users: {
        day: number;
        week: number;
        month: number;
        newUsers: number;
        sessions: number;
        /** Sekunden aktive Nutzung je Nutzer im Zeitraum. */
        engagementPerUser: number;
        returning: number;
    };
    daily: DayEntry[];
    countries: Entry[];
    systems: Entry[];
    versions: Entry[];
    languages: Entry[];
    accounts: Entry[];
    features: Entry[];
    pages: Entry[];
    stability: {
        /** Nutzer mit mindestens einem Absturz einer Seite. */
        crashUsers: number;
        /** Anteil ohne Absturz, 0–100 (eine Nachkommastelle). */
        crashFree: number;
        events: Entry[];
        /** Abstürze und Fehler je App-Version (wenn app_version angelegt ist). */
        byVersion: { version: string; crashes: number; errors: number; users: number }[];
        /** Fehlerarten (wenn error_name angelegt ist). */
        kinds: Entry[];
    };
};

export type AnalyticsNotConfigured = { configured: false };

/** Eine GA4-Property-ID ist eine reine Zahl (nicht die "G-..."-Mess-ID). */
export function parsePropertyId(v: unknown): string | null {
    if (typeof v !== "string" && typeof v !== "number") return null;
    const s = String(v)
        .trim()
        .replace(/^properties\//, "");
    return /^\d{5,15}$/.test(s) ? s : null;
}

const range = (days: number) => [{ startDate: `${days - 1}daysAgo`, endDate: "today" }];

function byUsers(limit: number, dims: string[], metrics = ["activeUsers"]): ReportRequest {
    return {
        dateRanges: range(ANALYTICS_DAYS),
        dimensions: dims.map((name) => ({ name })),
        metrics: metrics.map((name) => ({ name })),
        orderBys: [{ metric: { metricName: metrics[0] }, desc: true }],
        limit,
    };
}

function inList(field: string, values: readonly string[]) {
    return { filter: { fieldName: field, inListFilter: { values: [...values] } } };
}

/** Name → Report. Was eine fehlende Dimension braucht, fällt weg. */
export function buildReports(available: Set<string>): Record<string, ReportRequest> {
    const has = (d: string) => available.has(d);
    const reports: Record<string, ReportRequest> = {
        totals: {
            dateRanges: range(ANALYTICS_DAYS),
            metrics: [
                "active1DayUsers",
                "active7DayUsers",
                "active28DayUsers",
                "newUsers",
                "sessions",
                "userEngagementDuration",
                "activeUsers",
            ].map((name) => ({ name })),
        },
        daily: {
            dateRanges: range(ANALYTICS_DAYS),
            dimensions: [{ name: "date" }],
            metrics: [{ name: "activeUsers" }, { name: "newUsers" }],
            orderBys: [{ dimension: { dimensionName: "date" } }],
            limit: ANALYTICS_DAYS + 1,
        },
        countries: byUsers(40, ["countryId"]),
        systems: byUsers(20, [
            has(CUSTOM_DIMENSIONS.osVersion) ? CUSTOM_DIMENSIONS.osVersion : "operatingSystem",
        ]),
        events: byUsers(100, ["eventName"], ["eventCount", "totalUsers"]),
        pages: byUsers(30, ["pageTitle"], ["screenPageViews", "totalUsers"]),
        returning: byUsers(5, ["newVsReturning"]),
        languages: byUsers(20, [
            has(CUSTOM_DIMENSIONS.language) ? CUSTOM_DIMENSIONS.language : "language",
        ]),
    };
    // Die Seiten-Ereignisse zählen nur, wenn sie einen Titel haben
    reports.pages.dimensionFilter = inList("eventName", ["page_view"]);
    if (has(CUSTOM_DIMENSIONS.version)) {
        reports.versions = byUsers(20, [CUSTOM_DIMENSIONS.version]);
        reports.stabilityByVersion = {
            ...byUsers(100, [CUSTOM_DIMENSIONS.version, "eventName"], ["eventCount", "totalUsers"]),
            dimensionFilter: inList("eventName", ["app_crash", "app_error"]),
        };
    }
    if (has(CUSTOM_DIMENSIONS.account)) reports.accounts = byUsers(5, [CUSTOM_DIMENSIONS.account]);
    if (has(CUSTOM_DIMENSIONS.errorName)) {
        reports.errorKinds = {
            ...byUsers(20, [CUSTOM_DIMENSIONS.errorName], ["eventCount", "totalUsers"]),
            dimensionFilter: inList("eventName", ["app_crash", "app_error"]),
        };
    }
    return reports;
}

export type MissingDimension = { name: string; scope: "user" | "event" };

/** Was von den benutzerdefinierten Dimensionen in GA4 noch fehlt (für den Hinweis). */
export function missingDimensions(available: Set<string>): MissingDimension[] {
    return Object.values(CUSTOM_DIMENSIONS)
        .filter((d) => !available.has(d))
        .map((d) => ({
            name: d.split(":")[1],
            scope: d.startsWith("customUser:") ? ("user" as const) : ("event" as const),
        }));
}

/** Die apiNames aus der Antwort von getMetadata. */
export function availableDimensions(metadata: unknown): Set<string> {
    const out = new Set<string>();
    const dims = (metadata as { dimensions?: unknown })?.dimensions;
    if (!Array.isArray(dims)) return out;
    for (const d of dims) {
        const name = (d as { apiName?: unknown })?.apiName;
        if (typeof name === "string") out.add(name);
    }
    return out;
}

function num(v: string | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function rows(report: Report | undefined): ReportRow[] {
    return Array.isArray(report?.rows) ? report.rows : [];
}

function dim(row: ReportRow, i = 0): string {
    const v = row.dimensionValues?.[i]?.value;
    return typeof v === "string" && v.length > 0 ? v.slice(0, 60) : "(not set)";
}

function met(row: ReportRow, i = 0): number {
    return num(row.metricValues?.[i]?.value);
}

/** Zeilen mit einer Dimension und Nutzern (erste Kennzahl). */
export function entries(report: Report | undefined): Entry[] {
    return rows(report).map((r) => ({ key: dim(r), users: met(r) }));
}

/** Zeilen mit einer Dimension, Anzahl (erste Kennzahl) und Nutzern (zweite). */
function counted(report: Report | undefined): Entry[] {
    return rows(report).map((r) => ({ key: dim(r), count: met(r, 0), users: met(r, 1) }));
}

/** "20261201" → "2026-12-01". */
function isoDay(d: string): string {
    return /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d;
}

/** Fertige Zahlen aus den Reports (Namen wie in `buildReports`). */
export function summarize(
    reports: Record<string, Report | undefined>,
    missing: MissingDimension[],
): AnalyticsResult {
    const totals = rows(reports.totals)[0];
    const t = (i: number) => (totals ? met(totals, i) : 0);
    const month = t(2);
    const activeInRange = t(6) || month;
    const events = counted(reports.events);
    const crashUsers = events.find((e) => e.key === "app_crash")?.users ?? 0;
    const returning = entries(reports.returning).find((e) => e.key === "returning")?.users ?? 0;

    const byVersion = new Map<string, { crashes: number; errors: number; users: number }>();
    for (const r of rows(reports.stabilityByVersion)) {
        const v = dim(r, 0);
        const e = byVersion.get(v) ?? { crashes: 0, errors: 0, users: 0 };
        if (dim(r, 1) === "app_crash") {
            e.crashes += met(r, 0);
            e.users += met(r, 1);
        } else e.errors += met(r, 0);
        byVersion.set(v, e);
    }

    return {
        configured: true,
        days: ANALYTICS_DAYS,
        missing,
        users: {
            day: t(0),
            week: t(1),
            month,
            newUsers: t(3),
            sessions: t(4),
            engagementPerUser: activeInRange > 0 ? Math.round(t(5) / activeInRange) : 0,
            returning,
        },
        daily: rows(reports.daily)
            .map((r) => ({ day: isoDay(dim(r)), users: met(r, 0), newUsers: met(r, 1) }))
            .sort((a, b) => a.day.localeCompare(b.day)),
        countries: entries(reports.countries),
        systems: entries(reports.systems),
        versions: entries(reports.versions).sort((a, b) =>
            b.key.localeCompare(a.key, "en", { numeric: true }),
        ),
        languages: entries(reports.languages),
        accounts: entries(reports.accounts),
        features: events.filter((e) => !TECH_EVENTS.has(e.key)),
        pages: counted(reports.pages),
        stability: {
            crashUsers,
            crashFree:
                activeInRange > 0
                    ? Math.round(Math.max(0, 1 - crashUsers / activeInRange) * 1000) / 10
                    : 100,
            events: STABILITY_EVENTS.map(
                (name) => events.find((e) => e.key === name) ?? { key: name, count: 0, users: 0 },
            ),
            byVersion: [...byVersion.entries()]
                .map(([version, e]) => ({ version, ...e }))
                .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true })),
            kinds: counted(reports.errorKinds),
        },
    };
}

/** Teilt die Reports in Pakete zu höchstens 5 (Grenze von batchRunReports). */
export function batches<T>(items: T[], size = 5): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}
