// Steps that several click tests share.
import { clickText, startApp } from "./app.mjs";

/** First start as a new user: German, no account. Returns the started app. */
export async function freshStartGerman() {
  const app = await startApp();
  await app.browser.setWindowSize(1300, 850).catch(() => {});
  await clickText(app.browser, "Deutsch", { exact: true });
  await clickText(app.browser, "Ohne Konto weiter", { exact: true });
  return app;
}

/** Starts the app again on the data of an earlier start (same home folder). */
export async function restart(app) {
  await app.stop();
  const again = await startApp({ home: app.home });
  await again.browser.setWindowSize(1300, 850).catch(() => {});
  return again;
}
