# Freitagslauf

Jeden Freitag um 18:00 UTC (19:00 Uhr Winterzeit, 20:00 Uhr Sommerzeit) läuft
`.github/workflows/weekly.yml`. Von Hand: GitHub → Actions → „Freitagslauf“ →
„Run workflow“ (dort lässt sich auch die Zahl der Partien ändern).

## Was geprüft wird

| Teil          | Inhalt                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basis         | alle App-Tests, Typprüfung, Lint, Übersetzungen                                                                                                                                             |
| Cloud         | Sicherheitsregeln, Sync, Teilen und Rechte mit zwei Testkonten (Firestore-Emulator)                                                                                                         |
| Klicks        | die echte App unter Linux, frisch installiert, klickt die Hauptabläufe durch (`e2e/`)                                                                                                       |
| Coach         | 120 Partien gegen JBL (Stockfish 19, jede dritte Partie Patricia 5.1). Jeder eigene Zug wird wie im Coach bewertet, jedes Erklärfenster gegen die Engine nachgerechnet (`coachSim.test.ts`) |
| Lektionen     | jede Aufgabe gegen Stockfish 19, mit der echten Prüfung `judgeTask` (`lessonSim.test.ts`)                                                                                                   |
| Motiv-Trainer | jede Aufgabe der Kursdateien gegen Stockfish (`motifSim.test.ts`), nur mit Kursdateien                                                                                                      |

## Ergebnis

Ein GitHub-Issue mit dem Label **Freitagslauf**, dem Repo-Besitzer zugewiesen
(GitHub schickt dafür eine Mail). Der Bericht der Vorwoche wird geschlossen.
Ist etwas rot oder **neu**, ist auch der Lauf rot und GitHub schickt
zusätzlich die Fehler-Mail.

Bekannte Auffälligkeiten stehen in `known.json`. Was dort steht, macht den
Lauf nicht rot, solange es nicht deutlich häufiger vorkommt (`max`). Ist ein
Punkt behoben, Eintrag löschen; ist etwas Neues gewollt, Eintrag ergänzen.

## Kursdateien für den Motiv-Trainer

Die RMate-Kursdateien gehören nicht ins öffentliche Repository. Damit der
Motiv-Teil trotzdem läuft, können sie verschlüsselt abgelegt werden:

```sh
tar -czf - *.pgn | gpg --symmetric --batch --passphrase "<Schlüssel>" -o tests/weekly/courses.tar.gz.gpg
```

und der Schlüssel als Secret `MOTIF_COURSES_KEY` im Repository. Ohne beides
wird der Teil übersprungen und der Bericht sagt das.

## Lokal

```sh
STOCKFISH_PATH=/pfad/zu/stockfish SIM_GAMES=8 WEEKLY_OUT=weekly-results pnpm test:weekly
RESULT_SIMULATION=success WEEKLY_OUT=weekly-results node scripts/weekly-report.mjs
```
