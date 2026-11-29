// Du gegen JBL: Partie mit der mitgelieferten Engine (Stockfish 19, beim
// ersten Start aus den Ressourcen kopiert). JBL antwortet auf jeden Zug, und
// der Coach sagt zu jedem eigenen Zug etwas.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { byText, clickText, move, pageText, shot } from "../app.mjs";
import { freshStartGerman } from "../flows.mjs";

let app;
after(() => app?.stop());

/** Half moves in the move list ("1.e4♘c6 2.♘f3" → 3). */
async function plies(b) {
  return b.execute(() => {
    const moves = document.querySelectorAll("[class*='moveText']");
    return moves.length;
  });
}

/** What the coach said last (the line under "Du"). */
async function coachSays(b) {
  const m = /\nDu\n+([^\n]+)\n/.exec(await pageText(b));
  return m?.[1] ?? "";
}

test("Partie gegen JBL: drei Züge, JBL antwortet, der Coach kommentiert", async () => {
  app = await freshStartGerman();
  const b = app.browser;
  await clickText(b, "Gegen JBL spielen", { exact: true });
  await shot(b, "05-einstellungen");
  // Beim ersten Start kopiert die App die Engines (Stockfish über 100 MB),
  // bis dahin ist der Knopf gesperrt
  try {
    await clickText(b, "Los geht's", { exact: true, enabledTimeout: 120000 });
  } catch (e) {
    // Was die App von den Engines hält: Ordner und Liste
    const data = join(app.home, ".local/share/de.jammelwab.jblbase");
    const list = (dir) =>
      existsSync(dir) ? readdirSync(dir, { recursive: true }).join(", ") : "(fehlt)";
    console.log(`Engine-Ordner: ${list(join(data, "engines"))}`);
    const json = join(data, "engines/engines.json");
    if (existsSync(json)) console.log(`engines.json: ${readFileSync(json, "utf8")}`);
    console.log(`Seite: ${(await pageText(b)).slice(-600)}`);
    await shot(b, "05-gesperrt");
    throw e;
  }
  await b.pause(1000);

  const said = [];
  for (const [i, [from, to]] of [
    ["e2", "e4"],
    ["g1", "f3"],
    ["f1", "c4"],
  ].entries()) {
    const before = await plies(b);
    await move(b, from, to);
    // JBL denkt und zieht: zwei Halbzüge mehr in der Liste
    await b.waitUntil(async () => (await plies(b)) >= before + 2, {
      timeout: 30000,
      timeoutMsg: `JBL antwortet nicht auf Zug ${i + 1} (${from}-${to})`,
    });
    await b.waitUntil(async () => (await coachSays(b)).length > 0, {
      timeout: 15000,
      timeoutMsg: `Coach sagt nichts zu Zug ${i + 1}`,
    });
    said.push(await coachSays(b));
  }
  await shot(b, "05-partie");
  console.log(`Coach: ${said.join(" / ")}`);
  assert.equal(said.length, 3);

  // Die Engine wurde beim ersten Start in den Engine-Ordner kopiert
  const bundled = join(app.home, ".local/share/de.jammelwab.jblbase/engines/bundled");
  assert.ok(existsSync(bundled), `Kein Ordner ${bundled}`);
  assert.ok(
    readdirSync(bundled).some((d) => d.startsWith("stockfish")),
    "Stockfish nicht kopiert",
  );
});
