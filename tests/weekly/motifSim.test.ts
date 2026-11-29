// @vitest-environment node
// Weekly run: every motif trainer task from the course files against
// Stockfish. Writes weekly-results/motifs.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import {
    parseMotifCollection,
    judgeMotifMove,
    fenAfter,
    sideToMove,
} from "@/components/motifs/motifImport";
import { buildSession } from "@/components/motifs/motifSession";
import { Engine, legalUcis, play } from "./engine";
import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";

// The course files are not in the repository (they are not ours to publish):
// MOTIF_DIR points to a folder with them, otherwise the test is skipped.
const DIR = process.env.MOTIF_DIR ? `${process.env.MOTIF_DIR.replace(/\/$/, "")}/` : "";
it.skipIf(!DIR)(
    "Motiv-Trainer: Kursdateien gegen Stockfish",
    async () => {
        const files = readdirSync(DIR)
            .filter((f) => f.endsWith(".pgn"))
            .map((f) => ({ name: f, text: readFileSync(DIR + f, "utf8") }));
        const report = parseMotifCollection("RMate", files);
        const col = report.collection!;
        const out: Record<string, unknown> = {
            skipped: report.skipped,
            ignoredFiles: report.ignoredFiles,
            chapters: col.chapters.map((c) => `${c.title} [${c.level}] ${c.patterns.length}`),
        };
        const issues: unknown[] = [];
        const e = new Engine();
        await e.init();
        let lines = 0,
            plies = 0;
        for (const ch of col.chapters)
            for (const p of ch.patterns)
                for (const line of [...p.steps, ...p.forwarding]) {
                    lines++;
                    const solver = sideToMove(line.fen);
                    // Linie legal und endet im Matt?
                    const end = fenAfter(line, line.moves.length);
                    const pos = Chess.fromSetup(parseFen(end).unwrap()).unwrap();
                    if (!pos.isCheckmate())
                        issues.push({
                            kind: "lineNotMate",
                            ch: ch.title,
                            p: p.title,
                            step: line.step,
                            fen: line.fen,
                            moves: line.moves.map((m) => m.san).join(" "),
                        });
                    const solverMoves = Math.ceil(line.moves.length / 2);
                    if (solverMoves !== line.mateIn)
                        issues.push({
                            kind: "mateInMismatch",
                            ch: ch.title,
                            p: p.title,
                            step: line.step,
                            mateIn: line.mateIn,
                            solverMoves,
                        });
                    // Jede eigene Zugstelle: gibt es andere Züge, die genauso schnell mattsetzen, aber abgelehnt werden?
                    for (let ply = 0; ply < line.moves.length; ply++) {
                        const fen = fenAfter(line, ply);
                        if (sideToMove(fen) !== solver) continue;
                        plies++;
                        const remaining = Math.ceil((line.moves.length - ply) / 2);
                        for (const u of legalUcis(fen)) {
                            const { fen: f2, san } = play(fen, u);
                            if (judgeMotifMove(line, ply, fen, san) === "right") continue;
                            const p2 = Chess.fromSetup(parseFen(f2).unwrap()).unwrap();
                            if (p2.isCheckmate()) {
                                issues.push({
                                    kind: "immediateMateRejected",
                                    ch: ch.title,
                                    p: p.title,
                                    step: line.step,
                                    ply,
                                    fen,
                                    san,
                                    expected: line.moves[ply].san,
                                });
                                continue;
                            }
                            if (remaining <= 1) continue;
                            if (!san.includes("+") && remaining > 2) continue; // grob: nur Schachs und kurze Matts prüfen
                            const a = await e.analyse(f2, 14, 1);
                            const s = a[0]?.score.value;
                            // Gegner am Zug; Matt für den Löser in <= remaining-1 Zügen
                            const solverWhite = solver === "white";
                            if (
                                s &&
                                s.type === "mate" &&
                                (solverWhite ? s.value > 0 : s.value < 0) &&
                                Math.abs(s.value) <= remaining - 1
                            )
                                issues.push({
                                    kind: "equalMateRejected",
                                    ch: ch.title,
                                    p: p.title,
                                    step: line.step,
                                    ply,
                                    fen,
                                    san,
                                    expected: line.moves[ply].san,
                                    mateIn: Math.abs(s.value) + 1,
                                    remaining,
                                });
                        }
                    }
                }
        e.quit();
        const s1 = buildSession(col, {
            mode: "reversing",
            levels: ["elementary", "easy", "intermediate", "challenging"],
            chapterIds: [],
            onlyMistakes: false,
            withForwarding: true,
        });
        const ids = new Set(s1.map((t) => t.line.id));
        out.stats = {
            lines,
            plies,
            sessionTasks: s1.length,
            uniqueIds: ids.size,
            noTemplate: s1.filter((t) => !t.template && t.line.mateIn > 1).length,
        };
        out.issues = issues;
        const outDir = process.env.WEEKLY_OUT ?? "weekly-results";
        mkdirSync(outDir, { recursive: true });
        writeFileSync(`${outDir}/motifs.json`, JSON.stringify({ engine: e.name, ...out }, null, 1));
    },
    3_000_000,
);
