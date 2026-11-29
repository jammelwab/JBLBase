// Zwei Testkonten im Emulator: der Handtest „mit zweitem Konto“ als
// automatischer Ablauf. Alice und Ben sind Mitglieder, Carol nicht. Es läuft
// der echte App-Code (Repertoire-Sync, Teilen, Positionsspeicher) gegen die
// echten Sicherheitsregeln. Start mit `npm run test:sync` (braucht Java).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import * as firestore from "firebase/firestore";
import {
  cloudRepertoires,
  cloudShares,
  ownRecipientKeys,
  parseRecipient,
  pushEvals,
  syncRepertoires,
  syncShares,
} from "./.build/sync.mjs";

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-jblbase-accounts",
    firestore: {
      rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"),
    },
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await firestore.setDoc(firestore.doc(ctx.firestore(), "config/access"), {
      emails: ["alice@example.org", "ben@example.org"],
      lichess: [],
    });
  });
});

/** Ein Konto, wie die App es nach der Anmeldung kennt. */
function account(uid, claims = {}) {
  const email = `${uid}@example.org`;
  const db = env.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();
  return {
    uid,
    db,
    cf: { db, firestore },
    keys: ownRecipientKeys({ email, emailVerified: true, method: "email", displayName: null }),
  };
}

/** Ein Gerät eines Kontos: Dateien im Speicher, die Cloud über den Emulator. */
function device(acc, name) {
  const cloud = cloudRepertoires(acc.cf, acc.uid);
  const files = new Map();
  const meta = new Map();
  let ids = 0;
  let clock = Date.now();
  const strip = (file) => file.slice(6, -4);
  return {
    files,
    file(path, pgn, info = { type: "repertoire", tags: [] }) {
      const old = files.get(path);
      files.set(path, { info: old ? old.info : info, pgn, modifiedAt: ++clock });
    },
    async listLocal() {
      return [...files]
        .filter(([, f]) => !f.info.shared)
        .map(([path, f]) => ({
          file: `/docs/${path}.pgn`,
          path,
          info: f.info,
          pgn: f.pgn,
          modifiedAt: f.modifiedAt,
        }));
    },
    async writeLocal(path, info, pgn) {
      files.set(path, { info, pgn, modifiedAt: ++clock });
      return `/docs/${path}.pgn`;
    },
    async moveLocal(file, path) {
      files.set(path, files.get(strip(file)));
      files.delete(strip(file));
      return `/docs/${path}.pgn`;
    },
    async trashLocal(file) {
      files.delete(strip(file));
    },
    async setLocalInfo(file, info) {
      files.get(strip(file)).info = info;
    },
    async renameDecks() {},
    newId: () => `${name}-${++ids}`,
    now: () => ++clock,
    fetchChanged: (afterCursor) => cloud.fetchChanged(afterCursor),
    fetchOne: (id) => cloud.fetchOne(id),
    put: (id, state) => cloud.put(id, state),
    async metaGet(key) {
      return meta.get(key) ?? null;
    },
    async metaSet(key, value) {
      if (value === null) meta.delete(key);
      else meta.set(key, value);
    },
  };
}

/** Das Teilen beim Cloud-Sync, wie die App es auf einem Gerät macht. */
function shareBackend(acc, dev) {
  const shares = cloudShares(acc.cf);
  return {
    uid: acc.uid,
    ownerName: acc.uid,
    listOwn: () => shares.listOwn(acc.uid),
    listIncoming: () => shares.listIncoming(acc.keys),
    update: (id, content) => shares.update(id, content),
    async ownRepertoires() {
      return [...dev.files.values()]
        .filter((f) => !f.info.shared && f.info.id)
        .map((f) => ({ id: f.info.id, name: f.info.name ?? "Rep", color: "white", pgn: f.pgn }));
    },
    async sharedFiles() {
      return [...dev.files]
        .filter(([, f]) => f.info.shared)
        .map(([path, f]) => ({ file: `/docs/${path}.pgn`, shared: f.info.shared }));
    },
    async writeShared(share, existing) {
      const path = existing ? existing.file.slice(6, -4) : `Geteilt/${share.name}`;
      dev.files.set(path, {
        info: {
          type: "repertoire",
          tags: [],
          shared: { id: share.id, from: share.ownerName, hash: share.hash },
        },
        pgn: share.pgn,
        modifiedAt: Date.now(),
      });
    },
    async markEnded(file) {
      dev.files.get(file.file.slice(6, -4)).info.shared.ended = true;
    },
  };
}

const ITALIENISCH = '[Event "Italienisch"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *\n';
const ITALIENISCH_NEU = '[Event "Italienisch"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n';

