import { Badge } from "@mantine/core";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { AdminUser } from "@/utils/cloud/permissions";

// Gemeinsames für die Liste und die Detailansicht des Admin-Fensters (1.2.49).

export const LEVEL_COLOR = { admin: "orange", extended: "grape", user: "blue" } as const;
export const LEVEL_LABEL = {
  admin: "Settings.Cloud.RoleAdmin",
  extended: "Settings.Cloud.RoleExtended",
  user: "Settings.Cloud.RoleUser",
} as const;

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function userLabel(u: AdminUser): string {
  return u.name || u.email || u.extras?.lichess || u.uid;
}

export function initials(label: string): string {
  const parts = label
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  return (parts[0]?.[0] ?? "?").toUpperCase() + (parts[1]?.[0] ?? "").toUpperCase();
}

/** "vor 3 Tagen" und Ähnliches, in der Sprache der App. */
export function useRelative() {
  const { i18n } = useTranslation();
  return useCallback(
    (iso: string | null) => {
      if (!iso) return "–";
      const ms = Date.parse(iso);
      if (!ms) return "–";
      const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });
      const diff = (ms - Date.now()) / 1000;
      const abs = Math.abs(diff);
      if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
      if (abs < 86400 * 45) return rtf.format(Math.round(diff / 86400), "day");
      if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month");
      return rtf.format(Math.round(diff / (86400 * 365)), "year");
    },
    [i18n.language],
  );
}

/** Zustand eines Kontos als kleine Badges (gesperrt, nicht freigegeben ...). */
export function StatusBadges({ u }: { u: AdminUser }) {
  const { t } = useTranslation();
  return (
    <>
      {u.disabled && (
        <Badge size="xs" color="red" variant="light">
          {t("Settings.Admin.UsersDisabled")}
        </Badge>
      )}
      {!u.allowed && !u.admin && (
        <Badge size="xs" color="gray" variant="light">
          {t("Settings.Admin.UsersNotListed")}
        </Badge>
      )}
      {u.method === "email" && !u.emailVerified && (
        <Badge size="xs" color="yellow" variant="light">
          {t("Settings.Admin.UsersUnverified")}
        </Badge>
      )}
    </>
  );
}
