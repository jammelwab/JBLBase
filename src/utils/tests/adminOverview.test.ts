import { describe, expect, it } from "vitest";
import { allowlistSize, dayBefore, quotaPercent, summarizeUsage } from "../cloud/adminOverview";
import { DEFAULT_LIMITS } from "../cloud/usage";

const ts = { seconds: 1, nanoseconds: 0 };

describe("summarizeUsage", () => {
    it("sums accounts and devices per day, newest first", () => {
        const s = summarizeUsage(
            [
                {
                    uid: "a",
                    day: "2026-11-19",
                    devices: { d1: { meta: { reads: 5, writes: 1 } }, updatedAt: ts },
                },
                {
                    uid: "a",
                    day: "2026-11-20",
                    devices: {
                        d1: { evals: { reads: 10, writes: 2 } },
                        d2: { repertoires: { reads: 3, writes: 0 } },
                        updatedAt: ts,
                    },
                },
                {
                    uid: "b",
                    day: "2026-11-20",
                    devices: { d1: { training: { reads: 1, writes: 1 } }, updatedAt: ts },
                },
            ],
            DEFAULT_LIMITS,
            "2026-11-20",
        );
        expect(s.days.map((d) => d.day)).toEqual(["2026-11-20", "2026-11-19"]);
        expect(s.days[0]).toMatchObject({ reads: 14, writes: 3, accounts: 2, devices: 3 });
        expect(s.today).toEqual({ reads: 14, writes: 3 });
        expect(s.activeAccounts).toBe(2);
        expect(s.activeDevices).toBe(3);
        expect(s.evalsPausedToday).toBe(0);
        expect(s.syncPausedToday).toBe(0);
    });

    it("skips empty documents and counts accounts at a limit today only", () => {
        const s = summarizeUsage(
            [
                { uid: "x", day: "2026-11-20", devices: { updatedAt: ts } },
                {
                    uid: "a",
                    day: "2026-11-20",
                    devices: { d1: { evals: { reads: DEFAULT_LIMITS.evalReads, writes: 0 } } },
                },
                {
                    uid: "b",
                    day: "2026-11-20",
                    devices: { d1: { meta: { reads: DEFAULT_LIMITS.totalReads, writes: 0 } } },
                },
                {
                    uid: "c",
                    day: "2026-11-19",
                    devices: { d1: { meta: { reads: DEFAULT_LIMITS.totalReads, writes: 0 } } },
                },
            ],
            DEFAULT_LIMITS,
            "2026-11-20",
        );
        expect(s.activeAccounts).toBe(3);
        expect(s.evalsPausedToday).toBe(1);
        expect(s.syncPausedToday).toBe(1);
    });

    it("counts active accounts per day, week and month and the newest app per device", () => {
        const use = { meta: { reads: 1, writes: 0 } };
        const s = summarizeUsage(
            [
                {
                    uid: "a",
                    day: "2026-11-20",
                    devices: { d1: { ...use, app: { version: "1.2.54", os: "windows" } } },
                },
                {
                    uid: "a",
                    day: "2026-11-18",
                    devices: { d1: { ...use, app: { version: "1.2.52", os: "windows" } } },
                },
                {
                    uid: "b",
                    day: "2026-11-15",
                    devices: { d1: { ...use, app: { version: "1.2.52", os: "macos" } } },
                },
                { uid: "c", day: "2026-11-01", devices: { d1: use } },
                { uid: "d", day: "2026-10-01", devices: { d1: use } },
            ],
            DEFAULT_LIMITS,
            "2026-11-20",
        );
        expect([s.accountsDay, s.accountsWeek, s.accountsMonth]).toEqual([1, 2, 3]);
        expect(s.versions).toEqual([
            { key: "?", count: 2 },
            { key: "1.2.54", count: 1 },
            { key: "1.2.52", count: 1 },
        ]);
        expect(s.systems[0]).toEqual({ key: "?", count: 2 });
    });

    it("goes back over month borders", () => {
        expect(dayBefore("2026-12-01", 1)).toBe("2026-11-30");
        expect(dayBefore("2026-03-01", 29)).toBe("2026-01-31");
    });

    it("has nothing for no documents", () => {
        const s = summarizeUsage([], DEFAULT_LIMITS, "2026-11-20");
        expect(s.days).toEqual([]);
        expect(s.today).toEqual({ reads: 0, writes: 0 });
    });
});

describe("quotaPercent", () => {
    it("rounds and handles a zero quota", () => {
        expect(quotaPercent(25_000, 50_000)).toBe(50);
        expect(quotaPercent(1, 3)).toBe(33);
        expect(quotaPercent(60_000, 50_000)).toBe(120);
        expect(quotaPercent(5, 0)).toBe(0);
    });
});

describe("allowlistSize", () => {
    it("counts string entries", () => {
        expect(allowlistSize({ emails: ["a", "b", 3], lichess: ["x"] })).toEqual({
            emails: 2,
            lichess: 1,
        });
        expect(allowlistSize({})).toEqual({ emails: 0, lichess: 0 });
        expect(allowlistSize(null)).toBeNull();
    });
});