describe("zwei Konten: ein Repertoire teilen", () => {
  test("Alice teilt, Ben nimmt an, bekommt Änderungen und behält es nach dem Zurückziehen", async () => {
    const alice = account("alice");
    const ben = account("ben");
    const laptop = device(alice, "laptop");
    const benPc = device(ben, "ben-pc");

    // Alice legt ein Repertoire an und synchronisiert, damit es eine Cloud-Id hat
    laptop.file("Weiß/Italienisch", ITALIENISCH);
    await syncRepertoires(laptop, "alice");
    const { id } = laptop.files.get("Weiß/Italienisch").info;
    assert.ok(id, "Repertoire hat nach dem Sync eine Cloud-Id");

    // Alice teilt mit Bens Adresse (so wie im Teilen-Fenster getippt)
    const key = parseRecipient("  Ben@Example.org ");
    assert.equal(key, "email:ben@example.org");
    const shareId = await cloudShares(alice.cf).create("alice", key, id, {
      ownerName: "Alice",
      name: "Italienisch",
      color: "white",
      pgn: ITALIENISCH,
    });

    // Ben sieht die Einladung, hat aber noch keine Datei
    const incoming = await cloudShares(ben.cf).listIncoming(ben.keys);
    assert.deepEqual(
      incoming.map((s) => [s.name, s.status, s.ownerName]),
      [["Italienisch", "pending", "Alice"]],
    );
    let r = await syncShares(shareBackend(ben, benPc));
    assert.deepEqual(r, { sent: 0, received: 0, ended: 0 });

    // Ben nimmt an: beim nächsten Sync liegt die Datei bei ihm
    await cloudShares(ben.cf).accept(shareId, "ben");
    r = await syncShares(shareBackend(ben, benPc));
    assert.equal(r.received, 1);
    assert.equal(benPc.files.get("Geteilt/Italienisch").pgn, ITALIENISCH);

    // Ein zweiter Sync ohne Änderung lädt nichts erneut
    r = await syncShares(shareBackend(ben, benPc));
    assert.deepEqual(r, { sent: 0, received: 0, ended: 0 });

    // Alice ändert ihr Repertoire: ihr Sync schickt die neue Fassung, Ben bekommt sie
    laptop.file("Weiß/Italienisch", ITALIENISCH_NEU);
    laptop.files.get("Weiß/Italienisch").info.name = "Italienisch";
    r = await syncShares(shareBackend(alice, laptop));
    assert.equal(r.sent, 1);
    r = await syncShares(shareBackend(ben, benPc));
    assert.equal(r.received, 1);
    assert.equal(benPc.files.get("Geteilt/Italienisch").pgn, ITALIENISCH_NEU);

    // Das geteilte Repertoire landet nicht in Bens eigenen Repertoires
    await syncRepertoires(benPc, "ben");
    const bensCloud = await firestore.getDocs(
      firestore.collection(ben.db, "users/ben/repertoires"),
    );
    assert.equal(bensCloud.size, 0);

    // Alice zieht zurück: Ben behält die letzte Fassung, als beendet markiert
    await cloudShares(alice.cf).remove(shareId);
    r = await syncShares(shareBackend(ben, benPc));
    assert.equal(r.ended, 1);
    const kept = benPc.files.get("Geteilt/Italienisch");
    assert.equal(kept.pgn, ITALIENISCH_NEU);
    assert.equal(kept.info.shared.ended, true);
  });

  test("Ben darf das geteilte Repertoire nicht ändern und nicht weitergeben", async () => {
    const alice = account("alice");
    const ben = account("ben");
    const shareId = await cloudShares(alice.cf).create("alice", "email:ben@example.org", "rep-1", {
      ownerName: "Alice",
      name: "Italienisch",
      color: "white",
      pgn: ITALIENISCH,
    });
    await cloudShares(ben.cf).accept(shareId, "ben");

    // Inhalt ändern geht nur für Alice
    await assertFails(
      cloudShares(ben.cf).update(shareId, {
        ownerName: "Alice",
        name: "Italienisch",
        color: "white",
        pgn: "1. f3 e5 2. g4 Qh4# *",
      }),
    );
    // Den Empfänger umschreiben geht für niemanden außer beim Anlegen
    await assertFails(
      firestore.updateDoc(firestore.doc(ben.db, "shares", shareId), {
        recipientKey: "email:carol@example.org",
      }),
    );
    // Ben kann keine Freigabe im Namen von Alice anlegen
    await assertFails(
      firestore.setDoc(firestore.doc(ben.db, "shares", "fake"), {
        ownerUid: "alice",
        ownerName: "Alice",
        recipientKey: "email:ben@example.org",
        sourceId: "rep-1",
        name: "X",
        color: "white",
        pgn: "*",
        hash: "x",
        status: "pending",
        createdAt: firestore.serverTimestamp(),
        updatedAt: firestore.serverTimestamp(),
      }),
    );
    // Ablehnen bzw. Entfernen darf Ben
    await assertSucceeds(cloudShares(ben.cf).remove(shareId));
  });

  test("ein drittes Konto sieht nichts, auch nicht mit Bens Einladung", async () => {
    const alice = account("alice");
    const carol = account("carol");
    const shareId = await cloudShares(alice.cf).create("alice", "email:ben@example.org", "rep-1", {
      ownerName: "Alice",
      name: "Italienisch",
      color: "white",
      pgn: ITALIENISCH,
    });
    await assertFails(firestore.getDoc(firestore.doc(carol.db, "shares", shareId)));
    await assertFails(cloudShares(carol.cf).accept(shareId, "carol"));
    // Ein Mitglied, aber nicht der Empfänger, sieht die Einladung auch nicht
    const ben2 = account("ben", {});
    const other = { ...ben2, keys: ["email:someone@example.org"] };
    await assertFails(cloudShares(other.cf).listIncoming(["email:alice@example.org"]));
  });

  test("Alice kann ihre eigene Einladung nicht selbst annehmen", async () => {
    const alice = account("alice");
    const shareId = await cloudShares(alice.cf).create("alice", "email:ben@example.org", "rep-1", {
      ownerName: "Alice",
      name: "Italienisch",
      color: "white",
      pgn: ITALIENISCH,
    });
    await assertFails(cloudShares(alice.cf).accept(shareId, "alice"));
  });
});

