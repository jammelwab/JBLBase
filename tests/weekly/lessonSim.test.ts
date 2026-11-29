// @vitest-environment node
// Weekly run: every lesson task against Stockfish, judged with the app's own
// judgeTask. Flags a solution that is clearly worse than the best move, a
// rejected move that mates as fast, and a rejected move that wins just as
// much in a tactic lesson. Writes weekly-results/lessons.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { type LessonCheck, LESSONS, judgeTask } from "@/components/coach/coachLessonsData";
import { Engine } from "./engine";

// Stellungsspiel: Stockfish sieht dort oft mehrere gleich gute Züge, das ist kein Fehler
const POSITIONAL = new Set<LessonCheck>([
    "outpost",
    "openFile",
    "seventhRank",
    "blockade",
    "passedPawn",
    "umbrella",
    "opposition",
    "square",
    "breakthrough",
]);
const MATE = 100000;

const val = (s: { type: string; value: number }, white: boolean) => {
    const v = white ? s.value : -s.value;
    return s.type === "mate" ? (v > 0 ? MATE - v : -MATE - v) : v;
};

it("Lektionen gegen Stockfish", async () => {
    const e = new Engine();
    await e.init();
    const out: unknown[] = [];
    for (const lesson of LESSONS) {
        for (const [i, task] of lesson.tasks.entries()) {
            const white = task.fen.split(" ")[1] === "w";
            const lines = await e.analyse(task.fen, 18, 6);
            const judged = lines.map((l) => ({
                san: l.sanMoves[0],
                v: val(l.score.value, white),
                verdict: judgeTask(lesson, task, l.uciMoves[0]),
            }));
            const right = judged.filter((j) => j.verdict === "right");
            const rightV = right.length ? Math.max(...right.map((j) => j.v)) : null;
            const best = judged[0];
            const issues: { kind: string; moves: string[] }[] = [];
            if (rightV === null && lesson.check !== "mate") {
                issues.push({ kind: "solutionNotInTop6", moves: [best.san] });
            } else if (rightV !== null) {
                if (best.v - rightV > 150 && rightV < MATE / 2) {
                    issues.push({ kind: "solutionClearlyWorse", moves: [best.san] });
                }
                const wrong = judged.filter((j) => j.verdict === "wrong");
                const fastMates = wrong.filter((j) => rightV > MATE / 2 && j.v >= rightV);
                if (fastMates.length) {
                    issues.push({ kind: "equalMateRejected", moves: fastMates.map((j) => j.san) });
                }
                const equal = wrong.filter(
                    (j) => rightV < MATE / 2 && rightV >= 150 && j.v >= rightV - 30,
                );
                if (equal.length && !POSITIONAL.has(lesson.check)) {
                    issues.push({ kind: "equalMoveRejected", moves: equal.map((j) => j.san) });
                }
            }
            out.push({
                lesson: lesson.id,
                check: lesson.check,
                task: i + 1,
                fen: task.fen,
                solutions: task.solutions,
                issues,
                top: judged
                    .map((j) => `${j.san}${j.verdict === "right" ? "✓" : ""}:${j.v}`)
                    .join(" "),
            });
        }
    }
    e.quit();
    const dir = process.env.WEEKLY_OUT ?? "weekly-results";
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/lessons.json`, JSON.stringify({ engine: e.name, tasks: out }, null, 1));
}, 1_800_000);
