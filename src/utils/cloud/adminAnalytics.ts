// Nutzungsstatistik im Admin-Fenster (1.2.54): die Zahlen aus Google
// Analytics, zusammengefasst von der Function adminAnalytics
// (firebase/functions/src/analytics.ts). Nur Admins dürfen sie abrufen.

export type AnalyticsEntry = { key: string; users: number; count?: number };

export type AdminAnalytics =
    | { configured: false }
    | {
          configured: true;
          days: number;
          missing: { name: string; scope: "user" | "event" }[];
          users: {
              day: number;
              week: number;
              month: number;
              newUsers: number;
              sessions: number;
              engagementPerUser: number;
              returning: number;
          };
          daily: { day: string; users: number; newUsers: number }[];
          countries: AnalyticsEntry[];
          systems: AnalyticsEntry[];
          versions: AnalyticsEntry[];
          languages: AnalyticsEntry[];
          accounts: AnalyticsEntry[];
          features: AnalyticsEntry[];
          pages: AnalyticsEntry[];
          stability: {
              crashUsers: number;
              crashFree: number;
              events: AnalyticsEntry[];
              byVersion: { version: string; crashes: number; errors: number; users: number }[];
              kinds: AnalyticsEntry[];
          };
      };

function num(v: unknown): number {
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
}

function str(v: unknown, max = 60): string {
    return typeof v === "string" ? v.slice(0, max) : "";
}

function list(v: unknown): AnalyticsEntry[] {
    if (!Array.isArray(v)) return [];
    return v
        .filter((e) => e && typeof e === "object")
        .map((e) => {
            const o = e as Record<string, unknown>;
            const entry: AnalyticsEntry = { key: str(o.key) || "(not set)", users: num(o.users) };
            if (o.count !== undefined) entry.count = num(o.count);
            return entry;
        });
}

/** Die Antwort der Function, geprüft: Unbekanntes wird zu leeren Werten. */
export function parseAdminAnalytics(data: unknown): AdminAnalytics {
    const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    if (d.configured !== true) return { configured: false };
    const u = (d.users ?? {}) as Record<string, unknown>;
    const s = (d.stability ?? {}) as Record<string, unknown>;
    return {
        configured: true,
        days: num(d.days) || 28,
        missing: Array.isArray(d.missing)
            ? d.missing
                  .filter((m) => m && typeof m === "object")
                  .map((m) => {
                      const o = m as Record<string, unknown>;
                      return {
                          name: str(o.name, 40),
                          scope: o.scope === "event" ? "event" : "user",
                      };
                  })
            : [],
        users: {
            day: num(u.day),
            week: num(u.week),
            month: num(u.month),
            newUsers: num(u.newUsers),
            sessions: num(u.sessions),
            engagementPerUser: num(u.engagementPerUser),
            returning: num(u.returning),
        },
        daily: Array.isArray(d.daily)
            ? d.daily.map((e) => {
                  const o = (e ?? {}) as Record<string, unknown>;
                  return { day: str(o.day, 10), users: num(o.users), newUsers: num(o.newUsers) };
              })
            : [],
        countries: list(d.countries),
        systems: list(d.systems),
        versions: list(d.versions),
        languages: list(d.languages),
        accounts: list(d.accounts),
        features: list(d.features),
        pages: list(d.pages),
        stability: {
            crashUsers: num(s.crashUsers),
            crashFree: Math.min(100, num(s.crashFree)),
            events: list(s.events),
            byVersion: Array.isArray(s.byVersion)
                ? s.byVersion.map((e) => {
                      const o = (e ?? {}) as Record<string, unknown>;
                      return {
                          version: str(o.version, 32) || "(not set)",
                          crashes: num(o.crashes),
                          errors: num(o.errors),
                          users: num(o.users),
                      };
                  })
                : [],
            kinds: list(s.kinds),
        },
    };
}

/** Anteil aktiver Nutzer, die an einem Tag wiederkommen (DAU / MAU), 0–100. */
export function stickiness(day: number, month: number): number {
    return month > 0 ? Math.round((day / month) * 100) : 0;
}

/** Flaggen-Emoji eines Ländercodes ("DE" → 🇩🇪); leer, wenn es keiner ist. */
export function flagOf(code: string): string {
    if (!/^[A-Z]{2}$/.test(code)) return "";
    return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** Fehlercodes der Function (analytics-...) als Übersetzungsschlüssel. */
export function analyticsErrorKey(e: unknown): string {
    const message = e instanceof Error ? e.message : String(e ?? "");
    if (message.includes("analytics-no-access")) return "NoAccess";
    if (message.includes("analytics-no-property")) return "NoProperty";
    if (message.includes("analytics-quota")) return "Quota";
    const code = e && typeof e === "object" && "code" in e ? String(e.code) : "";
    if (code.includes("not-found") || code.includes("unimplemented")) return "NotDeployed";
    return "Failed";
}
