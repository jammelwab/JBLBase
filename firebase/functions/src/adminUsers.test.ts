import assert from "node:assert/strict";
import { test } from "node:test";
import {
    allowlistKey,
    coachOf,
    nextAccess,
    parseFlagRequest,
    parseUidRequest,
    summarizeActivity,
} from "./adminUsers.js";

test("sums usage per account and keeps the newest app info per device", () => {
    const a = summarizeActivity([
        {
            day: "2026-11-29",
            data: {
                dA: { evals: { reads: 10, writes: 2 }, app: { version: "1.2.48", os: "windows" } },
                updatedAt: {},
            },
        },
        {
            day: "2026-11-27",
            data: {
                dA: { evals: { reads: 1, writes: 0 }, app: { version: "1.2.46", os: "windows" } },
                dB: { live: { reads: 5, writes: 1 } },
            },
        },
        { day: "2026-11-28", data: { dB: { live: { reads: 0, writes: 0 } } } },
    ]);
    assert.equal(a.activeDays, 2);
    assert.equal(a.reads, 16);
    assert.equal(a.writes, 3);
    assert.deepEqual(a.devices, [
        { id: "dA", version: "1.2.48", os: "windows", lastDay: "2026-11-29" },
        { id: "dB", version: null, os: null, lastDay: "2026-11-28" },
    ]);
});

test("empty usage", () => {
    assert.deepEqual(summarizeActivity([]), { activeDays: 0, reads: 0, writes: 0, devices: [] });
});

test("coach XP of all devices and the streak", () => {
    assert.deepEqual(coachOf({ xpByDevice: { a: 120.5, b: 30, c: -5 }, streak: { days: 4 } }), {
        xp: 150,
        streak: 4,
    });
    assert.equal(coachOf(null), null);
});

test("checks requests", () => {
    assert.deepEqual(parseUidRequest({ uid: "u1" }), { uid: "u1" });
    assert.equal(parseUidRequest({ uid: "" }), null);
    assert.equal(parseUidRequest(null), null);
    assert.deepEqual(parseFlagRequest({ uid: "u1", on: false }), { uid: "u1", on: false });
    assert.equal(parseFlagRequest({ uid: "u1", on: "yes" }), null);
});

test("allowlist entry for e-mail and Lichess accounts", () => {
    assert.deepEqual(allowlistKey({ uid: "lichess:Aaron" }), { list: "lichess", value: "aaron" });
    assert.deepEqual(allowlistKey({ uid: "x", email: "Ben@Example.org" }), {
        list: "emails",
        value: "ben@example.org",
    });
    assert.equal(allowlistKey({ uid: "x" }), null);
});

test("adds and removes allowlist entries without touching others", () => {
    const access = { emails: ["a@x.de", "Ben@Example.org"], lichess: ["aaron"], note: "keep" };
    const key = { list: "emails" as const, value: "ben@example.org" };
    assert.deepEqual(nextAccess(access, key, false), {
        emails: ["a@x.de"],
        lichess: ["aaron"],
        note: "keep",
    });
    assert.deepEqual(nextAccess(access, key, true).emails, ["a@x.de", "ben@example.org"]);
    assert.deepEqual(nextAccess(undefined, { list: "lichess", value: "neu" }, true), {
        lichess: ["neu"],
    });
});
