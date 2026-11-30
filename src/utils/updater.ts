import { notifications } from "@mantine/notifications";
import { ask, message } from "@tauri-apps/plugin-dialog";
import { error, info } from "@tauri-apps/plugin-log";
import { platform } from "@tauri-apps/plugin-os";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import type { TFunction } from "i18next";
import { atom, getDefaultStore } from "jotai";
import { commands } from "@/bindings";
import { UPDATES_ENABLED } from "@/utils/fork";

/** A newer JBLBase release, shown as the download arrow in the corner menu. */
export const availableUpdateAtom = atom<{ version: string; current: string } | null>(null);

let running = false;

/**
 * Checks GitHub releases of JBLBase for a newer version and, after asking,
 * downloads, installs and restarts. With `silent` (start-up and periodic
 * checks) nothing is asked or shown: a found update only lights up the
 * download arrow.
 */
export async function checkForAppUpdate(t: TFunction, { silent = false } = {}) {
    if (!UPDATES_ENABLED || running) return;
    running = true;
    const id = "app-update";
    try {
        const update = await check();
        getDefaultStore().set(
            availableUpdateAtom,
            update ? { version: update.version, current: update.currentVersion } : null,
        );
        if (!update) {
            if (!silent) await message(t("Updater.UpToDate"), { title: "JBLBase" });
            return;
        }
        info(`Update available: ${update.currentVersion} -> ${update.version}`);
        if (silent) return;
        // Windows (1.2.46): der Installer läuft sichtbar (installMode basicUi in
        // tauri.conf.json). Unsichtbar wurde er auf manchen Rechnern blockiert,
        // ohne dass man etwas sah: die App ging zu und das Update fehlte.
        const windows = platform() === "windows";
        const yes = await ask(
            t(windows ? "Updater.Available.MessageWindows" : "Updater.Available.Message", {
                current: update.currentVersion,
                version: update.version,
            }),
            {
                title: t("Updater.Available.Title"),
                okLabel: t("Updater.Install"),
                cancelLabel: t("Updater.Later"),
            },
        );
        if (!yes) return;

        let total = 0;
        let downloaded = 0;
        notifications.show({
            id,
            title: t("Updater.Downloading"),
            message: "0 %",
            loading: true,
            autoClose: false,
            withCloseButton: false,
        });
        // Stop all engines first: on Windows the installer replaces the app
        // while it runs, so no engine may keep running in the background.
        await commands.killAllEngines().catch(console.error);
        await update.downloadAndInstall((event) => {
            if (event.event === "Started") total = event.data.contentLength ?? 0;
            if (event.event === "Progress") {
                downloaded += event.data.chunkLength;
                if (total > 0) {
                    notifications.update({
                        id,
                        message: `${Math.round((downloaded / total) * 100)} %`,
                    });
                }
            }
        });
        notifications.update({
            id,
            title: t(windows ? "Updater.StartingInstaller" : "Updater.Restarting"),
            message: "",
            loading: true,
        });
        await relaunch();
    } catch (cause) {
        const msg = cause instanceof Error ? cause.message : String(cause);
        void error(`Update failed: ${msg}`).catch(console.error);
        notifications.hide(id);
        if (!silent) {
            notifications.show({ title: t("Updater.Failed"), message: msg, color: "red" });
        }
    } finally {
        running = false;
    }
}
