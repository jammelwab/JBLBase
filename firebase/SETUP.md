# Einrichtung in der Konsole (Phase 0)

Einmalige Schritte im Firebase- und Google-Cloud-Konto. Reihenfolge
einhalten: zuerst Budget und Kostenbremse, dann alles andere.

`<PROJEKT-ID>` ist die ID des Firebase-Projekts (steht in den
Projekteinstellungen, z. B. `jblbase-1a2b3`).

## 1. Projekt

1. <https://console.firebase.google.com> öffnen, Projekt anlegen oder das
   vorhandene wählen. Google Analytics ist nur für die freiwillige
   Nutzungsstatistik nötig und lässt sich später einschalten (siehe unten).
2. Unten links muss **Blaze** stehen. Sonst: _Upgrade_ und das
   Rechnungskonto wählen.

## 2. Budget mit Pub/Sub-Thema

1. <https://console.cloud.google.com/billing/budgets> öffnen, das
   Rechnungskonto wählen, _Budget erstellen_.
2. **Umfang:** nur das Projekt `<PROJEKT-ID>`.
3. **Betrag:** Festgelegter Betrag, **5 €** pro Monat.
4. **Grenzwerte:** 50 %, 90 %, 100 % der tatsächlichen Kosten.
5. **Benachrichtigungen:** E-Mail an Abrechnungsadministratoren an lassen.
   Häkchen bei _Pub/Sub-Thema mit diesem Budget verbinden_, Projekt
   `<PROJEKT-ID>` wählen, _Thema erstellen_ mit dem Namen
   **`budget-alerts`**.
6. Speichern.

## 3. Cloud Billing API

<https://console.cloud.google.com/apis/library/cloudbilling.googleapis.com?project=jblbase>
→ _Aktivieren_.

## 4. Firestore

1. <https://console.firebase.google.com/project/_/firestore> → _Datenbank
   erstellen_.
2. **Standort: `europe-west3 (Frankfurt)`.** Lässt sich später nicht ändern.
3. _Im Produktionsmodus starten_. Die echten Regeln kommen mit dem Deploy.

## 5. Anmeldung

<https://console.firebase.google.com/project/_/authentication/providers> →
_Jetzt starten_ → **E-Mail/Passwort** aktivieren. Lichess folgt in Phase 2
über eine Cloud Function.

## 6. Web-App-Konfiguration

1. Projekteinstellungen → _Meine Apps_ → Web-App hinzufügen (`</>`), Name
   `JBLBase`, kein Hosting.
2. Den angezeigten `firebaseConfig`-Block (apiKey, authDomain, projectId,
   appId …) in den Chat kopieren. Diese Werte sind öffentlich und kommen
   ins Repository. **Keine Dienstkonto-Schlüssel** in den Chat oder ins
   Repository.

## 7. Deploy und Rechte für die Kostenbremse

