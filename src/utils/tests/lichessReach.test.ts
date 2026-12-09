import { beforeEach, describe, expect, test, vi } from "vitest";

// Lichess nur über das HTTP-Plugin der App: der fetch der Webview scheitert an
// CORS (eigener User-Agent), deshalb war Lichess im Coach „nicht erreichbar“.
const fetchMock = vi.fn();
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: (...args: unknown[]) => fetchMock(...args) }));
const globalFetch = vi.fn();
vi.stubGlobal("fetch", globalFetch);

import { findLichessPlayer, LichessRateLimitError } from "@/components/coach/coachOpeningReference";
import { fetchIdolGames } from "@/components/idols/idolGames";
import { getLichessGame } from "../lichess/api";

beforeEach(() => {
    fetchMock.mockReset();
    globalFetch.mockReset();
});

describe("Lichess über das HTTP-Plugin", () => {
    test("Spielerprüfung nutzt das Plugin mit User-Agent", async () => {
        fetchMock.mockResolvedValue(
            new Response(JSON.stringify({ username: "EricRosen", title: "IM", count: { all: 9 } })),
        );
        await expect(findLichessPlayer("ericrosen")).resolves.toEqual({
            username: "EricRosen",
            games: 9,
            title: "IM",
        });
        expect(globalFetch).not.toHaveBeenCalled();
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://lichess.org/api/user/ericrosen");
        expect(init.headers["User-Agent"]).toMatch(/^JBLBase/);
    });

    test("429 wird als Bremse gemeldet, 404 als unbekannter Spieler", async () => {
        fetchMock.mockResolvedValueOnce(new Response("", { status: 429 }));
        await expect(findLichessPlayer("EricRosen")).rejects.toBeInstanceOf(LichessRateLimitError);
        fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
        await expect(findLichessPlayer("gibtsnicht")).resolves.toBeNull();
    });

    test("Partien der Idole kommen über das Plugin", async () => {
        fetchMock.mockResolvedValue(new Response(""));
        await fetchIdolGames("EricRosen", []);
        expect(globalFetch).not.toHaveBeenCalled();
        expect(fetchMock.mock.calls[0][0]).toContain("/api/games/user/EricRosen");
    });

    test("Einzelne Partie über den Export nach ids, nicht /game/export", async () => {
        fetchMock.mockResolvedValue(new Response('[Event "x"]\n\n1. e4 *\n'));
        await expect(getLichessGame("q7ZvsdUFabcd")).resolves.toContain("1. e4");
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://lichess.org/api/games/export/_ids");
        expect(init.method).toBe("POST");
        expect(init.body).toBe("q7ZvsdUF");
    });

    test("leere Antwort heißt: Partie nicht gefunden", async () => {
        fetchMock.mockResolvedValue(new Response(""));
        await expect(getLichessGame("xxxxxxxx")).rejects.toThrow(/not found/);
    });
});
