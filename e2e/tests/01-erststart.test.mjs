// Frische Installation: Sprache wählen, ohne Konto weiter, Startseite.
// Beim zweiten Start fragt die App nichts mehr und bleibt auf Deutsch.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { byText, clickText, pageText, shot, startApp } from "../app.mjs";
import { restart } from "../flows.mjs";

let app;
after(() => app?.stop());

test("Erststart: Sprache, Anmeldung überspringen, Startseite", async () => {
  app = await startApp();
  const b = app.browser;
  await b.setWindowSize(1300, 850).catch(() => {});
  await byText(b, "Choose your language");
  await shot(b, "01-sprache");
  await clickText(b, "Deutsch", { exact: true });

  await byText(b, "Willkommen bei JBLBase");
  await shot(b, "01-anmeldung");
  await clickText(b, "Ohne Konto weiter", { exact: true });

  for (const card of [
    "Schach spielen",
    "Analysebrett",
    "Repertoire erstellen",
    "JBL Coach",
    "Puzzles",
  ]) {
    await byText(b, card, { exact: true });
  }
  await byText(b, "Neue Lektion freigeschaltet: Hängende Figuren");
  await shot(b, "01-startseite");
});

test("Zweiter Start: keine Fragen mehr, weiter auf Deutsch", async () => {
  app = await restart(app);
  const b = app.browser;
  await byText(b, "Repertoire erstellen", { exact: true });
  await b.pause(1500);
  const text = await pageText(b);
  assert.ok(!text.includes("Choose your language"), "Sprachauswahl kommt erneut");
  assert.ok(!text.includes("Willkommen bei JBLBase"), "Anmeldung kommt erneut");
});
