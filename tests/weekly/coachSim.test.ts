// @vitest-environment node
// Weekly run (Friday evening, .github/workflows/weekly.yml): games against JBL
// with Stockfish as the player (skill 0-10, 5-30 % random moves). Every move
// of the player is judged as in useCoachCommentary, and every explanation
// window is checked against the engine line. Writes weekly-results/coach.json;
// scripts/weekly-report.mjs turns the findings into the report.
import { mkdirSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { Chess } from "chessops/chess";
import { parseFen, makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { getAnnotation, normalizeScore } from "@/utils/score";
import {
    allowsNewMateInOne,
    isOnlyMove,
    notationSign,
    playedScore,
    reactionFor,
} from "@/components/coach/coachGame";
import { evalText, explainMotifs } from "@/components/coach/coachExplain";
import {
    firstView,
    linePoint,
    lineSteps,
    motifsFor,
    solutionMotif,
} from "@/components/coach/coachDeep";
import { Engine, gameOver, legalUcis, play, type Line } from "./engine";

const GAMES = Number(process.env.SIM_GAMES ?? 8);
// Every third game JBL is Patricia (aggressive, gambits) instead of Stockfish
const PATRICIA = process.env.PATRICIA_PATH;
const WORKERS = 4;
const OUT = process.env.WEEKLY_OUT ?? "weekly-results";
const CHECK_DEPTH = 16;
const MAT: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

function material(fen: string, side: "white" | "black") {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    let s = 0;
    for (const [, p] of pos.board) s += (p.color === side ? 1 : -1) * MAT[p.role];
    return s;
}
function trail(fen: string, line: string[]) {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const side = pos.turn;
    const fens = [fen];
    for (const san of line) {
        const m = parseSan(pos, san);
        if (!m) break;
        pos.play(m);
        fens.push(makeFen(pos.toSetup()));
    }
    return fens.map((f) => material(f, side));
}
function mateInOneMoves(fen: string): string[] {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const out: string[] = [];
    for (const u of legalUcis(fen)) {
        const p2 = pos.clone();
        const from = u.slice(0, 2),
            to = u.slice(2, 4);
        const sq = (s: string) => s.charCodeAt(0) - 97 + 8 * (Number(s[1]) - 1);
        p2.play({ from: sq(from), to: sq(to), promotion: u[4] ? "queen" : undefined });
        if (p2.isCheckmate()) out.push(u);
    }
    return out;
}

type Finding = { kind: string; detail: Record<string, unknown> };

async function runGame(
    g: number,
    an: Engine,
    pl: Engine,
    jblStockfish: Engine,
    patricia: Engine | null,
    findings: Finding[],
    stats: Record<string, number>,
) {
    const human = g % 2 === 0 ? "white" : "black";
    const randomChance = [0.05, 0.12, 0.2, 0.3][g % 4];
    await pl.setOpt("Skill Level", String([0, 3, 6, 10][(g >> 2) % 4]));
    const jbl = patricia && g % 3 === 2 ? patricia : jblStockfish;
    if (jbl === jblStockfish) await jbl.setOpt("Skill Level", "12");
    stats[`games_${jbl.name}`] = (stats[`games_${jbl.name}`] ?? 0) + 1;
    let fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const fens: string[] = [fen];
    let rand = (g + 1) * 9301;
    const rnd = () => (rand = (rand * 9301 + 49297) % 233280) / 233280;
    let prevAnalysis: Line[] | null = null; // Analyse der Stellung vor JBLs letztem Zug
    for (let ply = 0; ply < 70 && !gameOver(fen); ply++) {
        const turn = fen.split(" ")[1] === "w" ? "white" : "black";
        const isHuman = turn === human;
        let uci: string;
        if (isHuman) {
            const legal = legalUcis(fen);
            uci =
                rnd() < randomChance
                    ? legal[Math.floor(rnd() * legal.length)]
                    : await pl.bestMove(fen, 6);
        } else uci = await jbl.bestMove(fen, 8);
        const before = fen;
        const { fen: after, san } = play(fen, uci);
        fen = after;
        fens.push(fen);
        if (!isHuman) continue;
        stats.moves++;
        if (gameOver(after)) {
            const pos = Chess.fromSetup(parseFen(after).unwrap()).unwrap();
            findings.push({
                kind: pos.isCheckmate()
                    ? "noCommentOnCheckmate"
                    : "noCommentOnGameEnd(stalemate/draw)",
                detail: { g, ply, before, san },
            });
            continue;
        }
        const pre = await an.analyse(before, CHECK_DEPTH, 2);
        const post = await an.analyse(after, CHECK_DEPTH, 2);
        const prior = ply >= 2 ? fens[fens.length - 3] : null;
        const prevprev = prior
            ? ((await an.analyse(prior, CHECK_DEPTH, 2))[0]?.score.value ?? null)
            : null;
        void prevAnalysis;
        const preBest = pre[0],
            postBest = post[0];
        if (!preBest || !postBest) continue;
        const afterScore = playedScore(san, pre, postBest.score.value);
        // naive Opferkennung lassen wir weg (false), sie kommt aus Rust
        const annotation = getAnnotation(
            prevprev,
            preBest.score.value,
            afterScore,
            human,
            pre as never,
            false,
            san,
        );
        const allowsMate = allowsNewMateInOne(preBest.score.value, postBest.score.value, human);
        const reaction = reactionFor(annotation, allowsMate, false);
        stats[reaction] = (stats[reaction] ?? 0) + 1;
        const beforeText = evalText(preBest.score.value, human);
        const afterText = evalText(afterScore, human);
        const line = postBest.sanMoves.slice(0, 8);
        const bestLine =
            preBest.sanMoves[0] && preBest.sanMoves[0] !== san ? preBest.sanMoves.slice(0, 8) : [];
        const best = preBest.sanMoves[0] !== san ? preBest.sanMoves[0] : null;
        const comment = {
            fen: before,
            san,
            fenAfter: after,
            line,
            bestLine,
            after: afterText,
            before: beforeText,
            best,
        };
        const ctx = {
            g,
            ply: ply + 1,
            human,
            before,
            san,
            reaction,
            beforeText,
            afterText,
            best,
            line: line.join(" "),
            bestLine: bestLine.join(" "),
        };

        // 1. Matt in 1 wirklich da?
        const m1 = mateInOneMoves(after);
        if (allowsMate && m1.length === 0)
            findings.push({ kind: "missedMateButNoMateInOne", detail: ctx });
        const alreadyLost =
            preBest.score.value.type === "mate" &&
            preBest.score.value.value * (human === "white" ? 1 : -1) < 0;
        if (!allowsMate && m1.length > 0 && !alreadyLost)
            findings.push({ kind: "mateInOneNotFlagged", detail: { ...ctx, m1 } });
        if (allowsMate && afterText !== "-M1")
            findings.push({ kind: "missedMateTextMismatch", detail: ctx });

        if (!["blunder", "mistake", "missedMate", "dubious"].includes(reaction)) continue;
        stats.deep++;
        const motifs = motifsFor(comment);
        const ap = linePoint(after, line, 8, before);
        const bp = linePoint(before, bestLine);
        const view = firstView(ap, bp);
        stats[`view_${view}`] = (stats[`view_${view}`] ?? 0) + 1;
        for (const m of motifs) stats[`motif_${m.id}`] = (stats[`motif_${m.id}`] ?? 0) + 1;
        const tr = trail(after, line);
        // 2. Motiv ohne Materialgewinn/Matt in der Engine-Linie
        for (const m of motifs) {
            if (m.id === "mate") {
                if (ap.kind !== "mate" && line.length >= 8 === false)
                    findings.push({ kind: "mateMotifNoMateInLine", detail: { ...ctx, ap } });
                continue;
            }
            if (ap.kind === "mate") continue;
            if (ap.gain < 1)
                findings.push({
                    kind: `motif_${m.id}_noGain`,
                    detail: { ...ctx, text: m.text, ap, tr },
                });
        }
        // 3. Großer Verlust durch Schlagen ohne Motiv
        if (motifs.length === 0 && ap.kind === "material" && ap.gain >= 3 && line[0]?.includes("x"))
            findings.push({ kind: "bigLossNoMotif", detail: { ...ctx, ap, tr } });
        // 4. Linienende mitten im Abtausch?
        if (ap.kind === "material" && tr.length > ap.plies + 2) {
            const atEnd = tr[ap.plies];
            const later = tr[Math.min(tr.length - 1, ap.plies + 2)];
            if (later < atEnd)
                findings.push({ kind: "answerEndsMidExchange", detail: { ...ctx, ap, tr } });
        }
        // 5. "Du verlierst N" deutlich mehr als die Bewertung sagt
        const drop =
            (normalizeScore(preBest.score.value, human) - normalizeScore(afterScore, human)) / 100;
        if (
            ap.kind === "material" &&
            preBest.score.value.type === "cp" &&
            afterScore.type === "cp" &&
            ap.gain - drop >= 3
        )
            findings.push({
                kind: "lossOverstated",
                detail: { ...ctx, gain: ap.gain, drop: drop.toFixed(1), tr },
            });
        // 6. Bessere Folge: gewinnt sie das Material wirklich?
        if (bp.kind === "material") {
            const btr = trail(before, bestLine);
            if (
                btr.length > bp.plies + 2 &&
                btr[Math.min(btr.length - 1, bp.plies + 2)] < btr[bp.plies]
            )
                findings.push({ kind: "betterEndsMidExchange", detail: { ...ctx, bp, btr } });
        }
        // 7. Aufgabe nach der Partie: Motiv der Lösung
        if (best) {
            const sm = solutionMotif(before, best, beforeText, best);
            if (sm) {
                stats[`sol_${sm.id}`] = (stats[`sol_${sm.id}`] ?? 0) + 1;
                if (sm.id !== "mate" && !(bp.kind === "mate" || bp.gain >= 1))
                    findings.push({ kind: `solution_${sm.id}_noGain`, detail: { ...ctx, sm, bp } });
                if (sm.id === "mate" && bp.kind !== "mate" && bestLine.length < 8)
                    findings.push({ kind: "solutionMateNotInLine", detail: { ...ctx, bp } });
            }
        }
        // 8. Schritte abspielbar
        const steps = lineSteps(after, line, Math.max(1, ap.plies));
        if (steps.length < Math.min(line.length, Math.max(1, ap.plies)))
            findings.push({ kind: "lineStepsShort", detail: ctx });
        findings.push({
            kind: "_sample",
            detail: { ...ctx, motifs: motifs.map((m) => m.text), ap, bp, view },
        });
    }
}

it("Coach-Simulation: Partien gegen JBL", async () => {
    const findings: Finding[] = [];
    const stats: Record<string, number> = { moves: 0, deep: 0 };
    const engines = new Set<string>();
    const started = Date.now();
    let next = 0;
    await Promise.all(
        Array.from({ length: WORKERS }, async () => {
            const an = new Engine(),
                pl = new Engine(),
                jbl = new Engine();
            const pat = PATRICIA ? new Engine(PATRICIA) : null;
            await Promise.all([an.init(), pl.init(), jbl.init(), pat?.init()]);
            engines.add(an.name);
            if (pat) engines.add(pat.name);
            while (next < GAMES) {
                const g = next++;
                await runGame(g, an, pl, jbl, pat, findings, stats);
            }
            an.quit();
            pl.quit();
            jbl.quit();
            pat?.quit();
        }),
    );
    stats.games = GAMES;
    mkdirSync(OUT, { recursive: true });
    writeFileSync(
        `${OUT}/coach.json`,
        JSON.stringify(
            { engines: [...engines], minutes: (Date.now() - started) / 60000, stats, findings },
            null,
            1,
        ),
    );
}, 3_600_000);
