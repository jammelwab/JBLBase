// Wochen-Challenge der Rivalität (1.2.51): rivalryChallenges/{id}. Wer die
// Woche zuerst öffnet, legt die Leiter an; danach trägt jeder nur seinen
// eigenen Stand unter results.{uid} ein (firestore.rules).

import {
    type Challenge,
    type ChallengePuzzle,
    parseChallenge,
} from "@/components/rivalry/rivalryChallenge";
import type { DuelFirestore as CloudFirestore } from "./duelCloud";

const COLLECTION = "rivalryChallenges";

/** Liest die Challenge der Woche; fehlt sie, wird sie mit `make` angelegt. */
export async function getOrCreateChallenge(
    { db, firestore: fs }: CloudFirestore,
    id: string,
    make: () => Promise<ChallengePuzzle[]>,
): Promise<Challenge | null> {
    const ref = fs.doc(db, COLLECTION, id);
    const snap = await fs.getDoc(ref);
    if (snap.exists()) return parseChallenge(id, snap.data());
    const puzzles = await make();
    if (puzzles.length === 0) return null;
    await fs.runTransaction(db, async (tx) => {
        const again = await tx.get(ref);
        if (!again.exists()) tx.set(ref, { puzzles, results: {}, createdAt: fs.serverTimestamp() });
    });
    const fresh = await fs.getDoc(ref);
    return fresh.exists() ? parseChallenge(id, fresh.data()) : null;
}

/** Nur lesen (Vorwoche): null, wenn es sie nicht gibt. */
export async function readChallenge(
    { db, firestore: fs }: CloudFirestore,
    id: string,
): Promise<Challenge | null> {
    const snap = await fs.getDoc(fs.doc(db, COLLECTION, id));
    return snap.exists() ? parseChallenge(id, snap.data()) : null;
}

export function listenChallenge(
    { db, firestore: fs }: CloudFirestore,
    id: string,
    onChange: (c: Challenge | null) => void,
): () => void {
    return fs.onSnapshot(
        fs.doc(db, COLLECTION, id),
        (snap) => onChange(snap.exists() ? parseChallenge(id, snap.data()) : null),
        () => onChange(null),
    );
}

/** Den eigenen Stand eintragen: wie weit, und ob der Lauf vorbei ist. */
export async function saveChallengeResult(
    { db, firestore: fs }: CloudFirestore,
    id: string,
    uid: string,
    name: string,
    reached: number,
    done: boolean,
) {
    await fs.updateDoc(fs.doc(db, COLLECTION, id), {
        [`results.${uid}`]: { name, reached, done, at: fs.serverTimestamp() },
    });
}
