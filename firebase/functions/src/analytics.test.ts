import assert from "node:assert/strict";
import { test } from "node:test";
import {
    availableDimensions,
    batches,
    buildReports,
    CUSTOM_DIMENSIONS,
    missingDimensions,
    parsePropertyId,
    summarize,
} from "./analytics.js";

const row = (dims: string[], mets: number[]) => ({
    dimensionValues: dims.map((value) => ({ value })),
    metricValues: mets.map((m) => ({ value: String(m) })),
});

test("accepts only numeric property ids", () => {
    assert.equal(parsePropertyId("123456789"), "123456789");
    assert.equal(parsePropertyId(" properties/123456789 "), "123456789");
    assert.equal(parsePropertyId(123456789), "123456789");
    assert.equal(parsePropertyId("G-5XZ6DKRS4Z"), null);
    assert.equal(parsePropertyId(""), null);
    assert.equal(parsePropertyId(null), null);
});

test("leaves out reports whose custom dimensions are missing", () => {
    const none = buildReports(new Set());
    assert.equal(none.versions, undefined);
    assert.equal(none.accounts, undefined);
    assert.equal(none.errorKinds, undefined);
    assert.equal(none.systems.dimensions?.[0].name, "operatingSystem");
    const all = buildReports(new Set(Object.values(CUSTOM_DIMENSIONS)));
    assert.ok(all.versions && all.accounts && all.errorKinds && all.stabilityByVersion);
    assert.equal(all.systems.dimensions?.[0].name, "customUser:os_version");
    assert.deepEqual(
        missingDimensions(new Set([CUSTOM_DIMENSIONS.version])).map((m) => m.name),
        ["app_language", "account", "os_version", "error_name"],
    );
    assert.equal(missingDimensions(new Set()).find((m) => m.name === "error_name")?.scope, "event");
});

test("reads dimension names from the metadata", () => {
    const set = availableDimensions({ dimensions: [{ apiName: "country" }, { x: 1 }] });
    assert.deepEqual([...set], ["country"]);
    assert.equal(availableDimensions(null).size, 0);
});

test("splits reports into batches of five", () => {
    assert.deepEqual(batches([1, 2, 3, 4, 5, 6, 7]), [
        [1, 2, 3, 4, 5],
        [6, 7],
    ]);
});

test("sums up users, stability and features", () => {
    const result = summarize(
        {
            totals: { rows: [row([], [3, 8, 20, 5, 40, 12000, 20])] },
            daily: { rows: [row(["20261202"], [3, 1]), row(["20261201"], [2, 2])] },
            countries: { rows: [row(["DE"], [15]), row(["AT"], [5])] },
            events: {
                rows: [
                    row(["page_view"], [300, 20]),
                    row(["insight_run"], [12, 4]),
                    row(["app_crash"], [3, 2]),
                    row(["app_error"], [9, 5]),
                ],
            },
            returning: { rows: [row(["new"], [5]), row(["returning"], [15])] },
            versions: { rows: [row(["1.2.9"], [2]), row(["1.2.54"], [18])] },
            stabilityByVersion: {
                rows: [row(["1.2.54", "app_crash"], [3, 2]), row(["1.2.54", "app_error"], [9, 5])],
            },
        },
        [],
    );
    assert.deepEqual(result.users, {
        day: 3,
        week: 8,
        month: 20,
        newUsers: 5,
        sessions: 40,
        engagementPerUser: 600,
        returning: 15,
    });
    assert.deepEqual(
        result.daily.map((d) => d.day),
        ["2026-12-01", "2026-12-02"],
    );
    assert.deepEqual(result.countries[0], { key: "DE", users: 15 });
    assert.deepEqual(
        result.features.map((f) => f.key),
        ["insight_run"],
    );
    assert.equal(result.stability.crashUsers, 2);
    assert.equal(result.stability.crashFree, 90);
    assert.equal(result.stability.events.length, 5);
    assert.deepEqual(result.stability.byVersion, [
        { version: "1.2.54", crashes: 3, errors: 9, users: 2 },
    ]);
    assert.deepEqual(
        result.versions.map((v) => v.key),
        ["1.2.54", "1.2.9"],
    );
});

test("copes with empty reports", () => {
    const result = summarize({}, []);
    assert.equal(result.users.month, 0);
    assert.equal(result.stability.crashFree, 100);
    assert.deepEqual(result.daily, []);
});
