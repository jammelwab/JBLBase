// Admin overview (#116): what the cloud is doing across all accounts, from
// the usage counts the app already writes per account, device and day
// (users/{uid}/usage/{day}, see usage.ts). Only an admin may read them.

import type { CloudFirestore } from "./firestoreDocs";
import {
    addCounts,
    decide,
    emptyCounts,
    parseCounts,
    totalOf,
    type UsageCount,
    type UsageCounts,
    type UsageLimits,
} from "./usage";

/** Free Firestore operations per day for the whole project (Spark/Blaze free tier). */
export const FREE_READS_PER_DAY = 50_000;
export const FREE_WRITES_PER_DAY = 20_000;
/** How many days the overview looks back (30 since 1.2.54, for active accounts per month). */
export const OVERVIEW_DAYS = 30;
/** Days shown in the table of daily usage. */
export const TABLE_DAYS = 14;

/** One usage document: an account's counts per device on one day. */
export type UsageDoc = { uid: string; day: string; devices: Record<string, unknown> };

export type DayUsage = UsageCount & { day: string; accounts: number; devices: number };

export type AdminSummary = {
    /** Newest day first, only days with usage. */
    days: DayUsage[];
    /** Accounts with any usage in the period. */
    activeAccounts: number;
    /** Devices with any usage in the period. */
    activeDevices: number;
    /** Today's usage of all accounts together. */
    today: UsageCount;
    /** Accounts that reached a limit today: the position store or the whole sync paused. */
    evalsPausedToday: number;
    syncPausedToday: number;
    /** Accounts with usage today, in the last 7 and the last 30 days. */
    accountsDay: number;
    accountsWeek: number;
    accountsMonth: number;
    /** Devices per app version and per system (newest entry of each device). */
    versions: { key: string; count: number }[];
    systems: { key: string; count: number }[];
};

/** YYYY-MM-DD `days` before `day` (both local dates as the app names them). */
export function dayBefore(day: string, days: number): string {
    const [y, m, d] = day.split("-").map(Number);
    const date = new Date(y, m - 1, d - days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function appOf(value: unknown): { version: string | null; os: string | null } {
    const app = value && typeof value === "object" ? (value as { app?: unknown }).app : null;
    if (!app || typeof app !== "object") return { version: null, os: null };
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 32) : null);
    const a = app as { version?: unknown; os?: unknown };
    return { version: str(a.version), os: str(a.os) };
}

function tally(values: Iterable<string>): { key: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.entries()]
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count || b.key.localeCompare(a.key, "en", { numeric: true }));
}

/** The counts of all devices in one usage document. */
function docCounts(devices: Record<string, unknown>): UsageCounts {
    let sum = emptyCounts();
    for (const [key, value] of Object.entries(devices)) {
        if (key === "updatedAt") continue;
        sum = addCounts(sum, parseCounts(value));
    }
    return sum;
}

function deviceKeys(devices: Record<string, unknown>): string[] {
    return Object.keys(devices).filter((k) => k !== "updatedAt");
}

/**
 * Sums the usage documents per day. `today` is the local date (YYYY-MM-DD),
 * as the app names the documents. Admin accounts never pause; the overview
 * cannot tell them apart, so the pause counts may include one admin too
 * many only when an admin used more than a limit.
 */
