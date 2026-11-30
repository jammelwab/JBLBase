// Rivalität (1.2.45): die Chess.com-Partien beider Konten holen und auf dem
// Gerät behalten (App-Datenordner, rivalry_games.json). Ein Monat, der schon
// vorbei war, als er geholt wurde, wird nie wieder geladen; nur der laufende
// Monat kommt bei jeder Aktualisierung neu.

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
export function monthsToFetch(archives: string[], fetched: Record<string, number>): string[] {
    const hour = 60 * 60 * 1000;
    return archives.filter((a) => {
        const at = fetched[a];
        return at === undefined || at < monthEnd(a) + hour;
    });
}

async function getJson(url: string): Promise<unknown> {
    const response = await fetch(url, { headers: apiHeaders(), method: "GET" });
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response.json();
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

/** Neue Partien beider Konten holen. Liefert, wie viele neu dazukamen. */
export function refreshRivalry(): Promise<number> {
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
                todo.push(...monthsToFetch(archives, months));
            }
            setStatus({ total: todo.length });
            // Neueste Monate zuerst, damit beim ersten Laden das Aktuelle schnell da ist
            todo.sort((a, b) => monthEnd(b) - monthEnd(a));
            let failed = 0;
            for (const [i, archive] of todo.entries()) {
                const at = Date.now();
                try {
                    const data = (await getJson(archive)) as { games?: unknown };
                    const games = (Array.isArray(data.games) ? data.games : [])
                        .map(parseChessComGame)
                        .filter((g): g is RivalGame => g !== null);
                    store.set(rivalryGamesAtom, mergeGames(store.get(rivalryGamesAtom), games));
                    months = { ...months, [archive]: at };
                } catch (e) {
                    failed++;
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
                error: failed > 0 ? `${failed}/${todo.length}` : null,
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
// Tag, an dem es zuletzt XP für die Vorbereitung gab
export const rivalryPrepXpDayAtom = atomWithStorage<string>("jbl-rivalry-prep-xp", "");

// Ergebnisse des Fehler-Checks je Partie (Link -> Fehler), bleiben auf dem Gerät
export const rivalryScansAtom = atomWithStorage<Record<string, ScanMistake[]>>(
    "jbl-rivalry-scans",
    {},
);
