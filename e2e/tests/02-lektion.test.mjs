// JBL Coach: die erste Lektion (Hängende Figuren) wie ein neuer Spieler.
// Ein falscher Zug bekommt einen Hinweis, drei richtige lösen die Lektion,
// es gibt XP, und nach einem Neustart ist die Lektion erledigt.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { byText, clickText, move, pageText, shot, waitForText } from "../app.mjs";
import { freshStartGerman, restart } from "../flows.mjs";

let app;
after(() => app?.stop());

/** After a right move: on to task n (directly, or after its line with "Weiter"). */
async function nextTask(b, n) {
  await b.waitUntil(
    async () => {
      const t = await pageText(b);
      return t.includes(`Aufgabe ${n} von 3`) || t.includes("Richtig!");
    },
    { timeout: 15000, timeoutMsg: `Aufgabe ${n - 1} wurde nicht als richtig erkannt` },
  );
  if (!(await pageText(b)).includes(`Aufgabe ${n} von 3`)) {
    await clickText(b, "Weiter", { exact: true });
    await waitForText(b, `Aufgabe ${n} von 3`);
  }
  await b.pause(400);
}

test("Lektion Hängende Figuren: Fehlversuch, drei Lösungen, XP", async () => {
  app = await freshStartGerman();
  const b = app.browser;
  await clickText(b, "Lektion starten", { exact: true });
  await clickText(b, "Zu den Aufgaben", { exact: true });
  await waitForText(b, "Aufgabe 1 von 3");
  await b.pause(500);

  // Kf1 schlägt nichts: Hinweis, Aufgabe bleibt
  await move(b, "e1", "f1");
  await byText(b, "Nicht ganz");
  await shot(b, "02-falsch");
  assert.ok((await pageText(b)).includes("Aufgabe 1 von 3"));

  await move(b, "d2", "d5"); // Txd5
  await nextTask(b, 2);
  await move(b, "c1", "c6"); // Dxc6+
  await nextTask(b, 3);
  await move(b, "e4", "d5"); // exd5
  // Nach der letzten Folge geht es mit „Weiter“ zum Abschluss
  await b.waitUntil(
    async () => {
      if ((await pageText(b)).includes("+150 XP")) return true;
      await clickText(b, "Weiter", { exact: true, timeout: 1000 }).catch(() => {});
      return false;
    },
    { timeout: 20000, timeoutMsg: "Kein Abschluss mit +150 XP" },
  );
  await shot(b, "02-geschafft");
  await clickText(b, "Fertig", { exact: true });
});

test("Nach dem Neustart ist die Lektion erledigt und die XP sind da", async () => {
  app = await restart(app);
  const b = app.browser;
  await byText(b, "JBL Coach", { exact: true });
  await b.pause(1500);
  const text = await pageText(b);
  assert.ok(
    !text.includes("Neue Lektion freigeschaltet: Hängende Figuren"),
    "Lektion wird wieder angeboten",
  );
  assert.ok(
    text.includes("Neue Lektion freigeschaltet: Figurenwerte"),
    "Nächste Lektion nicht frei",
  );
  assert.match(text, /Level 2/, "XP nicht gespeichert (nicht Level 2)");
  await shot(b, "02-nach-neustart");
});
