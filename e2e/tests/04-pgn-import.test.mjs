// PGN-Import: eine Partie als Text einfügen, sie öffnet sich mit Spielern,
// Ergebnis, Zügen und Kommentar, und die Züge lassen sich durchgehen.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { byText, clickText, pageText, shot } from "../app.mjs";
import { freshStartGerman } from "../flows.mjs";

let app;
after(() => app?.stop());

const PGN = `[Event "E2E Partie"]
[White "Aaron"]
[Black "Jannick"]
[Result "0-1"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 { Najdorf } 6. Be3 e5 0-1`;

test("Partie als Text importieren und durchgehen", async () => {
  app = await freshStartGerman();
  const b = app.browser;
  await clickText(b, "Spiel importieren", { exact: true });
  const area = await b.$("textarea");
  await area.waitForDisplayed();
  await area.setValue(PGN);
  await clickText(b, "Importieren", { exact: true });

  await byText(b, "Aaron - Jannick");
  await byText(b, "Najdorf");
  await shot(b, "04-importiert");
  const text = await pageText(b);
  // Turniername und Spieler stehen in Eingabefeldern (zum Bearbeiten)
  const fields = await b.execute(() => [...document.querySelectorAll("input")].map((i) => i.value));
  assert.ok(fields.includes("E2E Partie") || text.includes("E2E Partie"), "Turniername fehlt");
  assert.ok(text.includes("0-1") || text.includes("0–1"), "Ergebnis fehlt");
  assert.ok(text.includes("cxd4"), "Züge fehlen");

  // Zum letzten Zug: die Stellung nach 6...e5
  const fenBefore = await currentFen(b);
  const toEnd = await b.$("button:has(svg.tabler-icon-chevrons-right)");
  await toEnd.click();
  await b.waitUntil(async () => (await currentFen(b)) !== fenBefore, {
    timeout: 5000,
    timeoutMsg: "Stellung ändert sich nicht beim Springen ans Ende",
  });
  assert.equal(
    (await currentFen(b)).split(" ")[0],
    "rnbqkb1r/1p3ppp/p2p1n2/4p3/3NP3/2N1B3/PPP2PPP/R2QKB1R",
  );
  await shot(b, "04-letzter-zug");
});

/** The FEN field in the game info. */
async function currentFen(b) {
  return b.execute(() => {
    const input = [...document.querySelectorAll("input")].find(
      (i) => / [wb] /.test(i.value) && i.value.includes("/"),
    );
    return input?.value ?? "";
  });
}
