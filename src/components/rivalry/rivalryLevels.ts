// Coach-Level der beiden Spieler der Rivalität für Admins (1.2.47). Die Level stehen im
// Coach-Stand users/{uid}/coach/state, den ein Admin lesen darf
// (firestore.rules). Welches Konto zu welchem Spieler gehört, erkennt die App am
// Chess.com-Namen im Profil, sonst am Namen oder an der E-Mail des Kontos.

import { parseCloudState } from "@/components/coach/coachSync";
import { levelProgress } from "@/components/coach/coachState";
import { adminListUsers, cloudFirestoreLive } from "@/utils/cloud/auth";
import type { RivalId, RivalPair } from "./rivalryGames";

export type RivalLevel = { id: RivalId; uid: string; level: number; xp: number };

export type LevelCandidate = {
    uid: string;
    name: string | null;
    email: string | null;
    chesscom?: string | null;
};

/** Ordnet Konten den beiden Spielern zu. Der Chess.com-Name zählt vor dem Namen. */
export function matchRivalAccounts(
    players: RivalPair,
    cands: LevelCandidate[],
): Partial<Record<RivalId, string>> {
    const out: Partial<Record<RivalId, string>> = {};
    for (const p of players) {
        const key = p.name.toLowerCase();
        const handle = p.chesscom.toLowerCase();
        const byChesscom = cands.find((c) => (c.chesscom ?? "").trim().toLowerCase() === handle);
        const byName = cands.find((c) => {
            const name = (c.name ?? "").toLowerCase();
            const mail = (c.email ?? "").toLowerCase().split("@")[0];
            return name.includes(key) || mail.includes(key);
        });
        const uid = byChesscom?.uid ?? byName?.uid;
        if (uid && !Object.values(out).includes(uid)) out[p.id] = uid;
    }
    return out;
}

/** Gesamt-XP aus dem Coach-Stand (Summe aller Rechner). */
export function coachXpOf(data: unknown): number | null {
    const state = parseCloudState(data);
    if (!state) return null;
    return Object.values(state.xpByDevice).reduce((s, v) => s + v, 0);
}

/** Nur für Admins: liest Konten, Profile und Coach-Stände. */
export async function fetchRivalLevels(players: RivalPair): Promise<RivalLevel[]> {
    const [users, { db, firestore: fs }] = await Promise.all([
        adminListUsers(),
        cloudFirestoreLive(),
    ]);
    const cands: LevelCandidate[] = await Promise.all(
        users.slice(0, 200).map(async (u) => {
            const snap = await fs.getDoc(fs.doc(db, "users", u.uid)).catch(() => null);
            const chesscom = snap?.exists() ? snap.data().chesscom : null;
            return {
                uid: u.uid,
                name: u.name,
                email: u.email,
                chesscom: typeof chesscom === "string" ? chesscom : null,
            };
        }),
    );
    const match = matchRivalAccounts(players, cands);
    const out: RivalLevel[] = [];
    for (const p of players) {
        const uid = match[p.id];
        if (!uid) continue;
        const snap = await fs.getDoc(fs.doc(db, "users", uid, "coach", "state"));
        const xp = (snap.exists() ? coachXpOf(snap.data()) : null) ?? 0;
        out.push({ id: p.id, uid, level: levelProgress(xp).level, xp });
    }
    return out;
}
