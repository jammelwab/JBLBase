import { describe, expect, it } from "vitest";
import type { MotifCollection } from "./motifImport";
import { mergeMotifProgress, motifLineKey, parseCloudMotifProgress } from "./motifProgressSync";

const FEN = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";

// Dieselbe Aufgabe, auf zwei Geräten mit anderen IDs importiert
function collection(prefix: string): MotifCollection {
    const line = (step: string, san: string) => ({
        id: `${prefix}-${step}`,
        step,
        fen: FEN,
        moves: [{ san }],
        mateIn: 1,
    });
    return {
        id: prefix,
        name: "Kurs",
        importedAt: "2026-11-28T00:00:00.000Z",
        chapters: [
            {
                id: `${prefix}-c0`,
                title: "Easy",
                level: "easy",
                patterns: [
                    {
                        id: `${prefix}-p`,
                        title: "001",
                        steps: [line("A", "Ra8#"), line("B", "Ra7")],
                        forwarding: [],
                    },
                ],
            },
        ],
    };
}

const at = (min: number) => new Date(Date.UTC(2026, 10, 28, 12, min)).toISOString();

describe("motif progress sync", () => {
    it("keys a task by content, not by its id", () => {
        const pc = collection("pc-123");
        const mac = collection("mac-456");
        expect(motifLineKey(pc.chapters[0].patterns[0].steps[0])).toBe(
            motifLineKey(mac.chapters[0].patterns[0].steps[0]),
        );
        expect(motifLineKey(pc.chapters[0].patterns[0].steps[0])).not.toBe(
            motifLineKey(pc.chapters[0].patterns[0].steps[1]),
        );
        expect(motifLineKey(pc.chapters[0].patterns[0].steps[0])).toMatch(/^[0-9a-f]{16}$/);
    });

    it("brings the progress from the PC to the Mac, the newer state wins", () => {
        const pc = mergeMotifProgress(
            { "pc-123-A": { ok: 3, bad: 1, last: "ok", at: at(5) } },
            [collection("pc-123")],
            {},
        );
        expect(pc.cloudChanged).toBe(true);
        expect(pc.localChanged).toBe(false);

        const cloud = parseCloudMotifProgress(JSON.parse(JSON.stringify({ lines: pc.cloud })));
        const mac = mergeMotifProgress(
            { "mac-456-B": { ok: 0, bad: 2, last: "bad", at: at(9) } },
            [collection("mac-456")],
            cloud,
        );
        expect(mac.local["mac-456-A"]).toEqual({ ok: 3, bad: 1, last: "ok", at: at(5) });
        expect(mac.local["mac-456-B"].bad).toBe(2);
        expect(mac.localChanged).toBe(true);
        expect(mac.cloudChanged).toBe(true);
        expect(Object.keys(mac.cloud)).toHaveLength(2);

        // Älterer Stand vom PC überschreibt den neueren aus der Cloud nicht
        const back = mergeMotifProgress(
            { "pc-123-A": { ok: 1, bad: 0, last: "ok", at: at(1) } },
            [collection("pc-123")],
            mac.cloud,
        );
        expect(back.local["pc-123-A"].ok).toBe(3);
        expect(back.local["pc-123-B"].bad).toBe(2);
        expect(back.cloudChanged).toBe(false);
    });

    it("leaves tasks alone that this device has not imported", () => {
        const cloud = { "0123456789abcdef": [1, 0, 1, 5] as [number, number, 0 | 1, number] };
        const r = mergeMotifProgress({}, [collection("pc")], cloud);
        expect(r.cloud["0123456789abcdef"]).toEqual([1, 0, 1, 5]);
        expect(r.cloudChanged).toBe(false);
        expect(r.localChanged).toBe(false);
    });

    it("ignores broken cloud entries", () => {
        expect(
            parseCloudMotifProgress({
                lines: { zz: [1, 0, 1, 5], "0123456789abcdef": [1, "x", 1, 5] },
            }),
        ).toEqual({});
        expect(parseCloudMotifProgress(null)).toEqual({});
    });
});
