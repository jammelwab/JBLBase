// Rivalität (1.2.45): die Chess.com-Partien beider Konten holen und auf dem
// Gerät behalten (App-Datenordner, rivalry_games.json). Ein Monat, der schon
// vorbei war, als er geholt wurde, wird nie wieder geladen; nur der laufende
// Monat kommt bei jeder Aktualisierung neu.
//
// 1.2.51: Beim Öffnen der Seite oder nach einem Neustart wird nur geholt, wenn
// die letzte Aktualisierung länger als RIVALRY_REFRESH_MS her ist. Monate, die
// Chess.com nicht liefert, werden höchstens stündlich erneut versucht statt bei
// jedem Öffnen. Die Ergebnisse des Fehler-Checks liegen in rivalry_scans.json.

import { BaseDirectory, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { fetch } from "@tauri-apps/plugin-http";
import { warn } from "@tauri-apps/plugin-log";
import { atom, getDefaultStore } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { CloudAccount } from "@/utils/cloud/auth";
import { can } from "@/utils/cloud/permissions";
import { apiHeaders } from "@/utils/http";
import {
    mergeGames,
    parseChessComGame,
    parsePair,
    type RivalGame,
    type RivalPair,
} from "./rivalryGames";
import type { ScanMistake } from "./rivalryTips";

export const RIVALRY_FILE = "rivalry_games.json";
const options = { baseDir: BaseDirectory.AppData };
const store = getDefaultStore();

// Wie oft die offene Seite nach neuen Partien schaut
export const RIVALRY_REFRESH_MS = 5 * 60 * 1000;

/** Darf das Konto die Rivalität sehen? Admins immer, sonst mit dem Recht "rivalry". */
export function canSeeRivalry(account: CloudAccount | null | undefined): boolean {
    return can(account, "rivalry");
}

// Version 2 (1.2.50): Partien mit Wertung. Ältere Dateien holen alle Monate
// einmal neu, die Partien bleiben bis dahin sichtbar.
const FILE_VERSION = 2;

type StoredFile = {
    version: number;
    // Archiv-URL -> wann geholt (ms)
    months: Record<string, number>;
    games: RivalGame[];
    updatedAt: number;
    // Archiv-URL -> wann es zuletzt nicht geklappt hat (ms)
    failed?: Record<string, number>;
};

export type RivalryStatus = {
    loaded: boolean;
    updating: boolean;
    updatedAt: number | null;
    error: string | null;
    // Fortschritt beim ersten Laden: geholte / zu holende Monate
    done: number;
    total: number;
};

export const rivalryGamesAtom = atom<RivalGame[]>([]);
export const rivalryStatusAtom = atom<RivalryStatus>({
    loaded: false,
    updating: false,
    updatedAt: null,
    error: null,
    done: 0,
    total: 0,
});

let months: Record<string, number> = {};
let failed: Record<string, number> = {};
let loading: Promise<void> | null = null;

function setStatus(patch: Partial<RivalryStatus>) {
    store.set(rivalryStatusAtom, { ...store.get(rivalryStatusAtom), ...patch });
}

export function loadRivalryGames(): Promise<void> {
    loading ??= readTextFile(RIVALRY_FILE, options)
        .then((text) => {
            const data = JSON.parse(text) as Partial<StoredFile>;
            if (Array.isArray(data.games)) store.set(rivalryGamesAtom, data.games);
            if (data.months && typeof data.months === "object" && data.version === FILE_VERSION)
                months = data.months;
            if (data.failed && typeof data.failed === "object") failed = data.failed;
            setStatus({ updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : null });
        })
        .catch(() => {})
        .finally(() => setStatus({ loaded: true }));
    return loading;
}

async function save(updatedAt: number) {
    const data: StoredFile = {
        version: FILE_VERSION,
        months,
        games: store.get(rivalryGamesAtom),
        updatedAt,
        failed,
    };
    await writeTextFile(RIVALRY_FILE, JSON.stringify(data), options).catch((e) =>
        warn(`Could not save ${RIVALRY_FILE}: ${e}`),
    );
}

/** "https://api.chess.com/pub/player/x/games/2026/11" -> erster Tag des Folgemonats (ms, UTC) */
export function monthEnd(archive: string): number {
    const [year, month] = archive.split("/").slice(-2).map(Number);
    return Date.UTC(year, month, 1);
}

/**
 * Welche Monate neu geholt werden: nie geholte und solche, die beim letzten
 * Holen noch nicht vorbei waren (eine Stunde Puffer, Chess.com legt Partien
 * kurz nach Mitternacht noch in den alten Monat).
 */
export function monthsToFetch(
    archives: string[],
    fetched: Record<string, number>,
    failedAt: Record<string, number> = {},
    now = Date.now(),
): string[] {
    const hour = 60 * 60 * 1000;
    return archives.filter((a) => {
        // Kam der Monat vor Kurzem nicht an, erst später wieder versuchen
        if (failedAt[a] !== undefined && now - failedAt[a] < RETRY_FAILED_MS) return false;
        const at = fetched[a];
        return at === undefined || at < monthEnd(a) + hour;
    });
}

// Wann ein Monat, der nicht ankam, wieder versucht wird
export const RETRY_FAILED_MS = 60 * 60 * 1000;

/** Muss beim Öffnen neu geholt werden? Nur wenn die letzte Aktualisierung alt ist. */
export function refreshDue(updatedAt: number | null, now = Date.now()): boolean {
    return updatedAt === null || now - updatedAt >= RIVALRY_REFRESH_MS;
}

async function getJsonOnce(url: string): Promise<unknown> {
    const response = await fetch(url, { headers: apiHeaders(), method: "GET" });
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response.json();
}

// Chess.com bremst manchmal kurz (429) oder antwortet nicht: einmal nach einer
// Pause noch einmal versuchen
async function getJson(url: string): Promise<unknown> {
    try {
        return await getJsonOnce(url);
    } catch {
        await new Promise((r) => setTimeout(r, 2000));
        return getJsonOnce(url);
    }
}

let running: Promise<number> | null = null;

// Wer in der Rivalität steht (1.2.48), auf dem Gerät gespeichert. Ohne
// Einstellung Aaron gegen Ben.
const rivalryPairRawAtom = atomWithStorage<unknown>("jbl-rivalry-players", null);
export const rivalryPlayersAtom = atom(
    (get): RivalPair => parsePair(get(rivalryPairRawAtom)),
    (_get, set, pair: RivalPair | null) =>
        set(
            rivalryPairRawAtom,
            pair ? pair.map((p) => ({ name: p.name, chesscom: p.chesscom })) : null,
        ),
);

/**
 * Neue Partien beider Konten holen. Liefert, wie viele neu dazukamen. Ohne
 * `force` nur, wenn die letzte Aktualisierung länger als RIVALRY_REFRESH_MS her ist.
 */
export function refreshRivalry({ force = false } = {}): Promise<number> {
    if (running) return running;
    if (!force) {
        const due = loadRivalryGames().then(() =>
            refreshDue(store.get(rivalryStatusAtom).updatedAt)
                ? refreshRivalry({ force: true })
                : 0,
        );
        return due;
    }
    running ??= (async () => {
        await loadRivalryGames();
        setStatus({ updating: true, error: null, done: 0, total: 0 });
        const before = store.get(rivalryGamesAtom).length;
        try {
            const todo: string[] = [];
            for (const player of store.get(rivalryPlayersAtom)) {
                const data = (await getJson(
                    `https://api.chess.com/pub/player/${player.chesscom.toLowerCase()}/games/archives`,
                )) as { archives?: unknown };
                const archives = Array.isArray(data.archives)
                    ? data.archives.filter((a): a is string => typeof a === "string")
                    : [];
                todo.push(...monthsToFetch(archives, months, failed));
            }
            setStatus({ total: todo.length });
            // Neueste Monate zuerst, damit beim ersten Laden das Aktuelle schnell da ist
            todo.sort((a, b) => monthEnd(b) - monthEnd(a));
            let failures = 0;
            for (const [i, archive] of todo.entries()) {
                const at = Date.now();
                try {
                    const data = (await getJson(archive)) as { games?: unknown };
                    const games = (Array.isArray(data.games) ? data.games : [])
                        .map(parseChessComGame)
                        .filter((g): g is RivalGame => g !== null);
                    store.set(rivalryGamesAtom, mergeGames(store.get(rivalryGamesAtom), games));
                    months = { ...months, [archive]: at };
                    if (failed[archive] !== undefined) {
                        const { [archive]: _, ...rest } = failed;
                        failed = rest;
                    }
                } catch (e) {
                    failures++;
                    failed = { ...failed, [archive]: Date.now() };
                    warn(`Rivalry: ${e}`);
                }
                setStatus({ done: i + 1 });
                // Zwischendurch sichern, falls die App beim ersten großen Laden zugeht
                if ((i + 1) % 10 === 0) await save(Date.now());
            }
            const now = Date.now();
            await save(now);
            setStatus({
                updatedAt: now,
                error: failures > 0 ? `${failures}/${todo.length}` : null,
            });
        } catch (e) {
            setStatus({ error: String(e) });
        } finally {
            setStatus({ updating: false });
            running = null;
        }
        return store.get(rivalryGamesAtom).length - before;
    })();
    return running;
}

// Seite und Sprung aus der geführten Vorbereitung (1.2.48): „Zeig mir das“
// wechselt auf „Vorbereiten“ und stellt dort Farbe und Zugfolge ein.
export const rivalryTabAtom = atomWithStorage<string>("jbl-rivalry-tab", "overview");
export const rivalryPrepTargetAtom = atom<{ color: "white" | "black"; line: string[] } | null>(
    null,
);
// Schritt der geführten Vorbereitung je Rivalität (1.2.57): „Zeig mir das“
// wechselt den Tab, der Coach-Tab wird dabei abgebaut. Ohne diesen Speicher
// begann die Vorbereitung beim Zurückkommen wieder bei Schritt 1.
export const rivalryWalkStepAtom = atomWithStorage<Record<string, number>>(
    "jbl-rivalry-walk-step",
    {},
);
// Tag, an dem es zuletzt XP für die Vorbereitung gab
export const rivalryPrepXpDayAtom = atomWithStorage<string>("jbl-rivalry-prep-xp", "");

// Ergebnisse des Fehler-Checks je Partie (Link -> Fehler). Bis 1.2.50 im
// Browser-Speicher (der war schnell voll, dann ging alles verloren), ab 1.2.51
// in rivalry_scans.json. Partien, die die Engine nicht prüfen konnte, stehen in
// `failed` und kommen nicht wieder in die Warteschlange.
export const RIVALRY_SCANS_FILE = "rivalry_scans.json";
const LEGACY_SCANS_KEY = "jbl-rivalry-scans";

type ScansState = { scans: Record<string, ScanMistake[]>; failed: Record<string, number> };
const scansStateAtom = atom<ScansState>({ scans: {}, failed: {} });
let scansLoading: Promise<void> | null = null;

function readLegacyScans(): Record<string, ScanMistake[]> {
    try {
        const raw = localStorage.getItem(LEGACY_SCANS_KEY);
        const data = raw ? (JSON.parse(raw) as unknown) : null;
        return data && typeof data === "object" ? (data as Record<string, ScanMistake[]>) : {};
    } catch {
        return {};
    }
}

/** Fehler-Check-Ergebnisse vom Gerät laden (einmal; alte Daten werden übernommen). */
export function loadRivalryScans(): Promise<void> {
    scansLoading ??= readTextFile(RIVALRY_SCANS_FILE, options)
        .then((text) => {
            const data = JSON.parse(text) as Partial<ScansState>;
            store.set(scansStateAtom, {
                scans: data.scans && typeof data.scans === "object" ? data.scans : {},
                failed: data.failed && typeof data.failed === "object" ? data.failed : {},
            });
        })
        .catch(async () => {
            const legacy = readLegacyScans();
            if (Object.keys(legacy).length === 0) return;
            store.set(scansStateAtom, { scans: legacy, failed: {} });
            await saveScans();
        });
    return scansLoading;
}

async function saveScans() {
    await writeTextFile(RIVALRY_SCANS_FILE, JSON.stringify(store.get(scansStateAtom)), options)
        .then(() => {
            try {
                localStorage.removeItem(LEGACY_SCANS_KEY);
            } catch {}
        })
        .catch((e) => warn(`Could not save ${RIVALRY_SCANS_FILE}: ${e}`));
}

export const rivalryScansAtom = atom(
    (get) => get(scansStateAtom).scans,
    (get, set, scans: Record<string, ScanMistake[]>) => {
        set(scansStateAtom, { ...get(scansStateAtom), scans });
        void saveScans();
    },
);

// Partien, die die Engine nicht prüfen konnte (Link -> wann)
export const rivalryScanFailedAtom = atom(
    (get) => get(scansStateAtom).failed,
    (get, set, failed: Record<string, number>) => {
        set(scansStateAtom, { ...get(scansStateAtom), failed });
        void saveScans();
    },
);
