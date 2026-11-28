// Motiv-Trainer (1.2.39): der Fortschritt in users/{uid}/motif/progress.
// Nur Fingerabdrücke und Zähler, keine Kursinhalte (siehe motifProgressSync.ts).
// Takes the Firestore module and database as a parameter (see firestoreDocs.ts).

import type { createStore } from "jotai";
import { mergeMotifProgress, parseCloudMotifProgress } from "@/components/motifs/motifProgressSync";
import {
    loadMotifCollections,
    motifCollectionsAtom,
    motifProgressAtom,
} from "@/components/motifs/motifStore";
import type { CloudFirestore } from "./firestoreDocs";

export async function syncMotifProgress(
    { db, firestore: fs }: CloudFirestore,
    uid: string,
    store: ReturnType<typeof createStore>,
): Promise<{ reads: number; writes: number }> {
    await loadMotifCollections();
    const collections = store.get(motifCollectionsAtom);
    // Ohne importierte Sammlung gibt es nichts zuzuordnen
    if (collections.length === 0) return { reads: 0, writes: 0 };
    const ref = fs.doc(db, "users", uid, "motif", "progress");
    const snap = await fs.getDoc(ref);
    const cloud = parseCloudMotifProgress(snap.exists() ? snap.data() : null);
    const result = mergeMotifProgress(store.get(motifProgressAtom), collections, cloud);
    if (result.cloudChanged) {
        await fs.setDoc(ref, { lines: result.cloud, updatedAt: fs.serverTimestamp() });
    }
    // Der Stand kann sich während des Abgleichs geändert haben: nur übernehmen,
    // was die Cloud neuer hatte
    if (result.localChanged) {
        store.set(motifProgressAtom, (now) => {
            const next = { ...now };
            for (const [id, r] of Object.entries(result.local)) {
                const cur = now[id];
                if (!cur || (Date.parse(cur.at) || 0) < (Date.parse(r.at) || 0)) next[id] = r;
            }
            return next;
        });
    }
    return { reads: 1, writes: result.cloudChanged ? 1 : 0 };
}
