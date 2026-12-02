import { beforeEach, describe, expect, test, vi } from "vitest";

const fetchMock = vi.fn();
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: (...args: unknown[]) => fetchMock(...args) }));

import { getLichessGames, getLichessPlayerGames } from "../lichess/api";
import { getLichessPlayerQueryParams } from "../lichess/explorer";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function position(white: number) {
    return {
        white,
        black: 0,
        draws: 0,
        moves: [{ uci: "e2e4", san: "e4", averageRating: 0, white, black: 0, draws: 0 }],
    };
}

// A Response whose body arrives in the given pieces, like Lichess' ndjson stream
function streamed(chunks: string[]) {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            for (const c of chunks) controller.enqueue(encoder.encode(c));
            controller.close();
        },
    });
    return new Response(body, { status: 200 });
}

beforeEach(() => fetchMock.mockReset());

describe("Lichess player explorer", () => {
    test("query has name, colour, filters and months with two digits", () => {
        const q = new URLSearchParams(
            getLichessPlayerQueryParams(START, {
                player: " EricRosen ",
                color: "black",
                speeds: ["blitz", "rapid"],
                modes: ["rated"],
                since: new Date(2024, 2, 1),
            }),
        );
        expect(q.get("player")).toBe("EricRosen");
        expect(q.get("color")).toBe("black");
        expect(q.get("speeds")).toBe("blitz,rapid");
        expect(q.get("modes")).toBe("rated");
        expect(q.get("since")).toBe("2024-03");
        expect(q.get("fen")).toBe(START);
    });

    test("takes the last full line of the stream, also across chunk borders", async () => {
        const lines = [position(1), position(5), position(9)].map((p) => JSON.stringify(p));
        const text = `${lines.join("\n")}\n`;
        fetchMock.mockResolvedValue(
            streamed([text.slice(0, 30), text.slice(30, 75), text.slice(75)]),
        );
        const seen: number[] = [];
        const data = await getLichessPlayerGames(
            START,
            { player: "EricRosen", color: "white" },
            "token",
            (d) => seen.push(d.white),
        );
        expect(data.white).toBe(9);
        expect(seen).toEqual([1, 5, 9]);
        expect(String(fetchMock.mock.calls[0][0])).toContain("explorer.lichess.org/player?");
    });

    test("all Lichess games never go to the player explorer, even with an old saved name", async () => {
        fetchMock.mockResolvedValue(new Response(JSON.stringify(position(3)), { status: 200 }));
        await getLichessGames(START, { player: "EricRosen", color: "white" }, "token");
        const url = String(fetchMock.mock.calls[0][0]);
        expect(url).toContain("explorer.lichess.org/lichess?");
        expect(url).not.toContain("player=");
    });
});
