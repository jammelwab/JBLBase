#!/usr/bin/env node
// Turns the results of the weekly run (.github/workflows/weekly.yml) into a
// German report for a GitHub issue. Reads the JSON files the simulations wrote
// (tests/weekly/*.test.ts) from WEEKLY_OUT and the job results from the
// environment (RESULT_<JOB> = success | failure | cancelled | skipped).
//
// Writes WEEKLY_OUT/report.md and WEEKLY_OUT/title.txt. Exit code 1 when a job
// failed or a finding is new (not in tests/weekly/known.json), so the run
// shows red and GitHub sends its failure mail.
//
// Locally: WEEKLY_OUT=weekly-results node scripts/weekly-report.mjs

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dir = process.env.WEEKLY_OUT ?? join(root, "weekly-results");
const known = JSON.parse(readFileSync(join(root, "tests/weekly/known.json"), "utf8"));

const read = (name) => {
  const file = join(dir, name);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
};

const LABELS = {
  noCommentOnCheckmate: "Dein Zug setzt matt, der Coach sagt nichts",
  "noCommentOnGameEnd(stalemate/draw)": "Dein Zug macht Patt oder Remis, der Coach sagt nichts",
  missedMateButNoMateInOne: "„Matt in 1 zugelassen“, obwohl es kein Matt in 1 gibt",
  mateInOneNotFlagged: "Matt in 1 zugelassen, aber der Coach merkt es nicht",
  missedMateTextMismatch: "Matt in 1 zugelassen, aber die Bewertung zeigt nicht -M1",
  mateMotifNoMateInLine: "Motiv „Matt“ genannt, aber die Folge endet nicht im Matt",
  bigLossNoMotif: "Großer Materialverlust ohne genanntes Motiv",
  answerEndsMidExchange: "„Die Antwort“ hört mitten im Abtausch auf",
  lossOverstated: "„Du verlierst N“ ist viel mehr als die Bewertung sagt",
  betterEndsMidExchange: "„Besser war“ hört mitten im Abtausch auf",
  solutionMateNotInLine: "Aufgabe nach der Partie: „Matt“, aber die Folge zeigt keins",
  lineStepsShort: "Zugfolge im Erklärfenster lässt sich nicht ganz abspielen",
  solutionNotInTop6: "Die Lösung ist nicht unter den 6 besten Zügen",
  solutionClearlyWorse: "Die Lösung ist deutlich schlechter als der beste Zug",
  equalMateRejected: "Ein gleich schnelles Matt zählt als falsch",
  equalMoveRejected: "Ein gleich guter Zug zählt als falsch",
  lineNotMate: "Aufgabe endet nicht im Matt",
  mateInMismatch: "„Matt in N“ passt nicht zur Zugzahl",
  immediateMateRejected: "Ein sofortiges Matt zählt als falsch",
};
const MOTIFS = {
  pin: "Fesselung",
  fork: "Gabel",
  skewer: "Spieß",
  hanging: "hängende Figur",
  discovered: "Abzugsangriff",
  mate: "Matt",
};
function label(kind) {
  const m = /^(motif|solution)_(\w+)_noGain$/.exec(kind);
  if (m) {
    const where = m[1] === "motif" ? "Motiv" : "Aufgabe nach der Partie: Motiv";
    return `${where} „${MOTIFS[m[2]] ?? m[2]}“ genannt, aber die Folge gewinnt nichts`;
  }
  return LABELS[kind] ?? kind;
}

const fenLink = (fen) => `https://lichess.org/analysis/${fen.replaceAll(" ", "_")}`;

let newCount = 0;
const lines = [];
const out = (s = "") => lines.push(s);

/** One table of findings; returns how many kinds are new. */
function findingTable(area, counts, examples, perHundred) {
  const kinds = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (kinds.length === 0) {
    out("Keine Auffälligkeiten.");
    out();
    return;
  }
  out("| Auffälligkeit | Anzahl | Status |");
  out("|---|---|---|");
  const fresh = [];
  for (const kind of kinds) {
    const k = known[area]?.[kind];
    const rate = perHundred ? (counts[kind] * 100) / perHundred : counts[kind];
    let status;
    if (!k) {
      status = "🔴 **neu**";
      fresh.push(kind);
    } else if (k.max !== undefined && rate > k.max) {
      status = `🟠 **mehr als sonst** (erlaubt ${k.max}${perHundred ? " pro 100 Partien" : ""})`;
      fresh.push(kind);
    } else {
      status = `bekannt: ${k.note}`;
    }
    out(
      `| ${label(kind.replace(/^.*:/, ""))}${kind.includes(":") ? ` (${kind.split(":")[0]})` : ""} | ${counts[kind]} | ${status} |`,
    );
  }
  out();
  newCount += fresh.length;
  for (const kind of fresh) {
    const ex = (examples[kind] ?? []).slice(0, 3);
    if (ex.length === 0) continue;
    out(`<details><summary>Beispiele: ${label(kind.replace(/^.*:/, ""))}</summary>`);
    out();
    for (const e of ex) out(`- ${e}`);
    out();
    out("</details>");
    out();
  }
}

