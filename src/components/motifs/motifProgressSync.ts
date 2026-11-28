// Motiv-Trainer: Fortschritt über die Cloud (1.2.39).
//
// Die Aufgaben selbst bleiben auf dem Gerät (gekaufte Kursinhalte). In die
// Cloud geht nur der Fortschritt, und zwar unter einem Fingerabdruck jeder
// Aufgabe (Stellung und Züge, gehasht) statt unter ihrer ID: die IDs hängen
// am Import und sind auf jedem Gerät andere. Wer dieselben Dateien auf dem
// Mac importiert, findet dort den Fortschritt vom PC.
//
// Pro Aufgabe gewinnt der neuere Stand (Zeitpunkt des letzten Versuchs).

import type { MotifCollection, MotifLine } from "./motifImport";
import type { LineResult, MotifProgress } from "./motifStore";

/** In der Cloud je Aufgabe: [richtig, falsch, zuletzt richtig (1/0), Zeitpunkt in ms] */
export type CloudLine = [number, number, 0 | 1, number];
export type CloudMotifProgress = Record<string, CloudLine>;

/** Zwei 32-Bit-FNV-1a-Hashes mit verschiedenem Startwert, als 16 Hex-Zeichen */
function hash64(text: string): string {
    let a = 0x811c9dc5;
    let b = 0x050c5d1f;
    for (const byte of new TextEncoder().encode(text)) {
        a = Math.imul(a ^ byte, 0x01000193);
        b = Math.imul(b ^ byte, 0x01000193);
    }
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
    return hex(a) + hex(b);
}

/** Fingerabdruck einer Aufgabe: Stellung und Zugfolge, unabhängig vom Import */
export function motifLineKey(line: Pick<MotifLine, "fen" | "moves">): string {
    return hash64(`${line.fen}|${line.moves.map((m) => m.san).join(" ")}`);
}

/** Fingerabdruck → IDs aller Aufgaben mit diesem Inhalt (auch in mehreren Sammlungen) */
export function motifKeyIndex(collections: MotifCollection[]): Map<string, string[]> {
    const index = new Map<string, string[]>();
    for (const c of collections)
        for (const ch of c.chapters)
            for (const p of ch.patterns)
                for (const line of [...p.steps, ...p.forwarding]) {
                    const key = motifLineKey(line);
                    const ids = index.get(key);
                    if (ids) ids.push(line.id);
                    else index.set(key, [line.id]);
                }
    return index;
}

export function parseCloudMotifProgress(data: unknown): CloudMotifProgress {
    const out: CloudMotifProgress = {};
    const lines = (data as { lines?: unknown } | null)?.lines;
    if (!lines || typeof lines !== "object" || Array.isArray(lines)) return out;
    for (const [key, v] of Object.entries(lines)) {
        if (!/^[0-9a-f]{16}$/.test(key) || !Array.isArray(v) || v.length !== 4) continue;
        const [ok, bad, last, at] = v;
        if (![ok, bad, at].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0))
            continue;
        out[key] = [ok, bad, last === 1 ? 1 : 0, at];
    }
    return out;
}

const toCloud = (r: LineResult): CloudLine => [
    r.ok,
    r.bad,
    r.last === "ok" ? 1 : 0,
    Date.parse(r.at) || 0,
];

const fromCloud = ([ok, bad, last, at]: CloudLine): LineResult => ({
    ok,
    bad,
    last: last === 1 ? "ok" : "bad",
    at: new Date(at).toISOString(),
});

const same = (a: CloudLine | undefined, b: CloudLine | undefined) =>
    !!a && !!b && a.every((v, i) => v === b[i]);

export type MotifProgressMerge = {
    local: MotifProgress;
    cloud: CloudMotifProgress;
    localChanged: boolean;
    cloudChanged: boolean;
};

/**
 * Führt den Fortschritt dieses Geräts mit der Cloud zusammen. Aufgaben, die
 * hier nicht importiert sind, bleiben in der Cloud unverändert.
 */
export function mergeMotifProgress(
    local: MotifProgress,
    collections: MotifCollection[],
    cloud: CloudMotifProgress,
): MotifProgressMerge {
    const index = motifKeyIndex(collections);
    const nextCloud: CloudMotifProgress = { ...cloud };
    const nextLocal: MotifProgress = { ...local };
    let localChanged = false;
    let cloudChanged = false;
    for (const [key, ids] of index) {
        // Der neueste Stand dieses Geräts für diesen Inhalt
        let mine: CloudLine | undefined;
        for (const id of ids) {
            const r = local[id];
            if (!r) continue;
            const c = toCloud(r);
            if (!mine || c[3] > mine[3]) mine = c;
        }
        const theirs = cloud[key];
        const best = !theirs || (mine && mine[3] > theirs[3]) ? mine : theirs;
        if (!best) continue;
        if (!same(best, theirs)) {
            nextCloud[key] = best;
            cloudChanged = true;
        }
        for (const id of ids) {
            const r = local[id];
            if (r && same(toCloud(r), best)) continue;
            nextLocal[id] = fromCloud(best);
            localChanged = true;
        }
    }
    return { local: nextLocal, cloud: nextCloud, localChanged, cloudChanged };
}