Ohne lokale Installation in der Cloud Shell
(<https://shell.cloud.google.com/?project=jblbase&show=terminal>). Dort ist
man bereits angemeldet, `firebase login` ist nicht nötig.

```sh
git clone https://github.com/jammelwab/JBLBase.git && cd JBLBase/firebase
npm --prefix functions install
npx -y firebase-tools@15 deploy --only firestore,functions --project jblbase
```

Fragen zum Aktivieren von APIs mit `y` beantworten, Aufbewahrung der
Container-Images: `1` Tag.

Einmalig danach: Die Function darf die Abrechnung vom Projekt trennen. Die
Rolle „Projekt-Abrechnungsmanager“ gilt nur für dieses Projekt.

```sh
SA=$(gcloud functions describe budgetGuard --region=europe-west3 --format='value(serviceConfig.serviceAccountEmail)')
gcloud projects add-iam-policy-binding jblbase --member="serviceAccount:$SA" --role=roles/billing.projectManager --condition=None
```

## 8. Kostenbremse prüfen (optional)

1. In `firebase/functions/.env` die Zeile `BUDGET_GUARD_DRY_RUN=true`
   eintragen und erneut `npx firebase deploy --only functions`.
2. <https://console.cloud.google.com/cloudpubsub/topic/list> → `budget-alerts`
   → _Nachricht_ → _Nachricht veröffentlichen_ mit
   `{"costAmount": 10, "budgetAmount": 5}`.
3. Im Log der Function (<https://console.cloud.google.com/functions>) muss
   „Budget exceeded, dry run“ stehen.
4. `.env` wieder löschen und erneut deployen, damit die Bremse scharf ist.

## 9. Anmeldung mit Lichess (Phase 2)

Die Function `lichessLogin` prüft das Lichess-Token und stellt ein
Firebase-Anmeldetoken aus. Nach dem Deploy (wie in Schritt 7) einmalig in
der Cloud Shell:

```sh
gcloud services enable iamcredentials.googleapis.com --project jblbase
SA=$(gcloud functions describe lichessLogin --region=europe-west3 --project jblbase --format='value(serviceConfig.serviceAccountEmail)')
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator --project jblbase
```

Die Rolle erlaubt dem Dienstkonto nur, für sich selbst Tokens zu signieren.

Optional: <https://console.firebase.google.com/project/jblbase/authentication/emails>
→ Vorlagensprache auf Deutsch stellen (Mails zum Bestätigen und Zurücksetzen).

## 10. Regeln für die Synchronisierung (Phase 3)

Nach dem Merge die neuen Sicherheitsregeln in der Cloud Shell deployen:

```sh
cd ~/JBLBase && git pull && cd firebase && npx -y firebase-tools@15 deploy --only firestore --project jblbase
```

## Später

- **Admin-Rolle:** sobald das eigene Konto existiert (Phase 2). Schlüssel
  unter Projekteinstellungen → _Dienstkonten_ → _Neuen privaten Schlüssel
  generieren_, außerhalb des Repositorys ablegen, dann
  `npm run set-role -- <email> admin` (siehe README).
- **App Check:** kommt, bevor die App Daten hochlädt (Phase 3).

## Freigabeliste (private Cloud)

Die Cloud lässt nur Konten auf der Freigabeliste und Admins herein. Ohne Liste
kommt niemand außer Admins hinein.

1. Firebase-Konsole → **Firestore Database** → **Sammlung starten**:
   Sammlungs-ID `config`, Dokument-ID `access`.
2. Zwei Felder vom Typ **array** anlegen, alle Einträge **kleingeschrieben**:
   - `emails`: E-Mail-Adressen, z. B. `aaron@example.org`
   - `lichess`: Lichess-Benutzernamen, z. B. `aaron123`
3. Speichern. Die Änderung wirkt sofort, ohne neues Deploy.

E-Mail-Konten zählen erst, wenn die Adresse bestätigt ist. Wer sich mit
Lichess anmeldet und nicht auf der Liste steht, bekommt gar kein Konto. Ein
E-Mail-Konto kann technisch jeder anlegen, es kommt aber an keine Daten.

## Verbrauchsgrenzen pro Konto (#114)

Die App zählt jeden Cloud-Zugriff (Dokumente gelesen und geschrieben) pro
Gerät und Tag und legt die Zahlen am Ende jedes Abgleichs in
`users/{uid}/usage/{JJJJ-MM-TT}` ab, ein Feld pro Gerät. Daraus rechnet sie
den Verbrauch des ganzen Kontos. Die Grenzen sind so hoch, dass normale
Nutzung sie nie erreicht:

| Feld          | Standard | Was passiert darüber                                        |
| ------------- | -------: | ----------------------------------------------------------- |
| `evalReads`   |     4000 | Nur der Positionsspeicher pausiert bis morgen, still.       |
| `evalWrites`  |     1500 | wie oben                                                    |
| `totalReads`  |    20000 | Die ganze Synchronisierung pausiert bis morgen und sagt es. |
| `totalWrites` |     8000 | wie oben                                                    |

Admins haben keine Grenzen. Ändern ohne neue Version: in Firestore das
Dokument `config/limits` anlegen und die gewünschten Felder als **number**
eintragen. Fehlende oder falsche Felder nehmen den Standard. Mitglieder
dürfen das Dokument lesen, aber niemand außer der Konsole darf es ändern.

Die Grenzen schützen das gemeinsame Tageskontingent vor einem Konto oder
einem Fehler (wie #99). Sie ersetzen nicht das Budget aus Schritt 2: die
E-Mails bei 50 % und 90 % warnen früh, die Kostenbremse greift bei 100 %.

## Admin-Übersicht (#116)

Admins (Custom Claim `admin: true`) sehen in der App unter Einstellungen →
Admin, wie viele Konten und Geräte die Cloud in den letzten 7 Tagen genutzt
haben, den Verbrauch pro Tag gegen das kostenlose Tageskontingent
(50 000 Lesungen, 20 000 Schreibvorgänge), welche Konten heute an einer
Grenze sind, die Länge der Freigabeliste und die Größe des
Positionsspeichers. Namen oder E-Mails zeigt sie nicht, nur Zahlen.

Dafür dürfen Admins alle `usage`-Dokumente (als Sammlungsgruppe) und
`config/access` lesen, aber nicht ändern. Die Abfrage braucht einen
Einzelfeld-Index auf `usage.updatedAt` für Sammlungsgruppen; er steht in
`firestore.indexes.json`. Beides kommt mit

```bash
cd firebase && npx -y firebase-tools@15 deploy --only firestore --project jblbase
```

Ohne diesen Deploy zeigt die Übersicht eine Fehlermeldung. Ein Aufruf
kostet etwa so viele Lesungen wie Konten × Tage, plus drei.

## Eigene E-Mails (Bestätigung, Passwort)

Firebase erlaubt keinen eigenen Text für seine Mails. JBLBase verschickt
Bestätigungs- und Passwort-Mails deshalb selbst per SMTP aus einem normalen
Postfach (Standard: GMX). Texte und Gestaltung stehen in
`functions/src/mail.ts` (Deutsch und Englisch, nach App-Sprache).

1. GMX → **E-Mail** → **Einstellungen** → **POP3/IMAP Abruf** →
   „Senden und Empfangen von E-Mails via externem Programm“ aktivieren und
   speichern. Mit Zwei-Faktor-Schutz: unter **Sicherheit** ein
   anwendungsspezifisches Passwort erzeugen und das statt des normalen
   Passworts verwenden.
2. In der Cloud Shell (Adresse und Passwort nur dort eingeben, nie ins
   Repository):
   ```
   cd ~/JBLBase && git pull && cd firebase/functions && npm ci && cd ..
   npx -y firebase-tools@15 functions:secrets:set SMTP_USER --project jblbase
   npx -y firebase-tools@15 functions:secrets:set SMTP_PASSWORD --project jblbase
   npx -y firebase-tools@15 deploy --only functions --project jblbase
   ```

Anderer Anbieter: Umgebungsvariablen `SMTP_HOST` und `SMTP_PORT` setzen
(Standard `mail.gmx.net`, `587`).

Solange die Functions `sendVerificationMail` und `sendPasswordResetMail`
nicht laufen, schickt die App die Standard-Mails von Firebase. Pro Adresse
geht höchstens eine Mail je Art und Minute raus (`mailLimits` in Firestore,
für die App gesperrt).

## Nutzungsstatistik (Google Analytics, freiwillig)

Die App zählt anonym, welche Seiten und Funktionen benutzt werden, aber nur
bei Leuten, die das in der App einschalten. Solange die zwei Werte unten
fehlen, ist die Funktion komplett aus und in der App unsichtbar.

### Einschalten

1. Firebase-Konsole → Zahnrad → **Projekteinstellungen** → **Integrationen**
   → **Google Analytics** → _Aktivieren_. Neues Analytics-Konto anlegen,
   Standort **Deutschland**, den Bedingungen zur Datenverarbeitung zustimmen.
2. Projekteinstellungen → **Allgemein** → _Meine Apps_ → Web-App `JBLBase`:
   Im `firebaseConfig`-Block steht jetzt zusätzlich `measurementId`
   (`G-…`).
3. <https://analytics.google.com> → **Verwaltung** → _Datenstreams_ → den
   Web-Stream öffnen → **Measurement Protocol API-Secrets** → _Erstellen_,
   Name `jblbase-app`. Den angezeigten Wert kopieren.
4. Die Measurement-ID steht in `src/utils/cloud/firebaseConfig.ts` bei
   `analyticsConfig` (`G-5XZ6DKRS4Z`).
5. Das **Secret kommt nicht ins Repository und nicht in den Chat.** Auf
   GitHub: Repository → **Settings** → **Secrets and variables** →
   **Actions** → _New repository secret_, Name **`GA_API_SECRET`**, Wert
   einfügen, speichern. Der Release-Workflow baut es in die App ein; ab dem
   nächsten Release ist die Statistik aktiv. Ohne das Secret bleibt sie aus
   und der Schalter unsichtbar.
6. Nur für eigene lokale Builds (optional): im Projektordner eine Datei
   `.env.local` mit der Zeile `VITE_GA_API_SECRET=<wert>` anlegen. Sie ist
   von Git ausgeschlossen.

Das Secret erlaubt nur das Senden von Ereignissen, nichts zu lesen. Weil es
in der fertigen App steckt, ist es nicht wirklich geheim; schlimmstenfalls
könnte jemand falsche Ereignisse schicken. Dann in Analytics ein neues Secret
erzeugen, das alte löschen und `GA_API_SECRET` ersetzen.

### Datensparsam einstellen (einmalig, in analytics.google.com → Verwaltung)

- **Datenerhebung und -änderung → Datenerhebung:** _Google-Signale_ aus,
  _Detaillierte Standort- und Gerätedaten_ aus.
- **Datenerhebung und -änderung → Datenaufbewahrung:** **2 Monate**.
- **Datenstreams → Web-Stream → Optimierte Analysen:** aus (die App sendet
  ihre Ereignisse selbst).
- **Produktverknüpfungen:** keine Verknüpfung mit Google Ads.

### Eigene Dimensionen anlegen

Damit die Zusatzangaben in den Berichten auswählbar sind: Verwaltung →
**Benutzerdefinierte Definitionen** → _Benutzerdefinierte Dimension
erstellen_. Der Name ist frei, der Parameter muss genau stimmen.

| Parameter      | Umfang   | Bedeutung                                                                             |
| -------------- | -------- | ------------------------------------------------------------------------------------- |
| `app_version`  | Nutzer   | App-Version, z. B. `1.0.18`                                                           |
| `os`           | Nutzer   | `windows`, `macos`, `linux`                                                           |
| `app_language` | Nutzer   | Sprache der App, z. B. `de`                                                           |
| `tab_type`     | Ereignis | Art eines neuen Tabs                                                                  |
| `source`       | Ereignis | `lichess` oder `chesscom` beim Download                                               |
| `method`       | Ereignis | `email` oder `lichess` bei der Anmeldung                                              |
| `mode`         | Ereignis | Training: `due` oder `all`                                                            |
| `depth`        | Ereignis | Suchtiefe bei Insight und Taktiksuche                                                 |
| `games`        | Ereignis | Größenordnung der analysierten Partien                                                |
| `lines`        | Ereignis | Größenordnung der Linien                                                              |
| `account`      | Nutzer   | `none`, `user` oder `admin` (ab 1.1.10)                                               |
| `area`         | Ereignis | Teil des Abgleichs (`repertoires`, `training`, `evals`, `meta`)                       |
| `kind`         | Ereignis | Art eines Fehlers (`network`, `permission`, `quota`, `other`, `early_exit`, `no_uci`) |
| `changes`      | Ereignis | Größenordnung der übertragenen Einträge                                               |
| `limit`        | Ereignis | erreichte Verbrauchsgrenze (`evals`, `total`)                                         |
| `engine`       | Ereignis | `stockfish`, `patricia` oder `other`                                                  |
| `use`          | Ereignis | wofür die Engine läuft (`live`)                                                       |
| `hit_rate`     | Ereignis | Trefferquote des Positionsspeichers in Vierteln                                       |
| `positions`    | Ereignis | Größenordnung des Positionsspeichers                                                  |
| `found`        | Ereignis | Größenordnung der gefundenen Lücken                                                   |
| `os_version`   | Nutzer   | System mit Hauptversion, z. B. `windows 11` (ab 1.2.54)                               |
| `error_name`   | Ereignis | Art eines App-Fehlers, z. B. `TypeError` (ab 1.2.54)                                  |
| `page`         | Ereignis | Seite, auf der ein App-Fehler auftrat (ab 1.2.54)                                     |
| `result`       | Ereignis | Coach-Partie: `win`, `draw` oder `loss` (ab 1.2.54)                                   |
| `strength`     | Ereignis | Stärkestufe der Coach-Partie (ab 1.2.54)                                              |

### Was gezählt wird

| Ereignis           | Wann                                                                       | Angaben                 |
| ------------------ | -------------------------------------------------------------------------- | ----------------------- |
| `app_open`         | App-Start (oder Einschalten)                                               |                         |
| `page_view`        | Wechsel der Seite in der Seitenleiste                                      | `page_title`            |
| `tab_open`         | neuer Tab                                                                  | `tab_type`              |
| `games_download`   | Partien eines Kontos geladen                                               | `source`                |
| `database_import`  | PGN als Datenbank importiert                                               | `files`                 |
| `insight_run`      | Insight-Analyse fertig                                                     | `depth`, `games`        |
| `tactic_search`    | Taktiksuche im Repertoire fertig                                           | `depth`, `lines`        |
| `training_start`   | Training gestartet                                                         | `mode`, `lines`         |
| `login`            | Anmeldung am JBLBase-Konto                                                 | `method`                |
| `sign_up`          | Registrierung                                                              | `method`                |
| `sync_run`         | Abgleich eines Bereichs fertig, höchstens 1× pro Stunde und Bereich        | `area`, `changes`       |
| `sync_error`       | Abgleich fehlgeschlagen, höchstens 1× pro Stunde je Art                    | `area`, `kind`          |
| `sync_paused`      | Verbrauchsgrenze erreicht, höchstens 1× pro Tag                            | `limit`                 |
| `eval_cloud`       | Bewertungen hoch- oder heruntergeladen, höchstens 1× pro Stunde            | `up`, `down`, `source`  |
| `eval_cache_day`   | 1× pro Tag: Trefferquote und Größe des Positionsspeichers (ab 20 Abfragen) | `hit_rate`, `positions` |
| `engine_start`     | Engine analysiert, höchstens 1× pro Stunde und Engine                      | `engine`, `use`         |
| `engine_error`     | Engine beendet sich selbst oder ist keine UCI-Engine                       | `engine`, `kind`        |
| `report_run`       | Partiebericht fertig                                                       | `engine`, `depth`       |
| `gaps_search`      | „Lücken finden“ fertig oder abgebrochen                                    | `found`, `stopped`      |
| `repertoire_share` | Repertoire mit einem Konto geteilt                                         |                         |
| `course_import`    | Kurs ins Repertoire importiert                                             | `chapters`              |
| `download_error`   | Laden der Partien eines Kontos fehlgeschlagen                              | `source`, `kind`        |
| `app_crash`        | eine Seite der App ist abgestürzt (Fehlerseite erscheint)                  | `error_name`, `page`    |
| `app_error`        | unbehandelter Fehler, höchstens 1× pro Stunde je Art                       | `error_name`, `page`    |
| `coach_game`       | Coach-Partie zu Ende                                                       | `result`, `strength`    |
| `coach_lesson`     | Coach-Lektion abgeschlossen                                                |                         |
| `coach_ai`         | KI-Antwort im Coach, höchstens 1× pro Stunde je Ausgang                    | `ok`                    |

Die Ereignisse ab `sync_run` kamen mit 1.1.10 (#115). Neue Dimensionen
füllen sich erst ab dem Anlegen, deshalb vor dem Update anlegen.

Nie gesendet werden Partien, Stellungen, Namen von Dateien, Datenbanken oder
Personen, Benutzernamen, E-Mail-Adresse und Konto-ID. Neue Ereignisse gehören
auch in Abschnitt 6 der Datenschutzerklärung (`src/legal/DATENSCHUTZ.md`).

### Wo man es ansieht

Firebase-Konsole → **Analytics**:

- **Dashboard:** aktive Nutzer pro Tag, Woche, Monat.
- **Events:** wie oft welche Funktion benutzt wird. Das ist die wichtigste
  Ansicht: Was kaum gezählt wird, braucht niemand oder findet niemand.
- **Realtime:** zum Testen. Schalter in der App an, ein paar Seiten öffnen,
  nach wenigen Sekunden erscheinen `app_open` und `page_view`.
- In analytics.google.com unter **Berichte → Engagement → Seiten und
  Bildschirme** stehen die Seiten der App nach `page_title`, und unter
  **Explorative Datenanalyse** lassen sich Ereignisse nach `app_version`
  aufteilen (wer hat schon aktualisiert?).

Bei wenigen Nutzern blendet Analytics manche Zahlen aus (Schwellenwerte).
Die Ereigniszahlen stimmen trotzdem.

Seit 1.2.54 schickt die App außerdem das **Land** (Ländercode aus der
Zeitzone des Geräts, als `user_location`, nie aus der IP-Adresse) und das
**System** als Gerätedaten mit. Dadurch füllen sich die Standardberichte
„Land“ und „Betriebssystem“, die vorher „(not set)“ zeigten.

### Im Admin-Fenster ansehen (ab 1.2.54)

Die App zeigt die Statistik unter **Einstellungen → Admin →
Nutzungsstatistik**: aktive Nutzer (Tag, 7 und 28 Tage), neue und
wiederkehrende Installationen, Stabilität (Anteil ohne Absturz, Fehler je
Version), Länder, Versionen, Systeme, Sprachen, Funktionen und Seiten. Die
Function `adminAnalytics` liest dafür die Google Analytics Data API. Einmalig:

1. <https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com?project=jblbase>
   → **Google Analytics Data API** → _Aktivieren_.
2. Functions deployen: `firebase deploy --only functions`.
3. Dienstkonto der Functions herausfinden: Google Cloud Console → **Cloud
   Run** → Dienst `adminanalytics` → _Sicherheit_ → Dienstkonto (meist
   `1007986885209-compute@developer.gserviceaccount.com`).
4. analytics.google.com → **Verwaltung** → _Property-Zugriffsverwaltung_ →
   **+** → _Nutzer hinzufügen_ → diese Adresse, Rolle **Betrachter**,
   ohne Benachrichtigung.
5. analytics.google.com → **Verwaltung** → _Property-Details_ → die
   **Property-ID** (eine reine Zahl) kopieren und in der App unter
   Einstellungen → Admin → Nutzungsstatistik eintragen. Sie landet in
   `config/analytics`.
6. Fehlen eigene Dimensionen (siehe Tabelle oben), nennt das Admin-Fenster
   sie. Ohne sie fehlen nur Versionen, Sprachen, Kontoarten und Fehlerarten.

Die Function hält das Ergebnis 10 Minuten vor; „Neu laden“ holt frische
Zahlen. Eine Abfrage kostet wenige der 200.000 täglichen Abfragepunkte.

## JBL Coach: Sync und Coach-Profile (1.2.4)

Nach dem Merge die Regeln deployen (wie in Schritt 10). Danach gleicht die App
den Coach-Stand (XP, Trophäen, Serie, Outfit) über `users/{uid}/coach/state`
zwischen den Rechnern ab.

Geburtstage und persönliche Easter Eggs trägst nur du ein:

1. Firebase-Konsole → **Authentication** → Nutzer suchen → **Nutzer-UID** kopieren.
2. **Firestore Database** → Sammlung `coachProfiles` (beim ersten Mal **Sammlung starten**),
   Dokument-ID = die UID.
3. Felder:
   - `birthday` (String, `MM-TT`, ohne Jahr), z. B. `11-21`
   - `eggs` (Array von Strings), z. B. `aaron` oder `ben`
   - `name` (String), wie JBL den Spieler anspricht, z. B. `Aaron`
   - `rival` (String, optional), die UID des Rivalen im Duell

Der Spieler kann sein Profil lesen, aber weder sehen noch ändern, was darin
steht; die App zeigt es nirgends an.

## JBL Coach: Boss-Challenge und Duell (1.2.7)

Nach dem Merge die Regeln deployen:

```
npx -y firebase-tools@15 deploy --only firestore --project jblbase
```

**Boss-Buch:** In der App unter Einstellungen → Admin-Übersicht → **Boss-Buch → Aktualisieren**.
Die App baut es aus deinen eigenen Repertoires und den geladenen Chess.com-Partien
dieses Rechners (nur Stellungen mit deinen Zügen und wie oft du sie gespielt hast)
und schreibt es nach `bossBook/main`. Alle Mitglieder dürfen es lesen, nur Admins
schreiben. Ohne Boss-Buch spielt der Boss nur mit Stockfish (ca. 1800).

**Duell:** Für Aaron und Ben in beiden Coach-Profilen das Feld `rival` setzen,
jeweils mit der UID des anderen. Dann zeigt die Coach-Karte den zweiten Balken,
und auf der Coach-Seite erscheint die Duell-Karte. Das Level liegt in
`coachRivals/{uid}` (lesen darf nur der eingetragene Rivale), die Partien in
`duels/{id}` (nur die beiden Spieler).

## JBL Coach: „Warum?“ mit Claude (1.2.9)

Neben jedem Zeichen in der Partie gegen JBL steht ein kleiner Knopf
„Warum?“. Erst ein Klick fragt die Cloud Function `coachExplain`, die Claude
Haiku 5.5 die Fakten aus Stockfish (Stellung, Zug, bester Zug, Folgevariante,
Bewertung vorher und nachher, erkannte Motive, Lernstufe) in 2 bis 4 Sätzen
formulieren lässt. Die KI bewertet nichts selbst.

1. In der [Claude Console](https://platform.claude.com/) einen API-Schlüssel
   anlegen und unter **Limits** ein Monatsbudget setzen (z. B. 5 $).
2. In der Cloud Shell (den Schlüssel nur dort eingeben, nie ins Repository):
   ```
   cd ~/JBLBase && git pull && cd firebase/functions && npm ci && cd ..
   npx -y firebase-tools@15 functions:secrets:set ANTHROPIC_API_KEY --project jblbase
   npx -y firebase-tools@15 deploy --only functions:coachExplain --project jblbase
   ```

Kosten: eine Erklärung braucht rund 800 Tokens Eingabe und 150 Ausgabe.
Jede Antwort wird in `coachExplanations/{key}` gemerkt (Stellung, Zug,
Lernstufe, Sprache); fragt jemand dasselbe noch einmal, kommt sie ohne KI.
Pro Spieler gibt es höchstens 20 neue Erklärungen am Tag
(`coachExplainUsage/{uid}`). Beide Sammlungen sind für die App gesperrt.
Ohne Schlüssel oder ohne die Function zeigt der Knopf nur „Gerade kann ich
das nicht erklären“.
