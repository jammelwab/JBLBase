// Repertoire: anlegen, Züge auf dem Brett eintragen, gespeicherte Datei
// prüfen, nach einem Neustart in der Repertoire-Übersicht wiederfinden.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { byText, clickText, move, pageText, shot } from "../app.mjs";
import { freshStartGerman, restart } from "../flows.mjs";

let app;
after(() => app?.stop());

const NAME = "E2E Italienisch";

test("Repertoire für Weiß anlegen und Züge eintragen", async () => {
  app = await freshStartGerman();
  const b = app.browser;
  await clickText(b, "Anlegen", { exact: true });
  const name = await b.$('input[placeholder="Name des Repertoires"]');
  await name.waitForDisplayed();
  await name.setValue(NAME);
  await clickText(b, "Erstellen", { exact: true });

  await clickText(b, "Zum Aufbauen", { exact: true });
  await b.pause(800);
  for (const [from, to] of [
    ["e2", "e4"],
    ["e7", "e5"],
    ["g1", "f3"],
    ["b8", "c6"],
    ["f1", "c4"],
  ]) {
    await move(b, from, to);
    await b.pause(400);
  }
  await byText(b, "Italian Game");
  await shot(b, "03-repertoire");

  // Die App speichert selbst; die Datei liegt im Dokumente-Ordner
  const file = join(app.home, "JBLBase", `${NAME}.pgn`);
  await b.waitUntil(() => existsSync(file) && readFileSync(file, "utf8").includes("3. Bc4"), {
    timeout: 15000,
    timeoutMsg: `Nicht gespeichert: ${file}`,
  });
  const pgn = readFileSync(file, "utf8");
  assert.match(pgn, /1\. e4 e5 2\. Nf3 Nc6 3\. Bc4/);
  assert.match(pgn, /\[Orientation "white"\]/);
});

test("Nach dem Neustart in der Repertoire-Übersicht", async () => {
  app = await restart(app);
  const b = app.browser;
  // Die Übersicht liest die Dateien von der Platte
  await (await b.$('a[href="/repertoires"]')).click();
  await byText(b, NAME);
  await shot(b, "03-repertoires");
  assert.ok((await pageText(b)).includes(NAME));
});