// ---------- Jobs ----------
const JOBS = [
  ["BASIS", "App-Tests, Typprüfung, Lint"],
  ["CLOUD", "Cloud: Regeln, Sync, zwei Testkonten (Emulator)"],
  ["KLICKS", "Klick-Tests der echten App"],
  ["SIMULATION", "Coach, Lektionen und Motive mit Engines"],
];
const jobState = {
  success: "✅ grün",
  failure: "❌ rot",
  cancelled: "⏹️ abgebrochen",
  skipped: "⏭️ übersprungen",
};
const failed = [];
out("## Überblick");
out();
out("| Bereich | Ergebnis |");
out("|---|---|");
for (const [id, name] of JOBS) {
  const r = process.env[`RESULT_${id}`] ?? "skipped";
  if (r === "failure" || r === "cancelled") failed.push(name);
  out(`| ${name} | ${jobState[r] ?? r} |`);
}
out();

// ---------- Coach ----------
const coach = read("coach.json");
out("## Coach: Partien gegen JBL");
out();
if (!coach) {
  out("Keine Ergebnisse (Simulation nicht gelaufen).");
  out();
} else {
  const s = coach.stats;
  const engines = Object.entries(s)
    .filter(([k]) => k.startsWith("games_"))
    .map(([k, v]) => `${v}× ${k.slice(6)}`)
    .join(", ");
  out(
    `${s.games} Partien (JBL: ${engines}), ${s.moves} eigene Züge bewertet, ${s.deep} Fehler mit Erklärfenster nachgerechnet. ` +
      `Analyse mit ${coach.engines[0]}, Dauer ${Math.round(coach.minutes)} Minuten.`,
  );
  out();
  const reactions = ["solid", "dubious", "mistake", "blunder", "missedMate"]
    .map((r) => `${r}: ${s[r] ?? 0}`)
    .join(" · ");
  out(`Bewertungen: ${reactions}`);
  out();
  const counts = {};
  const examples = {};
  for (const f of coach.findings) {
    if (f.kind.startsWith("_")) continue;
    counts[f.kind] = (counts[f.kind] ?? 0) + 1;
    const d = f.detail;
    (examples[f.kind] ??= []).push(
      `Partie ${d.g + 1}, Halbzug ${d.ply}: **${d.san}** (${d.beforeText ?? "?"} → ${d.afterText ?? "?"})` +
        `${d.line ? `, Folge ${d.line}` : ""} · [Stellung](${fenLink(d.before)})`,
    );
  }
  findingTable("coach", counts, examples, s.games);
}

// ---------- Lektionen ----------
const lessons = read("lessons.json");
out("## Lektionen");
out();
if (!lessons) {
  out("Keine Ergebnisse (Simulation nicht gelaufen).");
  out();
} else {
  const withIssues = lessons.tasks.filter((t) => t.issues.length > 0);
  out(
    `${lessons.tasks.length} Aufgaben gegen ${lessons.engine} geprüft, ${withIssues.length} mit Auffälligkeit.`,
  );
  out();
  const counts = {};
  const examples = {};
  for (const t of withIssues) {
    for (const i of t.issues) {
      const kind = `${t.lesson}#${t.task}:${i.kind}`;
      counts[kind] = (counts[kind] ?? 0) + 1;
      (examples[kind] ??= []).push(
        `${t.lesson} Aufgabe ${t.task}: Lösung ${t.solutions.join("/")}, betroffen ${i.moves.join(", ")} · Engine: ${t.top} · [Stellung](${fenLink(t.fen)})`,
      );
    }
  }
  findingTable("lessons", counts, examples, 0);
}

// ---------- Motive ----------
const motifs = read("motifs.json");
out("## Motiv-Trainer");
out();
if (!motifs) {
  out(
    "Nicht gelaufen: Die Kursdateien (RMate) liegen nicht im Repository, weil es öffentlich ist. Siehe tests/weekly/README.md.",
  );
  out();
} else {
  const st = motifs.stats;
  out(
    `${st.lines} Aufgaben, ${st.plies} Zugstellen gegen ${motifs.engine} geprüft, Lernrunde mit ${st.sessionTasks} Aufgaben.`,
  );
  out();
  const counts = {};
  const examples = {};
  for (const i of motifs.issues) {
    counts[i.kind] = (counts[i.kind] ?? 0) + 1;
    (examples[i.kind] ??= []).push(
      `${i.ch} / ${i.p}: ${i.san ? `**${i.san}** statt ${i.expected}` : (i.moves ?? "")} · [Stellung](${fenLink(i.fen)})`,
    );
  }
  findingTable("motifs", counts, examples, 0);
}

// ---------- Klick-Tests ----------
const clicks = read("e2e.json");
if (clicks) {
  out("## Klick-Tests");
  out();
  out(`${clicks.passed} von ${clicks.total} Abläufen grün.`);
  for (const f of clicks.failed ?? []) out(`- ❌ ${f}`);
  out();
}

const date = new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
const verdict =
  failed.length > 0
    ? `${failed.length} Bereich${failed.length > 1 ? "e" : ""} rot`
    : newCount > 0
      ? `${newCount} neue Auffälligkeit${newCount > 1 ? "en" : ""}`
      : "alles grün";
const head = [
  `# Freitagslauf ${date}: ${verdict}`,
  "",
  failed.length || newCount
    ? "Bitte anschauen: Was rot oder **neu** ist, steht unten. Bekanntes ist in `tests/weekly/known.json` eingetragen."
    : "Nichts zu tun. Alle Bereiche grün, nur bekannte Auffälligkeiten.",
  "",
];
if (process.env.RUN_URL) head.push(`[Zum Lauf in GitHub](${process.env.RUN_URL})`, "");
writeFileSync(join(dir, "report.md"), [...head, ...lines].join("\n"));
writeFileSync(join(dir, "title.txt"), `Freitagslauf ${date}: ${verdict}`);
console.log([...head, ...lines].join("\n"));
process.exit(failed.length || newCount ? 1 : 0);
