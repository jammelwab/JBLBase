# Klick-Tests

Die echte App (Debug-Build mit eingebautem Frontend) startet unter
[tauri-driver](https://v2.tauri.app/develop/tests/webdriver/) und wird per
WebDriver bedient: Knöpfe anklicken, Züge auf dem Brett spielen, Texte und
gespeicherte Dateien prüfen. Jede Testdatei bekommt einen eigenen, leeren
Home-Ordner, also eine frische Installation.

Läuft in GitHub unter Linux (`.github/workflows/e2e.yml`), bei PRs, die die App
ändern, und im Freitagslauf. tauri-driver gibt es nur für Linux und Windows,
nicht für macOS.

## Lokal (Linux)

```sh
sudo apt-get install webkitgtk-webdriver xvfb  # ältere Ubuntu: webkit2gtk-driver
cargo install tauri-driver --locked
./e2e/prepare-engines.sh                  # Stockfish 19 und Patricia mitliefern
pnpm build-vite && (cd src-tauri && cargo build)
cd e2e && npm ci && xvfb-run -a npm test
```

Bildschirmfotos landen in `e2e/screenshots/`.

## Neuer Ablauf

Eine Datei `tests/NN-name.test.mjs`. Hilfen in `app.mjs` (`clickText`,
`byText`, `move(b, "e2", "e4")`, `waitForText`, `shot`) und `flows.mjs`
(`freshStartGerman`, `restart`).