export function summarizeUsage(docs: UsageDoc[], limits: UsageLimits, today: string): AdminSummary {
    const byDay = new Map<
        string,
        { counts: UsageCount; accounts: Set<string>; devices: Set<string> }
    >();
    const accounts = new Set<string>();
    const devices = new Set<string>();
    let evalsPausedToday = 0;
    let syncPausedToday = 0;
    const weekStart = dayBefore(today, 6);
    const monthStart = dayBefore(today, 29);
    const accountsDay = new Set<string>();
    const accountsWeek = new Set<string>();
    const accountsMonth = new Set<string>();
    /** Newest app version and system per device. */
    const deviceApps = new Map<
        string,
        { day: string; version: string | null; os: string | null }
    >();
    for (const doc of docs) {
        const counts = docCounts(doc.devices);
        const total = totalOf(counts);
        if (total.reads + total.writes === 0) continue;
        accounts.add(doc.uid);
        if (doc.day === today) accountsDay.add(doc.uid);
        if (doc.day >= weekStart && doc.day <= today) accountsWeek.add(doc.uid);
        if (doc.day >= monthStart && doc.day <= today) accountsMonth.add(doc.uid);
        for (const d of deviceKeys(doc.devices)) {
            const app = appOf(doc.devices[d]);
            const key = `${doc.uid}/${d}`;
            const before = deviceApps.get(key);
            if (!before || doc.day > before.day || (doc.day === before.day && !before.version)) {
                deviceApps.set(key, { day: doc.day, ...app });
            }
        }
        const entry = byDay.get(doc.day) ?? {
            counts: { reads: 0, writes: 0 },
            accounts: new Set<string>(),
            devices: new Set<string>(),
        };
        entry.counts = {
            reads: entry.counts.reads + total.reads,
            writes: entry.counts.writes + total.writes,
        };
        entry.accounts.add(doc.uid);
        for (const d of deviceKeys(doc.devices)) {
            entry.devices.add(`${doc.uid}/${d}`);
            devices.add(`${doc.uid}/${d}`);
        }
        byDay.set(doc.day, entry);
        if (doc.day === today) {
            const allowed = decide(counts, limits, false);
            if (!allowed.sync) syncPausedToday++;
            else if (!allowed.evals) evalsPausedToday++;
        }
    }
    const days = [...byDay.entries()]
        .map(([day, e]) => ({
            day,
            ...e.counts,
            accounts: e.accounts.size,
            devices: e.devices.size,
        }))
        .sort((a, b) => b.day.localeCompare(a.day));
    const todayEntry = byDay.get(today);
    return {
        days,
        activeAccounts: accounts.size,
        activeDevices: devices.size,
        today: todayEntry ? todayEntry.counts : { reads: 0, writes: 0 },
        evalsPausedToday,
        syncPausedToday,
        accountsDay: accountsDay.size,
        accountsWeek: accountsWeek.size,
        accountsMonth: accountsMonth.size,
        versions: tally([...deviceApps.values()].map((a) => a.version ?? "?")),
        systems: tally([...deviceApps.values()].map((a) => a.os ?? "?")),
    };
}

/** Share of the free daily quota, 0–100 (more is possible: then it costs). */
export function quotaPercent(used: number, free: number): number {
    if (free <= 0) return 0;
    return Math.round((used / free) * 100);
}

/** Length of the allowlist in config/access; null when there is none. */
export function allowlistSize(data: unknown): { emails: number; lichess: number } | null {
    if (!data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    const count = (v: unknown) =>
        Array.isArray(v) ? v.filter((x) => typeof x === "string").length : 0;
    return { emails: count(d.emails), lichess: count(d.lichess) };
}

export type AdminData = {
    usage: UsageDoc[];
    allowlist: { emails: number; lichess: number } | null;
    sharedEvals: number | null;
    limits: unknown;
};

/**
 * Everything the overview needs, in few reads: the usage documents of the
 * last days (one read each), the allowlist and limits (one each) and the
 * size of the shared position store (a count: one read per 1000 entries).
 */
export async function fetchAdminData(
    { db, firestore: fs }: CloudFirestore,
    since: Date,
): Promise<AdminData> {
    const usageSnap = await fs.getDocs(
        fs.query(
            fs.collectionGroup(db, "usage"),
            fs.where("updatedAt", ">=", fs.Timestamp.fromDate(since)),
        ),
    );
    const usage: UsageDoc[] = [];
    for (const d of usageSnap.docs) {
        // users/{uid}/usage/{day}
        const uid = d.ref.parent.parent?.id;
        if (!uid) continue;
        usage.push({ uid, day: d.id, devices: d.data() });
    }
    const [access, limits, shared] = await Promise.all([
        fs.getDoc(fs.doc(db, "config", "access")).catch(() => null),
        fs.getDoc(fs.doc(db, "config", "limits")).catch(() => null),
        fs.getCount(fs.collection(db, "evals")).catch(() => null),
    ]);
    return {
        usage,
        allowlist: access?.exists() ? allowlistSize(access.data()) : null,
        sharedEvals: shared ? shared.data().count : null,
        limits: limits?.exists() ? limits.data() : null,
    };
}