describe("zwei Konten: getrennte Daten", () => {
  test("Repertoires und Fortschritt des einen Kontos sind für das andere zu", async () => {
    const alice = account("alice");
    const ben = account("ben");
    const laptop = device(alice, "laptop");
    laptop.file("Schwarz/Sizilianisch", "1. e4 c5 *");
    await syncRepertoires(laptop, "alice");

    await assertFails(firestore.getDocs(firestore.collection(ben.db, "users/alice/repertoires")));
    await assertFails(firestore.getDoc(firestore.doc(ben.db, "users/alice")));
    await assertFails(firestore.getDoc(firestore.doc(ben.db, "users/alice/motif/progress")));
    await assertFails(
      firestore.setDoc(firestore.doc(ben.db, "users/alice/repertoires/x"), { name: "Weg damit" }),
    );
  });

  test("zwei Geräte desselben Kontos sehen dasselbe, das andere Konto nicht", async () => {
    const alice = account("alice");
    const ben = account("ben");
    const laptop = device(alice, "laptop");
    const desktop = device(alice, "desktop");
    const benPc = device(ben, "ben-pc");
    laptop.file("Weiß/Italienisch", ITALIENISCH);
    await syncRepertoires(laptop, "alice");
    await syncRepertoires(desktop, "alice");
    await syncRepertoires(benPc, "ben");
    assert.equal(desktop.files.get("Weiß/Italienisch")?.pgn, ITALIENISCH);
    assert.equal(benPc.files.size, 0);
  });
});

/** Ein Ergebnis, wie der lokale Positionsspeicher es herausgibt. */
function syncEval(n, depth) {
  return {
    position: n.toString(16).padStart(32, "0"),
    engine: "Stockfish 17",
    depth,
    multipv: 1,
    lines: [{ multipv: 1, depth, nodes: 1000, nps: 1000, uci: ["e2e4"], wdl: null, cp: 20 }],
  };
}

describe("zwei Konten: Rechte (Nutzer gegen Nutzer mit Rechten)", () => {
  test("nur das Konto mit deepEvals speichert tiefer als 28", async () => {
    const alice = account("alice");
    const ben = account("ben", { perms: { deepEvals: true } });
    const own = (acc) => firestore.collection(acc.db, `users/${acc.uid}/evals`);
    await assertFails(pushEvals(alice.cf, own(alice), [syncEval(1, 34)], false));
    await assertSucceeds(pushEvals(alice.cf, own(alice), [syncEval(1, 28)], false));
    await assertSucceeds(pushEvals(ben.cf, own(ben), [syncEval(1, 34)], false));
  });

  test("nur das Konto mit sharedEvals schreibt in den gemeinsamen Speicher", async () => {
    const alice = account("alice");
    const ben = account("ben", { perms: { sharedEvals: true } });
    await assertFails(
      pushEvals(alice.cf, firestore.collection(alice.db, "evals"), [syncEval(2, 20)], true),
    );
    await assertSucceeds(
      pushEvals(ben.cf, firestore.collection(ben.db, "evals"), [syncEval(2, 20)], true),
    );
    // Lesen dürfen beide
    const id = encodeURIComponent(`Stockfish 17|1|${syncEval(2, 0).position}`);
    await assertSucceeds(firestore.getDoc(firestore.doc(alice.db, "evals", id)));
  });

  test("Motiv-Fortschritt nur mit motifTrainer, und nur der eigene", async () => {
    const alice = account("alice");
    const ben = account("ben", { perms: { motifTrainer: true } });
    const doc = (acc, uid) => firestore.doc(acc.db, `users/${uid}/motif/progress`);
    const body = { lines: {}, updatedAt: firestore.serverTimestamp() };
    await assertFails(firestore.setDoc(doc(alice, "alice"), body));
    await assertSucceeds(firestore.setDoc(doc(ben, "ben"), body));
    await assertFails(firestore.setDoc(doc(ben, "alice"), body));
  });

  test("ein Konto ohne Platz auf der Liste kommt trotz Rechten nicht hinein", async () => {
    const carol = account("carol", { perms: { deepEvals: true, sharedEvals: true } });
    await assertFails(
      pushEvals(
        carol.cf,
        firestore.collection(carol.db, "users/carol/evals"),
        [syncEval(3, 20)],
        false,
      ),
    );
  });
});
