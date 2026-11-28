// Upload of evaluations to Firestore (1.2.39). Takes the Firestore module and
// database as a parameter, so the same code runs in the app and against the
// emulator in the tests (firebase/tests/sync.test.mjs).

import type * as Firestore from "firebase/firestore/lite";
import type { SyncEval } from "@/bindings";
import type { CloudFirestore } from "./firestoreDocs";
import { cloudIsDeeper, evalDocId, evalDocument, parseRemoteEval } from "./evalSync";

/** Firestore takes at most 30 values in an "in" query. */
const IN_LIMIT = 30;

export type EvalPushResult = {
    /** Documents written */
    writes: number;
    /** Documents read to compare depths */
    reads: number;
    /** Cloud versions that were deeper and stayed (keepDeeper only) */
    deeper: SyncEval[];
};

/**
 * Writes the results in one batch. With `keepDeeper` (non-admins writing to
 * the shared store) it first reads what the cloud has and leaves out every
 * result the cloud already has deeper; the rules refuse those writes too.
 */
export async function pushEvals(
    { db, firestore: fs }: CloudFirestore,
    col: Firestore.CollectionReference,
    evals: SyncEval[],
    keepDeeper: boolean,
): Promise<EvalPushResult> {
    const cloud = new Map<string, SyncEval>();
    let reads = 0;
    if (keepDeeper) {
        const ids = [...new Set(evals.map(evalDocId))];
        const chunks: string[][] = [];
        for (let i = 0; i < ids.length; i += IN_LIMIT) chunks.push(ids.slice(i, i + IN_LIMIT));
        const snaps = await Promise.all(
            chunks.map((chunk) =>
                fs.getDocs(fs.query(col, fs.where(fs.documentId(), "in", chunk))),
            ),
        );
        for (const snap of snaps) {
            // A query that finds nothing still costs one read
            reads += Math.max(1, snap.docs.length);
            for (const d of snap.docs) {
                const e = parseRemoteEval(d.data());
                if (e) cloud.set(d.id, e);
            }
        }
    }
    const deeper: SyncEval[] = [];
    const batch = fs.writeBatch(db);
    const updatedAt = fs.serverTimestamp();
    let writes = 0;
    for (const e of evals) {
        const id = evalDocId(e);
        const there = cloud.get(id) ?? null;
        if (there && cloudIsDeeper(there, e)) {
            deeper.push(there);
            continue;
        }
        batch.set(fs.doc(col, id), { ...evalDocument(e), updatedAt });
        writes++;
    }
    if (writes > 0) await batch.commit();
    return { writes, reads, deeper };
}
