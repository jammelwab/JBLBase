// Mehr Infos im Admin-Fenster (1.2.49): pro Konto verknüpfte Namen, Coach,
// Nutzung, Geräte und Versionen. Alles kommt aus Daten, die die App ohnehin
// schreibt; die Function liest sie mit dem Admin SDK, die Regeln bleiben zu.
//
// Hier stehen nur die reinen Hilfsfunktionen, damit sie testbar sind.

/** Wie viele Tage die Nutzung im Admin-Fenster zurückschaut. */
export const ACTIVITY_DAYS = 30;

export type DeviceInfo = {
    /** Zufällige Kennung der Installation (Feldname im Nutzungsdokument). */
    id: string;
    /** App-Version und Betriebssystem, ab 1.2.49 von der App mitgeschrieben. */
    version: string | null;
    os: string | null;
    /** Letzter Tag mit Nutzung (YYYY-MM-DD). */
    lastDay: string;
};

export type UserActivity = {
    /** Tage mit Cloud-Nutzung im Zeitraum. */
    activeDays: number;
    reads: number;
    writes: number;
    /** Neueste zuerst. */
    devices: DeviceInfo[];
};

export type UserExtras = {
    lichess: string | null;
    chesscom: string | null;
    coachXp: number | null;
    coachStreak: number | null;
    coachUpdatedAt: string | null;
    repertoires: number | null;
    cards: number | null;
    /** App-Version, mit der das Konto den Bedingungen zugestimmt hat. */
    consentVersion: string | null;
    consentAt: string | null;
    activity: UserActivity;
};

function num(v: unknown): number {
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

function shortStr(v: unknown, max = 40): string | null {
    return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

/** Lesen und Schreiben eines Geräts an einem Tag (alle Bereiche). */
function deviceTotals(value: unknown): { reads: number; writes: number } {
    let reads = 0;
    let writes = 0;
    if (!value || typeof value !== "object") return { reads, writes };
    for (const [key, area] of Object.entries(value)) {
        if (key === "app" || !area || typeof area !== "object") continue;
        reads += num((area as { reads?: unknown }).reads);
        writes += num((area as { writes?: unknown }).writes);
    }
    return { reads, writes };
}

/**
 * Fasst die Nutzungsdokumente eines Kontos zusammen
 * (users/{uid}/usage/{day}: ein Feld pro Gerät, dazu updatedAt).
 */
export function summarizeActivity(
    docs: { day: string; data: Record<string, unknown> }[],
): UserActivity {
    const days = new Set<string>();
    const devices = new Map<string, DeviceInfo>();
    let reads = 0;
    let writes = 0;
    for (const { day, data } of [...docs].sort((a, b) => a.day.localeCompare(b.day))) {
        let used = false;
        for (const [key, value] of Object.entries(data)) {
            if (key === "updatedAt" || !value || typeof value !== "object") continue;
            const t = deviceTotals(value);
            reads += t.reads;
            writes += t.writes;
            if (t.reads + t.writes > 0) used = true;
            const app = (value as { app?: unknown }).app as Record<string, unknown> | undefined;
            const before = devices.get(key);
            devices.set(key, {
                id: key,
                version: shortStr(app?.version, 32) ?? before?.version ?? null,
                os: shortStr(app?.os, 32) ?? before?.os ?? null,
                lastDay: day,
            });
        }
        if (used) days.add(day);
    }
    return {
        activeDays: days.size,
        reads,
        writes,
        devices: [...devices.values()].sort((a, b) => b.lastDay.localeCompare(a.lastDay)),
    };
}

/** Gesamt-XP und Serie aus users/{uid}/coach/state. */
export function coachOf(data: unknown): { xp: number; streak: number } | null {
    if (!data || typeof data !== "object") return null;
    const d = data as { xpByDevice?: unknown; streak?: unknown };
    let xp = 0;
    if (d.xpByDevice && typeof d.xpByDevice === "object") {
        for (const v of Object.values(d.xpByDevice)) xp += num(v);
    }
    const streak = num((d.streak as { days?: unknown } | undefined)?.days);
    return { xp: Math.floor(xp), streak };
}

export type UidRequest = { uid: string };

export function parseUidRequest(data: unknown): UidRequest | null {
    const uid = (data as { uid?: unknown } | null)?.uid;
    if (typeof uid !== "string" || uid.length === 0 || uid.length > 128) return null;
    return { uid };
}

export function parseFlagRequest(data: unknown): { uid: string; on: boolean } | null {
    const base = parseUidRequest(data);
    const on = (data as { on?: unknown } | null)?.on;
    if (!base || typeof on !== "boolean") return null;
    return { uid: base.uid, on };
}

/** Welcher Eintrag der Freigabeliste zu einem Konto gehört. */
export function allowlistKey(user: {
    uid: string;
    email?: string | null;
    emailVerified?: boolean;
}): { list: "emails" | "lichess"; value: string } | null {
    if (user.uid.startsWith("lichess:")) {
        return { list: "lichess", value: user.uid.slice("lichess:".length).toLowerCase() };
    }
    if (user.email) return { list: "emails", value: user.email.toLowerCase() };
    return null;
}

/**
 * Die Freigabeliste nach dem Freigeben oder Entziehen. Andere Einträge und
 * Felder bleiben unverändert; Groß- und Kleinschreibung zählt nicht.
 */
export function nextAccess(
    access: Record<string, unknown> | undefined,
    key: { list: "emails" | "lichess"; value: string },
    allow: boolean,
): Record<string, unknown> {
    const next: Record<string, unknown> = { ...(access ?? {}) };
    const raw = next[key.list];
    const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
    const rest = list.filter((x) => x.trim().toLowerCase() !== key.value);
    next[key.list] = allow ? [...rest, key.value] : rest;
    return next;
}
