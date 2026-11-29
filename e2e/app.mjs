// Starts the real JBLBase app (a debug build with the frontend embedded) under
// tauri-driver and hands out a WebdriverIO browser for it. Every start gets
// its own empty home folder, so each test file sees a fresh installation:
// no settings, no repertoires, no engines, no account.
//
// Needs (Linux): tauri-driver (cargo install tauri-driver), WebKitWebDriver
// (package webkit2gtk-driver) and a display (xvfb-run). The app binary comes
// from JBLBASE_APP or src-tauri/target/debug/en-croissant.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { remote } from "webdriverio";

const here = dirname(fileURLToPath(import.meta.url));
export const APP =
  process.env.JBLBASE_APP ?? resolve(here, "../src-tauri/target/debug/en-croissant");
export const SHOTS = process.env.E2E_SHOTS ?? resolve(here, "screenshots");

let port = 4444;

/**
 * Starts the app. `home` is a fresh folder unless given (to start a second
 * time on the same data). Returns { browser, home, stop }.
 */
export async function startApp({ home } = {}) {
  home ??= mkdtempSync(join(tmpdir(), "jblbase-e2e-"));
  for (const d of [".config", ".local/share", ".cache", "Documents"]) {
    mkdirSync(join(home, d), { recursive: true });
  }
  const p = port++;
  const driver = spawn("tauri-driver", ["--port", String(p), "--native-port", String(p + 1000)], {
    env: {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: join(home, ".config"),
      XDG_DATA_HOME: join(home, ".local/share"),
      XDG_CACHE_HOME: join(home, ".cache"),
      XDG_DOCUMENTS_DIR: join(home, "Documents"),
      // WebKit in a container: no GPU, no sandbox for the web process
      WEBKIT_DISABLE_COMPOSITING_MODE: "1",
      WEBKIT_DISABLE_DMABUF_RENDERER: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  driver.stdout.on("data", (d) => (log += d));
  driver.stderr.on("data", (d) => (log += d));
  await waitForPort(p);
  let browser;
  try {
    browser = await remote({
      hostname: "127.0.0.1",
      port: p,
      logLevel: "error",
      capabilities: {
        "tauri:options": { application: APP },
      },
      connectionRetryCount: 2,
    });
  } catch (e) {
    driver.kill();
    throw new Error(`App start failed: ${e.message}\n${log.slice(-2000)}`);
  }
  await browser.setTimeout({ implicit: 0 });
  return {
    browser,
    home,
    async stop() {
      await browser.deleteSession().catch(() => {});
      driver.kill();
      await new Promise((r) => setTimeout(r, 500));
    },
  };
}

async function waitForPort(p) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${p}/status`);
      if (res.ok || res.status) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`tauri-driver did not answer on port ${p}`);
}

/** Saves a screenshot under e2e/screenshots (uploaded by the workflow). */
export async function shot(browser, name) {
  mkdirSync(SHOTS, { recursive: true });
  const file = join(SHOTS, `${name}.png`);
  writeFileSync(file, Buffer.from(await browser.takeScreenshot(), "base64"));
  return file;
}

/**
 * The element showing `text` (exactly, or containing it). With several, the
 * last shown one wins: dialogs come last in the page, on top of everything.
 */
export async function byText(browser, text, { timeout = 15000, exact = false } = {}) {
  const xpath = exact
    ? `//*[normalize-space(text())="${text}"]`
    : `//*[contains(normalize-space(text()),"${text}")]`;
  let found;
  await browser.waitUntil(
    async () => {
      found = undefined;
      for (const el of await browser.$$(xpath)) if (await el.isDisplayed()) found = el;
      return !!found;
    },
    { timeout, timeoutMsg: `Text nicht gefunden: "${text}"` },
  );
  return found;
}

/** Clicks the button (or link) with this text. */
export async function clickText(browser, text, opts = {}) {
  const el = await byText(browser, text, opts);
  const button = await el.$("./ancestor-or-self::*[self::button or self::a or @role='button'][1]");
  const target = (await button.isExisting()) ? button : el;
  // Buttons can be disabled for a moment (e.g. while a line plays)
  await browser.waitUntil(async () => (await target.getAttribute("disabled")) === null, {
    timeout: opts.enabledTimeout ?? 20000,
    timeoutMsg: `Knopf bleibt gesperrt: "${text}"`,
  });
  await target.click();
  return target;
}

/** Text of the whole window, to check what is shown. */
export async function pageText(browser) {
  return browser.execute(() => document.body.innerText);
}

/** Center of a square ("e4") on the visible board, in window coordinates. */
export async function squareAt(browser, square) {
  return browser.execute((sq) => {
    const boards = [...document.querySelectorAll("cg-board")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 50 && r.height > 50;
    });
    const board = boards[boards.length - 1];
    if (!board) return null;
    const r = board.getBoundingClientRect();
    const white = !board.closest(".orientation-black");
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]) - 1;
    const col = white ? file : 7 - file;
    const row = white ? 7 - rank : rank;
    return {
      x: Math.round(r.x + ((col + 0.5) * r.width) / 8),
      y: Math.round(r.y + ((row + 0.5) * r.height) / 8),
    };
  }, square);
}

/** Plays a move on the visible board by clicking both squares ("e2", "e4"). */
export async function move(browser, from, to) {
  for (const sq of [from, to]) {
    const p = await squareAt(browser, sq);
    if (!p) throw new Error("Kein Brett zu sehen");
    await browser
      .action("pointer", { parameters: { pointerType: "mouse" } })
      .move({ x: p.x, y: p.y, origin: "viewport" })
      .down()
      .up()
      .perform();
    await browser.pause(150);
  }
}

/** Waits until the window shows this text somewhere. */
export async function waitForText(browser, text, timeout = 15000) {
  await browser.waitUntil(async () => (await pageText(browser)).includes(text), {
    timeout,
    timeoutMsg: `Text erscheint nicht: "${text}"`,
  });
}
