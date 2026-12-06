// Rollen und Einzelrechte (1.2.35).
//
// Nutzer, Nutzer mit einzelnen Rechten und Admins. Admins haben jedes Recht.
// Die Rechte stehen als Custom Claim `perms` im Firebase-Konto; gesetzt
// werden sie im Admin-Fenster über die Function adminSetPermissions, die
// Sicherheitsregeln prüfen sie (hasPerm in firebase/firestore.rules).
//
// Die Liste muss zu PERMISSIONS in firebase/functions/src/roles.ts passen.

import type { CloudAccount } from "./auth";

export const PERMISSIONS = [
    "deepEvals",
    "sharedEvals",
    "noLimits",
    "coachTest",
    "motifTrainer",
    "rivalry",
    "idols",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Perms = Partial<Record<Permission, true>>;

export function isPermission(value: unknown): value is Permission {
    return typeof value === "string" && (PERMISSIONS as readonly string[]).includes(value);
}

/** Die gesetzten Rechte aus dem Claim `perms`; Unbekanntes fällt weg. */
export function parsePerms(raw: unknown): Perms {
    const perms: Perms = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return perms;
    for (const [key, value] of Object.entries(raw)) {
        if (isPermission(key) && value === true) perms[key] = true;
    }
    return perms;
}

/** Darf das Konto das? Admins dürfen alles, ohne Konto nichts. */
export function can(
    account: Pick<CloudAccount, "role" | "perms"> | null | undefined,
    perm: Permission,
): boolean {
    if (!account) return false;
    return account.role === "admin" || account.perms[perm] === true;
}

/** Stufe zum Anzeigen: Admin, Nutzer mit Rechten oder Nutzer. */
export type AccountLevel = "admin" | "extended" | "user";

export function accountLevel(account: {
    role?: string;
    admin?: boolean;
    perms: Perms;
}): AccountLevel {
    if (account.role === "admin" || account.admin === true) return "admin";
    return PERMISSIONS.some((p) => account.perms[p]) ? "extended" : "user";
}

/** Ein Konto in der Liste des Admin-Fensters (Function adminListUsers). */
export type AdminUser = {
    uid: string;
    email: string | null;
    emailVerified: boolean;
    name: string | null;
    method: "email" | "lichess";
    createdAt: string | null;
    lastSignIn: string | null;
    disabled: boolean;
    allowed: boolean;
    admin: boolean;
    perms: Perms;
    /** Zusatzinfos (1.2.49); null bei älteren Functions. */
    extras: AdminUserExtras | null;
};

export type AdminDevice = {
    id: string;
    version: string | null;
    os: string | null;
    lastDay: string;
};

export type AdminUserExtras = {
    lichess: string | null;
    chesscom: string | null;
    coachXp: number | null;
    coachStreak: number | null;
    coachUpdatedAt: string | null;
    repertoires: number | null;
    cards: number | null;
    consentVersion: string | null;
    consentAt: string | null;
    activity: { activeDays: number; reads: number; writes: number; devices: AdminDevice[] };
};

function parseExtras(raw: unknown): AdminUserExtras | null {
    if (!raw || typeof raw !== "object") return null;
    const e = raw as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" && v ? v : null);
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const a = (e.activity && typeof e.activity === "object" ? e.activity : {}) as Record<
        string,
        unknown
    >;
    const devices = Array.isArray(a.devices)
        ? a.devices
              .filter((d): d is Record<string, unknown> => !!d && typeof d === "object")
              .filter((d) => typeof d.id === "string")
              .map((d) => ({
                  id: d.id as string,
                  version: str(d.version),
                  os: str(d.os),
                  lastDay: str(d.lastDay) ?? "",
              }))
        : [];
    return {
        lichess: str(e.lichess),
        chesscom: str(e.chesscom),
        coachXp: n(e.coachXp),
        coachStreak: n(e.coachStreak),
        coachUpdatedAt: str(e.coachUpdatedAt),
        repertoires: n(e.repertoires),
        cards: n(e.cards),
        consentVersion: str(e.consentVersion),
        consentAt: str(e.consentAt),
        activity: {
            activeDays: n(a.activeDays) ?? 0,
            reads: n(a.reads) ?? 0,
            writes: n(a.writes) ?? 0,
            devices,
        },
    };
}

export function parseAdminUsers(data: unknown): AdminUser[] {
    const list = (data as { users?: unknown } | null)?.users;
    if (!Array.isArray(list)) return [];
    const str = (v: unknown) => (typeof v === "string" ? v : null);
    return list
        .filter((u): u is Record<string, unknown> => !!u && typeof u === "object")
        .filter((u) => typeof u.uid === "string")
        .map((u) => ({
            uid: u.uid as string,
            email: str(u.email),
            emailVerified: u.emailVerified === true,
            name: str(u.name),
            method: u.method === "lichess" ? "lichess" : "email",
            createdAt: str(u.createdAt),
            lastSignIn: str(u.lastSignIn),
            disabled: u.disabled === true,
            allowed: u.allowed === true,
            admin: u.admin === true,
            perms: parsePerms(u.perms),
            extras: parseExtras(u.extras),
        }));
}

/** Filter im Admin-Fenster (1.2.49). */
export const USER_FILTERS = [
    "all",
    "admin",
    "extended",
    "notListed",
    "unverified",
    "disabled",
] as const;
export type UserFilter = (typeof USER_FILTERS)[number];

export function matchesFilter(u: AdminUser, filter: UserFilter): boolean {
    switch (filter) {
        case "all":
            return true;
        case "admin":
        case "extended":
            return accountLevel(u) === filter;
        case "notListed":
            return !u.allowed && !u.admin;
        case "unverified":
            return u.method === "email" && !!u.email && !u.emailVerified;
        case "disabled":
            return u.disabled;
    }
}

/**
 * Suche im Admin-Fenster: Name, E-Mail, uid oder ein verknüpfter Lichess-
 * oder Chess.com-Name enthält den Text.
 */
export function filterUsers(
    users: AdminUser[],
    query: string,
    filter: UserFilter = "all",
): AdminUser[] {
    const q = query.trim().toLowerCase();
    return users.filter(
        (u) =>
            matchesFilter(u, filter) &&
            (!q ||
                [u.name, u.email, u.uid, u.extras?.lichess, u.extras?.chesscom].some((v) =>
                    v?.toLowerCase().includes(q),
                )),
    );
}

/**
 * Muss die App ihr Token erneuern? roles/{uid} wurde nach dem Ausstellen
 * des Tokens geändert, die Claims darin sind also veraltet.
 */
export function rolesNewerThanToken(rolesUpdatedAt: number | null, tokenIssuedAt: number): boolean {
    return rolesUpdatedAt !== null && rolesUpdatedAt > tokenIssuedAt;
}
