// UCI engine for the weekly simulations (tests/weekly). Path from STOCKFISH_PATH.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { makeUci, parseUci } from "chessops";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";

export type Score = { type: "cp" | "mate"; value: number };
export type Line = {
    sanMoves: string[];
    uciMoves: string[];
    score: { value: Score };
    depth: number;
};

export class Engine {
    p: ChildProcessWithoutNullStreams;
    buf = "";
    waiters: { re: RegExp; res: (lines: string[]) => void; acc: string[] }[] = [];
    name = "";
    constructor(path = process.env.STOCKFISH_PATH ?? "stockfish") {
        this.p = spawn(path);
        this.p.stdout.on("data", (d) => {
            this.buf += d.toString();
            let i: number;
            while ((i = this.buf.indexOf("\n")) >= 0) {
                const line = this.buf.slice(0, i).trim();
                this.buf = this.buf.slice(i + 1);
                const w = this.waiters[0];
                if (!w) continue;
                w.acc.push(line);
                if (w.re.test(line)) {
                    this.waiters.shift();
                    w.res(w.acc);
                }
            }
        });
    }
    send(s: string) {
        this.p.stdin.write(s + "\n");
    }
    until(re: RegExp): Promise<string[]> {
        return new Promise((res) => this.waiters.push({ re, res, acc: [] }));
    }
    async init() {
        this.send("uci");
        const id = await this.until(/^uciok/);
        this.name = id.find((l) => l.startsWith("id name "))?.slice(8) ?? "?";
        this.send("setoption name Threads value 1");
        this.send("setoption name Hash value 64");
        this.send("isready");
        await this.until(/^readyok/);
    }
    async setOpt(name: string, value: string) {
        this.send(`setoption name ${name} value ${value}`);
        this.send("isready");
        await this.until(/^readyok/);
    }
    // MultiPV-Analyse, Bewertungen aus Sicht von Weiß wie in der App
    async analyse(fen: string, depth: number, multipv = 2): Promise<Line[]> {
        await this.setOpt("MultiPV", String(multipv));
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth}`);
        const out = await this.until(/^bestmove/);
        const white = fen.split(" ")[1] === "w";
        const byPv = new Map<number, Line>();
        for (const l of out) {
            if (
                !l.startsWith("info") ||
                !l.includes(" pv ") ||
                l.includes("upperbound") ||
                l.includes("lowerbound")
            )
                continue;
            const d = Number(/ depth (\d+)/.exec(l)![1]);
            const mpv = Number(/ multipv (\d+)/.exec(l)?.[1] ?? 1);
            const sc = / score (cp|mate) (-?\d+)/.exec(l)!;
            const pv = l.split(" pv ")[1].trim().split(/\s+/);
            let v = Number(sc[2]);
            if (!white) v = -v;
            byPv.set(mpv, {
                uciMoves: pv,
                sanMoves: toSan(fen, pv),
                score: { value: { type: sc[1] as "cp", value: v } },
                depth: d,
            });
        }
        return [...byPv.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    }
    async bestMove(fen: string, depth: number): Promise<string> {
        await this.setOpt("MultiPV", "1");
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth}`);
        const out = await this.until(/^bestmove/);
        return out[out.length - 1].split(" ")[1];
    }
    quit() {
        this.send("quit");
    }
}

export function toSan(fen: string, uci: string[]): string[] {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const out: string[] = [];
    for (const u of uci) {
        const m = parseUci(u);
        if (!m || !pos.isLegal(m)) break;
        out.push(makeSan(pos, m));
        pos.play(m);
    }
    return out;
}

export function play(fen: string, uci: string): { fen: string; san: string } {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const m = parseUci(uci)!;
    const san = makeSan(pos, m);
    pos.play(m);
    return { fen: makeFen(pos.toSetup()), san };
}

export function legalUcis(fen: string): string[] {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const out: string[] = [];
    for (const [from, tos] of pos.allDests())
        for (const to of tos) {
            const piece = pos.board.get(from)!;
            const m = {
                from,
                to,
                promotion:
                    piece.role === "pawn" && (to >> 3 === 7 || to >> 3 === 0)
                        ? ("queen" as const)
                        : undefined,
            };
            out.push(makeUci(m));
        }
    return out;
}

export function gameOver(fen: string) {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    return pos.isEnd() || pos.halfmoves >= 100;
}
