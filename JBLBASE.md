# JBLBase: Anleitung

Eigenes Schachprogramm, aufgebaut auf
[En Croissant](https://github.com/franciscoBSalgueiro/en-croissant) (GPL-3.0).
Dieses Projekt steht deshalb ebenfalls unter GPL-3.0.

## Positionsspeicher

Jede Stellung, die eine lokale Engine bewertet, landet in
`eval_cache.sqlite3` im App-Datenordner:

- Windows: `%APPDATA%\de.jammelwab.jblbase\eval_cache.sqlite3`
- macOS: `~/Library/Application Support/de.jammelwab.jblbase/eval_cache.sqlite3`

Gespeichert werden je Stellung, Engine und Linienanzahl (MultiPV): Tiefe,
Knoten, Bewertung (Centipawn, Matt, WDL) und die kompletten Hauptvarianten.

So wird der Speicher genutzt:

1. **Schlüssel ist die Stellung, nicht der Zugweg.** Ein 128-Bit-Fingerabdruck
   (Zobrist) aus Figurenstellung, Zugrecht, Rochaderechten und En-passant-Feld
   (nur wenn der Schlag wirklich möglich ist), ohne Zugzähler.
   `1.Sf3 d5 2.d4` und `1.d4 d5 2.Sf3` teilen sich also einen Eintrag.
2. **Getrennt pro Engine und Einstellung.** Stockfish und Patricia haben eigene
   Einträge (erkannt am `id name` der Engine). Optionen, die das Spiel der
   Engine ändern (z. B. `Skill Level`, `UCI_LimitStrength`/`UCI_Elo`, ein
   anderes Netz), kommen mit in den Namen, etwa
   `Stockfish 17.1 [Skill Level=5]`. Threads, Hash, MultiPV, WDL-Anzeige,
   Syzygy-Pfad und Ähnliches zählen nicht.
3. **Getrennt pro Linienanzahl.** Eine Suche mit 3 Linien kann eine Anfrage mit
   1, 2 oder 3 Linien bedienen, aber nicht eine mit 5. Ein Eintrag, den ein
   anderer mit mehr Linien und mindestens gleicher Tiefe ersetzt, wird gelöscht.
4. **Nur tiefer überschreibt.** Ein flacheres Ergebnis ersetzt nie ein tieferes.
5. **Kein Ballast.** Ergebnisse unter Tiefe 10 werden nicht gespeichert (die
   rechnet die Engine in Sekundenbruchteilen neu), Matts immer.
6. **Nur, was für jede Zugfolge gilt.** Kam die Stellung im Partieverlauf seit
   dem letzten Bauernzug oder Schlag schon einmal vor, sieht die Engine ein
   Remis durch Wiederholung, das es auf anderem Weg nicht gibt. Ab einem
   50-Züge-Zähler über 30 Halbzügen ziehen Engines die Bewertung Richtung
   Remis. Solche Stellungen werden weder aus dem Speicher gelesen noch
   gespeichert.
7. **Matts zählen extra.** Hat eine Engine ein Matt sicher, meldet sie eine
   künstliche Höchsttiefe (Stockfish 245). Solche Einträge bleiben immer
   erhalten, zählen in der Statistik aber nicht als „maximale Tiefe“.
8. **Speichergrenze für Nutzerkonten.** Bist du mit einem normalen Konto
   angemeldet, rechnet die Engine so tief wie immer, dauerhaft gespeichert wird
   aber höchstens Tiefe 28. Das tiefere Ergebnis bleibt bis zum Schließen der
   App im Arbeitsspeicher und wird in dieser Sitzung weiter genutzt. Matts
   werden nie begrenzt. Admins und die App ohne Konto speichern ohne Grenze;
   meldet sich ein Admin an, werden die nur im Arbeitsspeicher gehaltenen
   Ergebnisse vollständig gespeichert.

Beim Analysieren:

- **Live-Analyse:** Gibt es einen Eintrag, wird er sofort angezeigt. Ist bei
  „Tiefe N“ der Eintrag schon mindestens N tief, startet die Engine gar nicht.
  Sonst rechnet die Engine weiter, und ihre Ausgabe ersetzt die gespeicherte
  Anzeige erst, wenn sie mindestens genauso tief ist.
- **Bericht (Partieanalyse):** Bei „Tiefe N“ werden Stellungen übersprungen,
  die schon mindestens N tief gespeichert sind. Bei Zeit- oder Knotenlimit
  merkt sich der Bericht, wie tief die Engine in diesem Lauf im Schnitt kommt,
  und überspringt Stellungen, die schon mindestens so tief gespeichert sind;
  beim Knotenlimit reicht auch ein Eintrag mit genug Knoten. Sonst wird das
  tiefere von Speicher und neuer Rechnung genommen.
- **Taktiksuche und Insight:** Jede Stellung wird zuerst im Speicher gesucht;
  ist sie tief genug, rechnet die Engine nicht. Neue Ergebnisse werden mit
  Knoten und WDL gespeichert.

Eine Grenze: Die Engine selbst fängt intern bei einer neuen Suche von vorne an
(ihr Hash lebt nur im Arbeitsspeicher). Der Gewinn ist, dass du gespeicherte
Ergebnisse sofort siehst und tief genug bewertete Stellungen gar nicht mehr
gerechnet werden müssen.

Unter **Einstellungen → Positionsspeicher** siehst du Anzahl Stellungen,
Dateigröße und maximale Tiefe pro Engine, wie oft der Speicher seit dem Start
eine Rechnung erspart hat, und kannst den Speicher leeren.

**Format:** Die Züge der Hauptvarianten werden binär gespeichert (2 Byte pro
Zug), die Engine als Nummer, die Stellung als 16-Byte-Fingerabdruck. Das ist
etwa ein Drittel der früheren Größe. Ein Speicher aus älteren Versionen wird
beim ersten Start einmalig umgestellt (dabei fallen überholte und zu flache
Einträge weg); bei großen Dateien kann das einige Sekunden dauern, die Analyse
läuft währenddessen ohne Speicher.

Das Schreibprotokoll (`eval_cache.sqlite3-wal`) wird beim Start in die
Hauptdatei übernommen und danach auf höchstens 1 MB begrenzt.

### Über die Cloud teilen (ab 1.1.0)

Bist du angemeldet, gleicht die App den Positionsspeicher mit der Cloud ab.
Eine Stellung, die dein PC schon gerechnet hat, steht dann auch auf dem Mac
sofort im Speicher, und die Engine startet dort gar nicht erst.

- **Normales Konto:** Deine Bewertungen gehen in deinen eigenen Cloud-Bereich,
  bis Tiefe 28 (Matts immer). Deine anderen Geräte holen sie beim nächsten
  Abgleich.
- **Admin:** Deine Bewertungen gehen ohne Tiefengrenze in den **gemeinsamen
  Speicher**, den alle Konten lesen, z. B. Aaron.
- **Tiefer gewinnt:** Vor dem Hochladen holt die App, was in der Cloud neu
  ist, und übernimmt nur Einträge, die tiefer sind als ihre eigenen. Hoch geht
  nur, was die Cloud noch nicht genauso tief hat.
- **Hochladen ab Tiefe 20** (einstellbar). Flachere Ergebnisse rechnet die
  Engine schneller neu, als der Abgleich dauert.
- **Kosten:** Pro Tag lädt ein Gerät höchstens 15.000 Bewertungen hoch und
  40.000 herunter, das liegt im kostenlosen Kontingent von Firestore. Ein
  großer vorhandener Speicher geht also über mehrere Tage hoch; die
  Einstellungsseite zeigt, wie viele noch warten.
- Der Abgleich läuft mit dem übrigen Cloud-Sync (beim Start, alle 5 Minuten
  und auf Knopfdruck) und lässt sich unter **Einstellungen →
  Positionsspeicher → Über die Cloud teilen** ausschalten, ebenso das Laden
  des gemeinsamen Speichers.

Für spätere Phasen (Repertoire, Vergleich der Eröffnungsbäume) gibt es schon
den Befehl `getCachedEvals(fen)`, der alle gespeicherten Bewertungen einer
Stellung liefert.

## Repertoires

In der Seitenleiste gibt es **Repertoires** (Bücher-Symbol). Dort legst du mit
einem Klick deine zwei Standard-Repertoires für Weiß und Schwarz an. Sie
stehen unter dem Namen, den du in den Einstellungen unter **Repertoire → Dein
Name** einträgst (nur lokal gespeichert, ohne Eintrag „Ich“). Weitere
Repertoires, etwa für einen Freund, gehen über **Neues Repertoire** (Name, für
wen, Farbe). Ein Repertoire ist eine normale
PGN-Datei im Dokumente-Ordner, die Varianten bilden den Baum, ohne
Tiefenlimit.

**Ordner:** Die Seite ist nach Spieler → Weiß/Schwarz → Ordner aufgebaut. Für
verschiedene Eröffnungen legst du mehrere Repertoires an und sortierst sie in
Ordner, z. B. Weiß → `1.d4` → `Londoner System`. Den Ordner gibst du beim
Anlegen an oder später mit dem Ordner-Symbol oben rechts auf der Karte
(**In Ordner verschieben**); Unterordner trennst du mit `/`
(`1.d4/Londoner System`). Ein Ordner gibt es, solange ein Repertoire darin
liegt. Das **+** an einem Ordner legt ein neues Repertoire direkt dort an.
Liegen mehrere Repertoires in einem Ordner (oder unter Weiß/Schwarz), zeigen
**Baum von allem** und **Mit meinen Partien vergleichen** sie zusammen als ein
Baum. Der Vergleich über die Spielerkarte nimmt ebenfalls alle Repertoires
dieser Farbe zusammen.

**Eine Stellung ins Repertoire aufnehmen:**

1. In irgendeiner Partie oder Analyse zur gewünschten Stellung gehen.
2. In der Leiste links neben dem Brett, direkt unter „Brett drehen“:
   - **Zu Repertoire hinzufügen** (Lesezeichen): nimmt die Linie vom Start
     bis zum aktuellen Zug auf.
   - **Zu Repertoire mit Nebenvarianten hinzufügen** (Baum-Symbol): nimmt
     zusätzlich alle Varianten mit, die von dieser Linie abzweigen oder ihr
     folgen, z. B. eine ganze vorbereitete Analyse.
3. Repertoire auswählen und **Aufnehmen**. Züge, die schon drin sind, werden
   wiederverwendet, eine neue Linie zweigt dort ab, wo sie abweicht.

Der Tab **Repertoire** neben dem Brett zeigt für jede Stellung, ob sie in
deinen Repertoires steht und was du dort spielst bzw. gegen welche Züge du
vorbereitet bist. Zugumstellungen werden erkannt. Ein Klick auf einen Zug
spielt ihn auf dem Brett.

### Lücken finden (Hilfe beim Aufbau)

**Lücken finden** auf der Repertoire-Karte sagt dir Schritt für Schritt, was deinem
Repertoire als Nächstes fehlt, das Wichtigste zuerst:

- **Gegnerzug offen:** Ein Zug, den der Gegner auf Lichess oft spielt (ab 5 %, oben
  einstellbar), hat noch keine Linie.
- **Dein Zug fehlt:** Eine Linie endet nach einem Gegnerzug, du hast dort keinen Zug.
- **Weiterführen:** Eine Linie endet nach deinem Zug; gezeigt wird, was der Gegner dort
  oft spielt. Das ist keine Lücke, nur ein Hinweis, und zählt halb so viel.

Sortiert wird danach, in wie vielen Partien eine Lücke vorkommt: die Lichess-Anteile der
Gegnerzüge auf dem Weg dorthin, multipliziert (deine eigenen Züge zählen voll). Oben steht
der **nächste Schritt** mit **Auf dem Brett öffnen** (öffnet das Repertoire genau an der
Stelle, was du dort ziehst, landet direkt darin) und **Vorschlag übernehmen** (nimmt den
Gegnerzug und die auf Lichess meistgespielte Antwort auf, mit Eintrag in der
Import-Historie). Häufig ist nicht immer am besten, prüfe Vorschläge mit der Engine. Die
**geschätzte Abdeckung** ist der Anteil der Partien, die bis zum eingestellten Zug bzw. bis
zum Ende deiner Linien im Repertoire bleiben. Für die Lichess-Zahlen musst du unter
**Benutzer** bei Lichess angemeldet sein; ohne Anmeldung findet die Suche nur Linien, die
nach einem Gegnerzug enden. Geprüft werden bis zu 150 Stellungen, die häufigsten zuerst.

Auch auf dem Brett hilft die App beim Aufbau: Im Tab **Repertoire** stehen in jeder
Stellung deines Repertoires die häufigen Gegnerzüge ohne Antwort (ab 5 %) und, wo dir ein
Zug fehlt, die drei meistgespielten Züge, jeweils mit Anteil. Ein Klick spielt den Zug. Ist
gerade ein Repertoire geöffnet, zählen seine Züge so, wie sie auf dem Brett stehen.

### Ordner anlegen und Ordner importieren

Ordner legst du mit dem Ordner-Plus-Symbol an, unter Weiß/Schwarz oder in einem
anderen Ordner; sie bleiben auch leer erhalten (gespeichert in
`repertoire-folders.json` im Dokumente-Ordner). Mit dem Stift benennst du einen Ordner
um, alles darin wandert mit; leere Ordner löschst du mit dem Papierkorb. Repertoires
behalten dabei ihre ID, der Trainingsfortschritt bleibt also erhalten.

**Ordner importieren** nimmt einen Ordner mit PGN-Dateien von der Festplatte: Jede
PGN wird ein Repertoire mit dem Dateinamen als Namen (ihre Partien wie ein Kurs
importiert, mit Eintrag in der Import-Historie), Unterordner werden zu Ordnern. Du
wählst Spieler, Farbe, einen Zielordner und ob der Name des gewählten Ordners als
oberste Ebene übernommen wird. Gibt es einen Namen schon, bekommt das neue
Repertoire „(2)“ angehängt.

### Haupt-Repertoire

„Ich Weiß“ und „Ich Schwarz“ (allgemein: „Spieler Farbe“ auf oberster Ebene) sind die
**Haupt-Repertoires**, erkennbar am grünen Abzeichen. Sie enthalten alle Linien der
anderen Repertoires derselben Farbe: Was du als Kurs, als Ordner oder als einzelne
Linie in ein anderes Repertoire importierst, kommt automatisch auch ins
Haupt-Repertoire, mit eigenem Eintrag in dessen Import-Historie. Fehlen ihm Züge, etwa
aus Importen von vor dieser Version, zeigt die Karte „N fehlende Züge übernehmen“.
Züge, die das Haupt-Repertoire schon hat, bleiben unverändert; was du nur aus einem
Unter-Repertoire löschst, bleibt im Haupt-Repertoire stehen. Beim ersten Abgleich wird
es in der `.info` als Haupt-Repertoire markiert (`main`), damit es das auch nach dem
Umbenennen bleibt.

### Repertoire mit einem anderen Konto teilen

Ein einzelnes Repertoire lässt sich mit einem anderen JBLBase-Konto teilen, zum Beispiel
mit einem Schüler. Auf der Karte des Repertoires öffnet das Teilen-Symbol den Dialog:
E-Mail-Adresse oder Lichess-Name des anderen Kontos eintragen, „Teilen“. Dafür musst du
in der Cloud angemeldet sein und das Repertoire muss einmal abgeglichen sein.

- **Nur ausdrücklich:** Geteilt wird nur dieses eine Repertoire (Name, Farbe, Züge),
  sonst nichts: keine anderen Repertoires, Partien, Trainingsdaten oder Konto-Daten.
  Lesen können es nur du und das eingetragene Konto (Firestore-Regeln, `shares/{id}`).
- **Annehmen:** Beim anderen Konto erscheint oben auf der Repertoire-Seite „Mit dir
  geteilt“. Erst nach „Annehmen“ wird das Repertoire auf das Gerät geladen, und zwar in den
  Ordner „Geteilt von …“. „Ablehnen“ löscht die Einladung.
- **Immer aktuell:** Jede Änderung am Repertoire geht beim nächsten Abgleich an alle, mit
  denen es geteilt ist. Eigene Änderungen des Empfängers am geteilten Repertoire werden
  dabei überschrieben; dafür gibt es „Eigene Kopie anlegen“.
- **Zurücknehmen:** Im Teilen-Dialog beendet „Zurücknehmen“ die Freigabe. Der Empfänger
  behält den zuletzt erhaltenen Stand, markiert mit „Freigabe beendet“, und bekommt
  keine Updates mehr. Löscht der Empfänger das Repertoire, endet die Freigabe ebenfalls.
- Geteilte Repertoires zählen nicht zum eigenen Repertoire-Baum des Spielers und werden
  nicht in die eigenen Cloud-Repertoires übernommen. Beim Löschen des Kontos werden alle
  Freigaben in beide Richtungen gelöscht.
- Beide Konten müssen auf der Zugangsliste `config/access` stehen. Nach dem Update
  müssen die Firestore-Regeln neu veröffentlicht werden (`firebase deploy --only
  firestore:rules`), sonst schlägt das Teilen mit „Missing or insufficient permissions“
  fehl.

### Repertoire im Datenbank-Bereich des Analysebretts

Im Datenbank-Bereich des Analysebretts gibt es neben Lokal, Lichess Alle und Lichess
Meister die Quelle **Repertoire**. Sie sieht aus wie die anderen Datenbanken: die Züge deines
Repertoires in der aktuellen Stellung mit Anteil und Anzahl der Varianten dahinter,
jede Variante einmal gezählt, auch wenn sie in mehreren Repertoires steht (etwa im
Haupt-Repertoire und im Unter-Repertoire). Fährst du über den Balken, siehst du, in
welchen Repertoires der Zug vorkommt. Ein Klick auf eine Zeile spielt den Zug. Oben wählst du
„Alle meine Repertoires“ oder ein bestimmtes Repertoire (auch das eines anderen
Spielers).

### Lichess Spieler im Datenbank-Bereich (ab 1.2.59)

Die Quelle **Lichess Spieler** zeigt nur die Partien eines Lichess-Kontos in der aktuellen
Stellung (Lichess-Spieler-Explorer). Unter der Auswahl gibst du den Namen ein (Vorschläge:
deine eigenen Lichess-Konten und zuletzt gesuchte Spieler) und wählst **Als Weiß** oder
**Als Schwarz**. Der Name wird erst auf Lichess geprüft, dann zeigt die Zeile Titel und
Partienzahl. Beim ersten Aufruf liest Lichess die Partien des Spielers ein; die Zahlen
wachsen dabei sichtbar mit. Unter **Optionen**: Bedenkzeiten, gewertet/ungewertet und
Zeitraum. **Spiele** zeigt bis zu 8 aktuelle Partien des Spielers aus der Stellung. Wie
die anderen Lichess-Quellen braucht sie ein verbundenes Lichess-Konto. Die frühere,
versteckte Spieler-Eingabe in den Optionen von Lichess Alle ist entfallen.

### Import-Historie

Vor jedem Import in ein Repertoire (Kurs importieren oder Zeile aus einer Partie
hinzufügen) wird der Stand davor gespeichert. Über das Uhr-Symbol auf der
Repertoire-Karte öffnest du die **Import-Historie**: jeder Import mit Datum, Quelle
und Anzahl der neuen Züge. **Rückgängig** setzt das Repertoire auf den Stand vor
diesem Import zurück. Spätere Importe und Änderungen von Hand seit diesem Import
gehen dabei ebenfalls verloren, darauf weist ein Hinweis vorher hin. Die letzten 30
Importe werden aufbewahrt, in der Datei `Name.history.json` neben dem Repertoire.

### Baumdiagramm

Auf der Repertoire-Seite öffnet **Baum** das Repertoire als gezeichnetes
Baumdiagramm, das sich von links („Start“) nach rechts verzweigt. Weiße Züge
sind helle Kästchen, schwarze Züge dunkle, deine eigenen Züge haben einen
blauen Rahmen. Ein Klick auf einen Zug zeigt die Stellung unten rechts auf
einem kleinen Brett, darunter die Zugfolge (weiße Züge hell, schwarze dunkel)
und den Knopf **Auf dem Brett öffnen**. Auf dem kleinen Brett zeigen grüne
Pfeile die Züge deines Repertoires aus dieser Stellung und ein blauer Pfeil
den meistgespielten Lichess-Zug (mit Anteil darunter). Der Zug, hinter dem die meisten
Varianten deines Repertoires stehen, hat den kräftigsten grünen Pfeil, die anderen sind
dünner. Die Größe des kleinen Bretts ziehst du an der Ecke oben links (Doppelklick setzt
sie zurück), sie wird gemerkt.

Auf dem kleinen Brett kannst du auch selbst ziehen, der Baum folgt dann deinem
Repertoire: Steht der Zug im Repertoire, springt der Baum dorthin (klappt auf und
markiert ihn), und die Pfeile zeigen die nächsten Züge. Erreichst du eine Stellung über
eine andere Zugfolge, zeigt der Baum sie dort. Verlässt du das Repertoire, steht
„Nicht in deinem Repertoire“ unter dem Brett, die Züge außerhalb sind orange
umrandet, und **Zeile hinzufügen** nimmt die Zeile ins Repertoire auf (landet auch in
der Import-Historie). Der Pfeil oben nimmt den letzten Zug zurück.

Unter jedem Zug zeigt eine blaue Leiste den Anteil auf Lichess und eine grüne den Anteil
deiner Varianten, die hinter diesem Zug stehen. Deine eigenen Züge sind nach Repertoire
sortiert (oben der mit den meisten Varianten), die Züge des Gegners nach Lichess (oben
der meistgespielte). Mit gedrückter Maus verschiebst du
den Baum, das Mausrad zoomt, die Knöpfe oben rechts zoomen oder zeigen alles.
Der Kreis mit + oder − rechts an einem Zug klappt die Folgezüge auf und zu
(die Zahl daneben sagt, wie viele Züge darunter liegen). Ein Klick auf einen
Mit der Maus über einem Zug siehst du die Prozente. Jeder Zug hat zwei kleine Leisten:

- **Blau, Lichess-Datenbank:** wie oft der Zug aus dieser Stellung auf
  Lichess gespielt wird (mit den Filtern aus Datenbank → Lichess). Dafür
  musst du unter **Benutzer** bei Lichess angemeldet sein.
- **Grün, deine Partien:** wie oft der Zug in deinen eigenen Partien vorkam,
  in denen du die Farbe des Repertoires hattest. Grundlage sind die unter
  **Benutzer** heruntergeladenen Chess.com- und Lichess-Partien. Unter einem
  Gegnerzug ergeben deine Varianten plus „sonstige Züge“ zusammen 100 %. Bei
  Repertoires für andere Personen fehlt diese Leiste, weil es nicht deren Partien sind.

Ist der meistgespielte Lichess-Zug (nur Platz 1) eines Gegners nicht in
deinem Repertoire, steht er gestrichelt und abgeblasst unter deinen Varianten. Das heißt
nicht, dass er gut oder schlecht ist, nur dass er oft kommt.

**Zugumstellungen:** Entsteht dieselbe Stellung über verschiedene
Zugfolgen, zeigt ein gestrichelter violetter Pfeil von der einen Zugfolge zur
anderen, und der Zug trägt oben rechts ein violettes ⇄. Ein Klick auf ⇄
klappt den Baum bei der anderen Zugfolge auf und springt hin, ein weiterer
Klick geht zur nächsten.

### Deine bisher gespielten Eröffnungen

- **Als Statistik:** Benutzer → deine Spielerkarte → Tab **Eröffnungen** →
  „Als Weiß“ oder „Als Schwarz“ → **In der Analyse öffnen**. Rechts im Tab
  **Datenbank** siehst du für jede Stellung, welche Züge du wie oft gespielt
  hast und wie sie ausgingen.
- **Mit dem Repertoire vergleichen:** im selben Tab **Mit meinem
  Eröffnungsbuch vergleichen**, oder auf der Repertoire-Seite bei deinen
  Repertoires **Mit meinen Partien vergleichen**. Oben rechts wählst du unter
  **Partien von** den Spieler, etwa „Jannick Schwab“: gezählt werden alle
  seine Konten und zugeordneten Datenbanken zusammen (siehe **Meine Spieler**
  unten). Die Auswahl merkt sich die App pro Repertoire-Besitzer. Es zählen nur Züge, die du
  mindestens 2-mal gespielt hast (oben einstellbar). Oben stehen drei Listen:
  wo du überrascht wirst (Gegnerzug ohne Antwort im Repertoire), wo du
  abweichst (du spielst nicht deinen vorbereiteten Zug) und wo dein
  Repertoire endet, obwohl deine Partien weitergehen. Darunter liegen deine
  Partien als gezeichneter Baum, mit Anzahl und Ergebnis an jedem Zug; der
  Rahmen ist grün (im Repertoire), orange (Überraschung), rot (Abweichung) oder
  blau (Repertoire endet). Wie im Repertoire-Baum zeigen die Leisten, wie oft
  der Zug auf Lichess (blau) und in deinen Partien (grün) gespielt wird. Ein
  oranges „L“ heißt: Dein Zug ist nicht der meistgespielte auf Lichess, der
  Tooltip nennt den Hauptzug. Ein Klick zeigt die Stellung auf dem kleinen Brett. Ein
  Klick auf eine Variante öffnet sie in einer neuen Analyse, von dort fügst
  du sie mit dem Knopf unter „Brett drehen“ zum Repertoire hinzu.
  Zugumstellungen werden erkannt: führt eine andere Zugfolge in eine
  Stellung deines Repertoires, gilt sie als Repertoire.

### Training „Linien“

Öffne ein Repertoire, Tab **Training → Linien**. Das Training läuft Linie für
Linie, ähnlich wie bei Chessable:

- Die Gegnerzüge spielt das Programm, deine Züge findest du selbst. Pro Zug
  hast du **30 Sekunden** (Balken).
- Stehen in deinem Repertoire noch **andere Gegnerzüge**, zeigen blaue Pfeile
  sie kurz bevor der Gegner zieht, und sie stehen als Liste daneben.
- **Falsch oder Zeit abgelaufen:** Ein grüner Pfeil zeigt den richtigen Zug,
  du spielst ihn nach, und die Linie geht weiter. Die Stellung kommt am Ende
  der Runde nochmal (ab einem Zug davor) und später wieder, nach dem
  Wiederholungsplan (gleiche Karten wie im Tab „Training“).
- **Nächste Linie:** Sie startet nicht wieder bei Zug 1, sondern einen Zug vor
  der Stelle, an der sie von der vorigen abweicht. So siehst du genau, was
  anders ist.
- **Fällig** übt nur Linien mit neuen oder fälligen Stellungen,
  **Alle Linien** das ganze Repertoire.

## Tutorials

Beim ersten Öffnen der Repertoire-Seite startet das Tutorial **Repertoire aufbauen**: Es
hebt nacheinander die echten Knöpfe hervor (Repertoire anlegen, Züge eintragen, Lücken
finden, Baum, Vergleich mit deinen Partien) und erklärt sie. Wo ein Schritt einen Klick
verlangt, macht **Weiter** den Klick für dich, oder du klickst selbst. Klicks gehen auch
während des Tutorials an die App, du kannst also alles gleich ausprobieren.
**Überspringen**, das Kreuz oder Esc beenden es; es kommt dann nicht von selbst wieder.

Unter **Einstellungen → Tutorials** startest du jedes Tutorial neu: **Repertoire
aufbauen**, **Am Brett arbeiten** (Tab Repertoire mit den Hinweisen, Linien aufnehmen,
Training, Engine und Brillant, Datenbank) und **Eigene Partien laden** (Konto hinzufügen,
Partien herunterladen, Eröffnungen vergleichen).

Dazu kommt für jeden weiteren Bereich ein kurzes Tutorial mit drei bis sechs Schritten:
**Neuer Tab** (Startkarten, Partie importieren, zuletzt geöffnet, Tabs), **Puzzles und
Taktik** (Puzzle-Datenbank, Aufgaben aus eigenen Partien, Training/Streak, Blind-Modus,
Statistik), **Datenbanken** (PGN importieren, erkunden, Baum, Referenzdatenbank),
**Dateien**, **Engines** (hinzufügen, Threads/Hash/Linien, Positionsspeicher),
**Insight**, **Repertoire teilen**, **Konto und Sync**, **Einstellungen und Hilfe**
(Positionsspeicher, Schnellmenü, Fehler melden) und für Admins **Admin-Übersicht**. Am Ende
jedes Tutorials geht es auf Wunsch mit dem nächsten weiter.

Das **Fragezeichen oben rechts** zeigt die Tutorials zur gerade offenen Seite und führt zur
Liste aller Tutorials. Diese Tutorials starten nicht von selbst.

**Rivalität einrichten (ab 1.2.65):** Beim ersten Öffnen der Rivalitäts-Seite richtet der
Coach JBL die Rivalität mit dir ein (seine Figur steht neben dem Text, er winkt zur
Begrüßung) und macht die Schritte mit: Er öffnet „Spieler ändern“ und wartet, bis du die
beiden Chess.com-Konten gespeichert oder das Fenster geschlossen hast, lässt dich wählen,
wer du bist, klickt „Jetzt aktualisieren“ und zeigt, wie die Partien laden, und schaut im
Reiter „Vorbereiten“ nach deinem Repertoire. Danach geht es direkt mit der Vorbereitung
weiter.

**Rivalität: Vorbereitung auf den Gegner (ab 1.2.65):** Der Coach führt durch die Seite und
schaltet die Reiter selbst um: Überblick (Spielstand, Duelle in der App), Gemeinsamer Baum, Auf den
Gegner vorbereiten (Farbe, grüne/rote/lila Pfeile, Lücken, Variante ins Repertoire, Gegner-Bot), Coach (Tipps,
Freischaltungen, Wochen-Challenge, Überraschung der Woche, Fehler-Check, Übersehenes) und
Statistik, zum Schluss sein Plan vor jeder Partie. Die Texte nennen den Gegner beim
Namen. Beide Tutorials sehen nur Konten mit dem Recht `rivalry` (und Admins).

Für Entwickler: Ein Tutorial ist ein Eintrag in `src/components/tutorial/tutorials.ts`
(Schritte mit dem `data-tour`-Namen des Elements; optional `settingsTab`, `newTab`,
`pages`, `adminOnly`, `permission`, `coach` für die Coach-Figur und je Schritt `view`, den
Reiter, auf den die Seite dafür umschaltet, sowie `afterClick`: der Schritt geht erst nach dem
Klick auf sein Element weiter und wartet, bis ein dadurch geöffnetes Fenster zu ist), seine Texte stehen unter
`Tutorial.<Tutorial>.<Schritt>.Title`/`.Body` in `en-US.json` und `de-DE.json`. Werte
wie `{{opp}}` in den Texten setzt die Seite über `tutorialVarsAtom`.
`tutorials.test.ts` prüft, dass jeder Schritt Texte hat und jedes Ziel im Code existiert.

## Meine Spieler: Konten und Datenbanken zusammenfassen

Unter **Konten** (Personen-Symbol) stehen deine Lichess- und Chess.com-Konten
nach Spieler gruppiert. Ein Konto ziehst du auf einen anderen Spieler, um beide
zusammenzufassen. Pro Spieler gibt es oben rechts:

- **Das bin ich** (Personen-Haken): markiert den Spieler als dich, er bekommt
  das Abzeichen „Ich“. Deine eigenen Repertoires werden dann mit genau seinen
  Partien verglichen. Ohne Markierung gilt wie bisher: der Spieler mit deinem
  Namen aus den Einstellungen, sonst alle Konten zusammen.
- **Datenbank zuordnen** (Datenbank mit Plus): nimmt Partien aus einer weiteren
  Datenbank dazu, z. B. importierte Turnierpartien. Du wählst die Datenbank und
  deinen Namen darin („Schwab, Jannick“); die App schlägt die Namen aus der
  Datenbank vor. Die Datenbank erscheint als kleine Karte unter den Konten, das
  **x** entfernt die Zuordnung (die Datenbank selbst bleibt).

Dasselbe geht aus der Datenbank heraus: In der Spielerliste einer Datenbank
steht über der Spielerkarte **Das bin ich / Spieler zuordnen**. Ist der Spieler
schon zugeordnet, steht dort „Gehört zu …“.

Alle Konten und Datenbanken eines Spielers zählen zusammen: in der Statistik
rechts auf der Konten-Seite, im Repertoire-Vergleich und bei den eigenen
Partien im Repertoire-Baum. Gespeichert wird das nur lokal.

## Datenbank als Baum

Unter **Datenbanken** eine Datenbank anklicken und **Als Baum öffnen** wählen, oder nach
**Erkunden** den Tab **Baum** öffnen. Die Datenbank erscheint als gezeichneter
Eröffnungsbaum wie beim Repertoire. Damit er auch bei einer Million Partien übersichtlich
bleibt, stehen dort nur Züge, die in **mindestens 15 %** der Partien aus der jeweiligen
Stellung gespielt wurden. Die Grenze stellst du oben rechts ein (0 % zeigt alle Züge).
An jedem Zug stehen die Anzahl der Partien und sein Anteil, der Tooltip nennt die
Ergebnisse. Die Stellungen werden erst gezählt, wenn du einen Zug mit **+** aufklappst.
Ein Klick auf einen Zug zeigt die Stellung auf dem kleinen Brett, **Auf dem Brett
öffnen** öffnet die Zugfolge in der Analyse. Repertoire-Bäume bleiben ungefiltert.

**Als Weiß / Als Schwarz:** Über dem Baum trägst du unter **Nur Partien dieses Spielers**
einen Namen ein und wählst **Als Weiß**, **Als Schwarz** oder **Beide Farben**. Der Baum
zählt dann nur die Partien, in denen dieser Spieler die gewählte Farbe hatte. Seine eigenen
Züge sind blau umrandet, die anderen Züge sind die der Gegner, und das kleine Brett dreht
sich zur gewählten Farbe. Bei den Datenbanken deiner eigenen Chess.com- und Lichess-Konten
ist dein Name schon eingetragen und **Als Weiß** vorgewählt.

## Zugbewertungen

Nach **Analyse → Bericht erstellen** bekommt jeder Zug eine Bewertung wie bei
Chess.com: Brillant, Großartiger Zug, Bester Zug, Exzellent, Gut, Buchzug,
Ungenauigkeit, Fehler, Patzer. Grundlage ist der Verlust an Gewinnchance
gegenüber dem besten Engine-Zug (Ungenauigkeit ab 5 %, Fehler ab 10 %,
Patzer ab 20 %). „Bester Zug“ heißt, die Engine hätte genau diesen Zug
gespielt, „Buchzug“, dass die Stellung eine bekannte Eröffnung ist.
Die Bewertung erscheint als Plakette auf dem Zielfeld, im Bericht als Tabelle
pro Farbe (ein Klick springt zum nächsten solchen Zug) und mit dem Hinweis,
welcher Zug besser gewesen wäre. Die Bewertungen werden nicht in die PGN
geschrieben, die klassischen Zeichen (!!, ?, ?? …) schon.

## Brillante Züge suchen

Im Analysebrett gibt es neben **Engines**, **Bericht** und **Protokolle** den
Tab **Brillant**. Er sucht ab der aktuellen Stellung nach Zügen, die ein „!!“
verdienen würden. Voreingestellt ist Patricia, jede andere lokale Engine geht
auch.

So wird gesucht:

1. Die Engine rechnet einen kleinen Variantenbaum (Einstellung **Halbzüge
   voraus**, höchstens **Stellungen** viele Stellungen).
2. **Auf deiner Seite** (Seite am Zug, Weiß, Schwarz oder beide) wird jede
   Engine-Linie geprüft:
   - **Opfer:** Der Zug gibt Material her (Bauer 0,9, Qualität 2, Leichtfigur 3,
     Turm 5; die Grenze für „!!“ stellst du unter _Weitere Einstellungen_ ein)
     und ist trotzdem korrekt, also höchstens 0,4 schlechter als der beste Zug
     und nicht klar schlechter für dich.
   - **Versteckt:** Eine flache Suche auf **Club-Niveau** (Standard Tiefe 8)
     findet den Zug nicht.
   - **Einziger Zug:** Alles andere ist mindestens 1,5 schlechter.
     „!!“ gibt es für ein korrektes Opfer ab der Grenze, das die Engine als
     besten Zug sieht oder das versteckt ist, und für einen versteckten ruhigen
     einzigen Zug. Kleinere Funde bekommen „!“.
3. **Beim Gegner** folgt die Suche nicht nur dem Engine-Zug, sondern auch
   realistischen Club-Antworten: den Lieblingszügen der flachen Suche, Zügen
   bis **Realistisch bis** Centipawns hinter dem besten und dem Annehmen eines
   gerade angebotenen Opfers. Funde nach so einer Antwort tragen die Plakette
   „Nach Club-Antwort“.

Jeder Fund zeigt Zug, Bewertung, die Variante dorthin und die Fortsetzung.
**Aufs Brett** fügt die Variante mit „!!“ bzw. „!“ in die Partie ein und
springt zum Zug.

**In dieser Variante** (oben unter „Wo suchen“) baut keine eigenen Varianten, sondern
prüft jede Stellung der Varianten, die ab der aktuellen Stellung schon in der Partie bzw.
im Repertoire stehen: Gibt es dort für deine Seite einen brillanten Zug? „Seite am Zug“
heißt hier die Seite unten auf dem Brett, also die Seite des Repertoires. Funde, deren Zug
schon in der Variante steht (dein eigener Repertoire-Zug ist brillant), tragen „In deiner
Variante“; **Markieren** bzw. **N Funde in der Variante markieren** setzt dort nur das
„!!“/„!“, ohne Engine-Fortsetzung, damit das Repertoire seine Linien behält. Andere Funde
fügst du wie gewohnt mit **Aufs Brett** als Nebenvariante ein. Im Repertoire-Baum öffnet
**Brillante Züge in dieser Variante** unter dem kleinen Brett das Repertoire an dieser
Stelle mit dem Tab Brillant und dieser Einstellung. Gerechnet wird in der Reihenfolge der
Tiefe (erst alle ersten Züge, dann die nächsten), höchstens **Stellungen** viele; schon
bewertete Stellungen kommen aus dem Positionsspeicher.

Die tiefen Rechnungen landen im Positionsspeicher (mit der Grenze Tiefe 28
für normale Konten), die flachen Club-Rechnungen nicht.

## JBL Coach

Seit 1.2.0 steht auf dem Startbildschirm die Karte **JBL Coach** an der Stelle von „Partie importieren“. Die Figur hat einen Bohnenkörper und die JBL-Box als Kopf; beim ersten Start winkt sie einmal. Wer in den Systemeinstellungen reduzierte Bewegung eingestellt hat, sieht sie ohne Animationen.

Die Karte zeigt Level, Titel und XP-Balken (Level n braucht insgesamt 100 × (n − 1)^1,8 XP) und immer die **nächste Aufgabe** mit einem Knopf dafür. Die Reihenfolge: zuerst fällige Stellungen in den zuletzt geöffneten Repertoires, dann eine Partie gegen JBL, dann Puzzles. Ein neuer Tag fängt wieder von vorn an. Seit 1.2.2 gilt eine Partie oder ein Puzzle erst als erledigt, wenn sie fertig ist.

Ein Klick auf die Figur oder „Coach öffnen“ macht den Tab zur **Coach-Seite**: oben JBL in seinem Rahmen, mit Titel, einem Satz zur nächsten Aufgabe und dem Level, daneben die Vitrine mit Plätzen für Titel, Rahmen, Verzierungen und Gimmicks sowie Trophäen (freigeschaltet wird in einer späteren Etappe), darunter „Was heute ansteht“ mit den drei Aufgaben (bei „Gegen JBL spielen“ die Stärke in sieben Stufen von „Sehr leicht · ca. 600“ bis „Sehr schwer · ca. 2800+“, die Wahl bleibt gespeichert) und darunter, nur für Admins und nur nach Einschalten des Schalters, die Vorschau „Bald beim Coach“ (Lektionen, Lücken finden mit JBL, typische Fehler). „Gegen JBL spielen“ öffnet in dieser Etappe noch die normale Partie gegen eine Engine.

„Partie importieren“ ist jetzt der Knopf oben rechts in der Karte „Zuletzt geöffnet“. Das Tutorial „Startseite“ zeigt beide Stellen.

### Gegen JBL spielen

Seit 1.2.1 ist „Gegen JBL spielen“ eine echte Partie. Der Tab zeigt vor dem Start JBL, die Wahl der Farbe (Weiß, Zufall, Schwarz) und der Stärke. JBL ist Stockfish mit begrenzter Stärke: ab „Mittel“ über `UCI_LimitStrength` und `UCI_Elo` (1 bis 1,5 s pro Zug), darunter mit `Skill Level` 0 und Suchtiefe 1, 3 oder 5. Diese unteren Stufen sind eine erste Schätzung und werden noch an echten Partien geeicht. Coach-Partien laufen ohne Uhr und ohne Eröffnungsbuch; ohne eingerichteten Stockfish lässt sich die Partie nicht starten.

Nach jedem deiner Züge prüft JBL im Hintergrund mit Stockfish (Tiefe 12, zwei Linien) die Stellung davor und danach und bewertet den Zug wie die Analyse (`getAnnotation`). Bei !!, !, !?, ?!, ? und ?? reagiert die Figur neben dem Brett mit ihrer Animation, die Sprechblase kommt 300 ms später und bleibt je nach Länge 1,5 bis 6 s stehen (länger, solange die Maus darauf ist). Bei ?!, ? und ?? steht dabei, welcher Zug besser war. Jeder Spruch hat mehrere Fassungen, die zuletzt gezeigten kommen nicht gleich wieder. Nach ? und ?? bietet JBL „Zug zurücknehmen“ an; das setzt die Partie vor deinen Zug zurück. Hast du ein Matt in 1 zugelassen, gibt es kein Zurücknehmen, auch nicht über den normalen Knopf.

Der Code: `coachGame.ts` (Stärke, Reaktionen, Sprüche), `useCoachCommentary.ts` (Bewertung), `CoachGameSetup.tsx` und `CoachGamePanel.tsx`; in `BoardGame.tsx` erkennt die Partie über `tab.coach`, dass sie gegen JBL läuft.

### XP, Serie und Sperre

Seit 1.2.2 gibt es für Partien gegen JBL XP. Nach dem Partieende zeigt JBL einen **Kassenzettel**: 20 XP fürs Spielen, 50 für einen Sieg oder 25 für ein Remis, jeweils mal dem Faktor der Stärke (0,5 bei „Sehr leicht“ bis 3 bei „Sehr schwer“), 30 XP je !! und 10 je !. Ab der vierten Partie am Tag gibt es nur noch die halbe Basis. Darauf kommen Prozent-Boni: +20 % für eine saubere Partie (kein ?? und nichts zurückgenommen) und der Serien-Bonus (+1 % pro Serientag). Ein richtig gelöstes Puzzle gibt 10 XP. Steigt das Level, sagt JBL das an.

Seit 1.2.11 ist die Coach-Seite so geordnet: oben JBL mit Titel, einem Satz und dem Level; darunter die große Karte **„Als Nächstes“** mit genau einem Knopf (`nextCoachStep` in `coachState.ts`, Reihenfolge: eigener Fehler nach einer Niederlage, restliche Puzzles der Sperre, neue Lektion, Boss-Challenge, Repertoire, Partie, Puzzles, dann die Tagesaufgabe als Bonus); die Startkarte zeigt denselben Schritt (`useCoachStepView` in `CoachNextStep.tsx`). Darunter „Dein Plan für heute“ als Liste mit Haken und der Tagesaufgabe, dann Lernpfad, Vitrine und „Tipps und Duell“. Die Repertoire-Aufgabe ist erledigt, wenn nichts mehr fällig ist oder du heute 10 Züge auf Anhieb gewusst hast (`REPS_PER_DAY`, gezählt in `coachDayAtom.reps`).

Seit 1.2.12 bewertet JBL in der Partie **jeden** eigenen Zug (`useCoachCommentary`): steht die Stellung danach im Eröffnungsbuch, sagt er „Theorie“ mit dem Namen der Eröffnung (außer bei ?, ?? und !!), sonst „Solider Zug“ oder das Zeichen aus der Engine-Prüfung. Die Prüfung läuft weiter, auch wenn JBL schon geantwortet hat. Zeichen (!!, !, !?, ?!, ?, ??) schreibt die Partie auch an den Zug in der Zugliste (`setAnnotationAt` im Tree-Store). Lektionen öffnen sich groß: links JBL mit Sprechblase, der erklärt und auf jeden Versuch reagiert, rechts das Brett. Der Lernpfad zeigt oben „Weiter mit Lektion …“ und je Pfad eine Zeile. Bei „Du gegen JBL“ scrollen nur die Optionen, der Start-Knopf bleibt sichtbar.

Seit 1.2.14 prüft JBL auch seine eigenen Züge. In der Zugliste stehen an beiden Seiten die Zeichen (`notationSign` in `coachGame.ts`): Theorie bleibt ohne Zeichen (nur Farbe), sonst das Zeichen der Engine-Prüfung, **N** für den ersten Zug aus dem Buch und **□** für den einzigen guten Zug (der zweitbeste ist mindestens 1,5 Bauern schlechter). Was JBL sagt, bleibt als Verlauf neben ihm stehen und lässt sich nachlesen. Nach der Partie führt „Zum Coach“ zurück zur Coach-Übersicht; nach einer Niederlage oder einem Remis fehlt „New Game“, solange die Sperre gilt. JBL zieht frühestens nach 1,5 bis 3,5 Sekunden (zufällig). Das Erklärfenster blättert in „Die Antwort“ durch die Folge der Engine (seit 1.2.34 so tief, wie der Punkt braucht, siehe unten).

Ebenfalls 1.2.14: Bei „Finde den besseren Zug“ bleibt das Brett nach dem richtigen Zug in der neuen Stellung stehen. Gelöst beim ersten Versuch gibt `XP.mistakeFirstTry` (10) zusätzlich zu den Puzzle-XP. Steckt in der Lösung ein Motiv (`solutionMotif` in `coachDeep.ts`: Gabel, freie Figur, Fesselung, Spieß, Matt bei „+M“ vor dem Zug), erscheint JBL unter der Aufgabe und erklärt es. Gegen JBL gilt eine eigene Brettbeschriftung (`coachCoordinatesAtom`, Standard „am Rand“), einstellbar unter Einstellungen → Brett. „Puzzles lösen“ setzt `coachPuzzleStartAtom` auf die geschätzte Elo (`coachPuzzleElo`: Leistungszahl aus den Partien, sonst beste Schätzung, sonst Stufe); die Puzzle-Seite startet damit sofort ein Puzzle (Fenster ±100, notfalls breiter) und zeigt „Zum Coach“. Ohne Puzzle-Datenbank legt die App „JBL Starter-Puzzles“ an (100 mit Stockfish erzeugte Aufgaben im Lichess-Format, `src-tauri/resources/starter_puzzles.csv`, Befehl `install_starter_puzzles`). Bei der ersten Einführung laden die Lichess-Puzzles im Hintergrund; sind sie da, sind sie ausgewählt (`preferredPuzzleDb`). „Analyse“ nach der Partie gegen JBL öffnet den Partiebericht (solange er entsteht: „Bericht wird erstellt“), von dort „Zur Analyse“. Die leichten Stufen ziehen mit `randomMoveChance` (600: 40 %, 900: 20 %, 1200: 7 %, ab dem 7. Halbzug) einen zufälligen Zug statt der Engine.

Seit 1.2.15 gibt es nach dem Tagesplan einen **weiteren Pfad** (`coachPath.ts`). Er beginnt, wenn Partie, Puzzles und Tagesaufgabe geschafft sind und keine Sperre gilt (`coachPathActiveAtom`); `nextCoachStep` liefert dann „path“ statt „done“. Die Schritte laufen im Kreis (`CYCLE`: 5 Puzzles, Partie, 3 Taktik-Puzzles, Linie ins Repertoire, 3 Taktik-Puzzles, Partie), Taktik-Schritte bekommen reihum ein Lichess-Thema (`PATH_THEMES`). Gezählt wird über `coachPathEventAtom`: gelöstes Puzzle (`Puzzles.tsx`), fertige Partie gegen JBL (`CoachGamePanel`), hinzugefügte Linie (`AddToRepertoireModal`). Jeder fertige Schritt gibt `PATH_STEP_XP` (15). Die Coach-Seite zeigt den aktuellen und den nächsten Schritt (`CoachPathSteps` in `CoachNextStep.tsx`), ein Schritt lässt sich ohne XP überspringen. Stand in `jbl-coach-path`.

Ebenfalls 1.2.15: **Lektionen nach Level 10** (`coachLessonsData.ts`). Zu den 12 Grundlektionen kommen 4 Pfade mit je 3 Lektionen: Mattbilder (arabisches Matt, Anastasia, Boden), Kombinationen (Hinlenkung, Überlastung, Beseitigung des Verteidigers), Tiefe Taktik (Doppelschach, Unterverwandlung, Desperado), Endspiel-Muster (Opposition, Durchbruch, Quadratregel). Alle Aufgaben sind mit Stockfish geprüft. Eine Reihe wird erst sichtbar, wenn die drei Lektionen davor geschafft sind (`visibleLessons`), und ist dann bis Level `extraLessonLevel` (ab 10, eine Lektion pro Level) verschlossen; außerdem muss die vorige Lektion fertig sein (`unlockedLessons`). Keine Eröffnungstheorie.

Seit 1.2.25 folgen auf die Endspiel-Muster zwei Reihen **Stellungsspiel**, also erst nach der ganzen Taktik: „9. Stellungsspiel“ (Vorposten, offene Linie, Turm auf der siebten Reihe) und „10. Bauern und Könige“ (Blockade mit dem Springer, Freibauern müssen laufen, der Regenschirm: der König stellt sich vor einen gegnerischen Bauern und entkommt so den Damenschachs). Die Aufgaben sind mit Stockfish (Tiefe 22) geprüft, die Lösung ist der beste Zug oder höchstens 0,1 dahinter; die Tests prüfen die Idee am Brett (Vorposten gedeckt und nicht vertreibbar, Linie ohne Bauern, Siebte Reihe, Springer direkt vor dem Bauern, Bauer ohne gegnerische Bauern vor oder neben sich, König direkt vor dem gegnerischen Bauern). Sie öffnen sich wie die anderen weiteren Reihen nach `visibleLessons` und `extraLessonLevel`.

Seit 1.2.26 zeigt `CoachLevel` für Admins (`useIsAdmin`) neben dem Level die Knöpfe − und +. Sie setzen die XP auf den Anfang des Ziel-Levels (`adminLevelXp` in `coachState.ts`, höchstens Level `ADMIN_MAX_LEVEL` = 60). Die XP anderer Rechner bleiben stehen, darum geht es nicht unter deren Summe. Level-up, Freischaltungen und Lektionen reagieren wie bei echten XP.

In 1.2.28 sind alle 90 Lektionsaufgaben mit Stockfish (Tiefe 20) nachgeprüft: Die Lösung muss der beste Zug sein oder höchstens 0,3 dahinter, bei Matt-Lektionen muss es ein Matt geben. Ersetzt wurden die Rochade-Aufgaben (jetzt Stellungen aus echten Eröffnungen mit Schwarz am Zug, Rochade klar am besten), eine Gabel- und zwei Fesselungsaufgaben, in denen der Gewinn nichts brachte, und eine Vorposten-Aufgabe. Beim Anastasia-Beispiel zeigt der Springer e7 jetzt beide Felder (g8 und g6).

Seit 1.2.30 laufen die Coach-Bretter über `CoachBoard` (`src/components/coach/CoachBoard.tsx`): Zieht ein Bauer auf die letzte Reihe (`isPromotion`), erscheint die Figurenauswahl aus `PromotionModal` wie bei den Puzzles. Der Zug geht mit der gewählten Figur an `onMove`. Genutzt in Lektionen, eigenen Fehlern, Linien-Assistent und Duell; `squaresToSan` nimmt die Figur als vierten Wert (ohne Angabe weiter Dame).

Seit 1.2.33 zeigen die Lektionen, wie es nach dem Motiv weitergeht. Im Beispiel spielt „Zeig, wie es weitergeht“ die Folge Zug für Zug ab (`LessonExample`, `useLinePlayer` in `CoachLessons.tsx`), nach einer gelösten Aufgabe läuft die Fortsetzung, dann geht es mit „Weiter“ zur nächsten. Die Züge stehen in `coachLessonLines.ts` und werden mit `node scripts/coach-lesson-lines.mjs` aus Stockfish (Tiefe 20) erzeugt: beim Beispiel ab dem ersten Pfeil bis 6 Halbzüge, bei Aufgaben bis 4 Halbzüge nach der Lösung; bei Taktik endet die Folge mit dem letzten eigenen Schlag, Schach oder der Umwandlung, Endspiel-Lektionen behalten die ruhigen Züge, Rochade und Stellungsspiel haben keine Folge. `playLine` und `taskLine` in `coachLessonsData.ts`; die Folge kommt nur, wenn genau die Hauptlösung gespielt wurde. Dazu zwei neue Reihen: „11. Matt in zwei“ (stiller Zug, Damenopfer, Matt in zwei; der Test prüft, dass nach jeder Antwort ein Matt folgt) und „12. Gabeln“ (Dame, Turm, Bauer greifen zwei Figuren an). Die 24 Stellungen hat ein Suchlauf mit Stockfish gefunden: der erste Zug ist der einzige Matt in zwei bzw. gewinnt klar vor dem zweitbesten.

Seit 1.2.34 ist der Coach auf Logik geprüft: 12 Testpartien gegen alle Stufen und den Boss (der „Spieler“ ist Stockfish mit UCI_Elo 1320 bis 1500), jeder eigene Zug wie in `useCoachCommentary` bewertet (Tiefe 16, MultiPV 2), dazu die Spielstärke jeder Stufe auf denselben Stellungen gemessen. Ergebnisse und Änderungen:

- **Wie viele Züge das Erklärfenster zeigt** (`linePoint` in `coachDeep.ts`): Bei einem festen Ausschnitt von 4 Halbzügen zeigte „Die Antwort“ in 24 von 46 Fehlern nichts Konkretes (der Fehler war eine verpasste Chance oder ruhig), und bei Abtauschen endete der Ausschnitt mitten drin. Jetzt: Matt in der Linie bis zum Matt; Materialgewinn bis der Stand nach jeder Antwort gleich bleibt (ein Schlagzug am Ende des Ausschnitts zählt nicht, wenn er noch zurückgeschlagen werden kann); sonst nur 2 Halbzüge. Die Linien sind 8 statt 6 Halbzüge lang.
- **„Besser war“**: `CoachComment.bestLine` ist die Engine-Linie des besten Zugs ab der Stellung davor. Schritt 0 zeigt beide Pfeile (rot gespielt, grün besser), dann die Folge. Welche Ansicht zuerst kommt, entscheidet `firstView`: zugelassenes Matt, verpasstes Matt, eigener Materialverlust, verpasster Gewinn, sonst die Antwort. Farben: Gegner rot, du blau (Antwort) bzw. grün (bessere Folge), Zugnummern an jedem Schritt, am Ende „Damit verlierst/gewinnst du Material im Wert von n Bauern“ bzw. „Matt“. „Finde den besseren Zug“ spielt nach der Lösung dieselbe Folge (`CoachMistake.line`) und erklärt das Motiv auch, wenn JBL die Lösung zeigen musste.
- **Motive** (`coachMotifs.ts`): Von 25 erkannten Motiven waren 15 falsch, fast alle „Fesselung eines Bauern“ oder „Spieß … und Bauer“. Jetzt: vorne und hinten kein Bauer, hinten mehr wert als der Angreifer (oder König); beim Spieß muss die vordere Figur weichen (König, mehr wert als der Angreifer oder ungedeckt); kann die vordere Figur den Angreifer einfach schlagen, ist es kein Motiv; keine Gabel, wenn man die gabelnde Figur gratis schlägt; keine „ungedeckte Figur“, wenn dein Zug dort gerade etwas mindestens Gleichwertiges geschlagen hat (Abtausch, `capturedBy`).
- **Matt in 1** (`allowsNewMateInOne` in `coachGame.ts`): Stand man schon im erzwungenen Matt, erlaubt jeder Zug Matt in 1. Das gibt jetzt kein ?? mehr, zählt nicht als Patzer und löst bei Aaron keine Matt-Strafe aus.
- **Zurücknehmen**: Zeichen fürs Tagebuch und die Fehler-Aufgabe hängen am Halbzug; ein neuer Zug ersetzt den zurückgenommenen. Eine Prüfung, die erst nach dem Zurücknehmen fertig wird, oder eine ältere, die nach einer neueren fertig wird, überschreibt den Kommentar nicht mehr.
- **Claude** (`firebase/functions/src/explain.ts`): Im Erklärfenster bekommt Claude genau die Züge, die das Brett zeigt, die bessere Folge (`bestLine`) und alles mit Zugnummern (`numbered`), damit er sagen kann, was der bessere Zug bringt, ohne zu raten. Gespeicherte Erklärungen haben einen neuen Schlüssel (`|v2`). Die Funktion muss dafür neu deployt werden; die App läuft auch mit der alten Funktion (sie ignoriert `bestLine`). Der Bericht zählt !? zu den guten Zügen, so steht es jetzt auch im Prompt.
- **Spielstärke** (durchschnittlicher Verlust in Centipawn je Zug, ohne Zufallszüge, auf 48 Stellungen aus den Testpartien; die Messung schwankt um etwa ±15): Sehr leicht 63, Leicht 66, Eher leicht 47, Mittel 60, Boss 58, Eher schwer 36, Schwer 33, Sehr schwer 17. Auf 70 Stellungen: Eher leicht 66, Mittel 49, Boss 45. Ein Zufallszug verliert im Schnitt 286. Mit den Zufallszügen (40 %, 20 %, 7 %) ist die Reihenfolge stimmig; Eher leicht, Mittel und der Boss liegen nah beieinander. Nichts geändert.

Seit 1.2.44 ist der Coach ein zweites Mal geprüft, diesmal in großer Zahl: 120 simulierte Partien (der „Spieler“ ist Stockfish 16 mit Skill Level 0 bis 10 und 5 bis 30 % Zufallszügen, JBL Skill Level 12), 3.479 eigene Züge wie in `useCoachCommentary` bewertet (Tiefe 16, MultiPV 2), 461 davon mit Erklärfenster. Jede Aussage wurde gegen die Engine-Linie nachgerechnet: Matt in 1 per Zuggenerator (keine Abweichung), jedes Motiv auf Materialgewinn oder Matt, „Du verlierst n“ gegen die Bewertung, Ende der Folge mitten im Abtausch. Dazu alle 108 Lektionsaufgaben gegen Stockfish (Tiefe 18, MultiPV 6) und alle 340 Aufgaben des Motiv-Trainers aus den echten Kursdateien (jede Linie endet im Matt; welche anderen Züge genauso schnell mattsetzen). Änderungen:

- **Materialverlust nach eigenem Schlagzug** (`linePoint(..., baseFen)`): „Die Antwort“ zählte ab der Stellung nach deinem Zug. Nach 12.Lxh3 Dxh3, einem glatten Läufertausch, hieß es deshalb „du verlierst 3“. Jetzt zählt `CoachDeepDive` ab der Stellung vor deinem Zug.
- **Schlagzug am Ende der Folge**: Ein Rückschlag deiner Seite im letzten Halbzug des Ausschnitts zählt jetzt, wenn auf dem Feld nichts zurückschlagen kann (vorher fiel jeder Schlagzug am Ende weg, und ein zurückgewonnener Bauer stand als „+1“ da).
- **Motive**: kein Spieß, wenn die hintere Figur gedeckt und weniger wert ist als der Angreifer (…Da8+ Kc7, Turm d8 gedeckt); keine Gabel, wenn du die gabelnde Figur gegen eine gleich viel oder weniger wertvolle tauschen kannst (…Db4+ Dxb4). Das Gabel-Stichwort für Claude wird nicht mehr mitten im Wort abgeschnitten („knight and bisho“), es fallen hinten ganze Ziele weg, die wertvollsten zuerst (`forkText`).
- **Lektionen**: „Abzugsschach“ Aufgabe 2 nimmt auch Lb6+ an, Aufgabe 3 auch Tg4# (beides von Stockfish gleich bewertet und ein echtes Abzugsschach).
- **Offen** (nicht geändert): Im Motiv-Trainer zählt bei Matt-in-2+ an 12 von 951 Zugstellen ein anderer Zug, der genauso schnell mattsetzt, als falsch (nur beim letzten Zug zählt jedes Matt). Setzt der eigene Zug matt oder patt, gibt es keinen Kommentar, weil `analyze_game` Stellungen nach Partieende überspringt.

Fix in 1.2.16: Puzzles und Partie gegen JBL teilen sich den Baum des Tabs. `startGame` in `BoardGame.tsx` startet Coach-Partien deshalb immer ohne `initialFen` und `initialMoves`, und vor dem Start setzt ein Effekt den Baum auf die Grundstellung zurück. Kommt eine Coach-Partie trotzdem nicht aus der Grundstellung, zählt `CoachGamePanel` sie nicht (keine XP, keine Sperre, Hinweis `Coach.Game.NotCounted`).

Seit 1.2.17 öffnet der Coach Repertoires mit `coach: true` am Tab (`openFile`-Option `coach`, `useOpenRecentFile(file, { coach })`). Hat das Training alles geübt, zeigt `PracticePanel` dann „Zum Coach“: Das wechselt zum offenen Coach-Tab oder legt einen neuen an. Außerdem gibt es freies Spiel gegen JBL: Unter der großen Karte steht `FreePlay` (Stärke und „Gegen JBL spielen“), auf der Startkarte ein eigener Knopf, solange der große Knopf nicht schon die Partie ist (`mainIsPlay`). Gesperrt ist es nur, solange `coachLockAtom` > 0 ist (nach einer Niederlage).

Ebenfalls 1.2.17: **Neue Linie mit JBL** (`CoachLineWizard.tsx`, Logik in `coachLines.ts`). Der Pfad-Schritt „Linie hinzufügen“ öffnet keine Repertoire-Datei mehr, sondern einen Assistenten auf der Coach-Seite (`coachLineWizardAtom` = Tab-ID). Die vier Schritte sind: Repertoire wählen oder anlegen (`createRepertoire`), JBLs Vorschläge (`lineSuggestions`), auf einem eigenen Brett ausprobieren und bestätigen. Die Vorschläge kommen in dieser Reihenfolge: Lücken aus den eigenen Coach-Partien (Gegnerzug ohne Antwort, nach Häufigkeit), häufige Gegnerzüge an den ersten Abzweigungen (`COMMON_MOVES`, nur die gängigsten Antworten), dann früh endende Linien. Ein leeres Repertoire startet mit dem ersten Zug (Weiß) bzw. der Antwort auf 1.e4 und 1.d4 (Schwarz). Beim Ausprobieren wird nichts gespeichert. Erst „In … übernehmen“ ruft `addLineToRepertoire` auf und zählt für den Pfad.

Seit 1.2.18 sperrt eine Niederlage nur noch für eine Aufgabe (`LOSS_LOCK` in `coachProgress.ts`), ein Remis gar nicht. Gespeicherte längere Sperren kürzt `clampLock` in `useCoach` auf 1, außer bei der Matt-Strafe (`coachMateDrillAtom`). Beim Ausprobieren im Linien-Assistenten gibt es zuschaltbare Werkzeuge (`CoachLineTools.tsx`, gemerkt in `jbl-coach-line-tools`): den Repertoire-Baum (aufklappbar, ein Klick springt zur Stellung), die Engine (`analyzeGame` mit MultiPV 3, Tiefe 16) und Lichess Top 3 (`lichessMoveCounts`, braucht ein verbundenes Lichess-Konto). Ein Klick auf einen Zug spielt ihn nur auf dem Brett.

Seit 1.2.19 baut `buildMyBossBook` (`coachBossBuild.ts`) das Boss-Buch aus den eigenen, nicht geteilten Repertoires des Hauptbesitzers und den Partien von `BOSS_CHESSCOM` (jbl_Mix3r): aus der lokalen Konto-Datenbank, sonst direkt über die Chess.com-API (`fetchRecentChessComPgns`, höchstens 1000 Partien). Im Repertoire zählt die Hauptvariante 1000, Nebenvarianten 200 (`SIDELINE_WEIGHT`). Hochgeladen wird nur das Buch (`bossBook/main`), die Repertoires bleiben privat unter `users/{uid}`. `bossBookSummary` zeigt in der Admin-Übersicht die ersten Züge des Bosses. Die Zugbewertung in `useCoachCommentary` rechnet mit Tiefe 16 und den Engine-Optionen der Rechenleistung, nimmt für einen der besten Züge die Bewertung aus derselben Suche (`playedScore`) und gibt `getAnnotation` die echte Bewertung von zwei Halbzügen vorher. `get_opening_from_setup` (Rust) vergleicht Stellungen ohne Zugzähler, damit Theorie auch nach Zugumstellung erkannt wird. `useCoach().actions.play` setzt `coachNewGameAtom` auf den Tab; `BoardGame` bricht dann eine dort laufende Partie ab und beginnt mit `handleNewGame` neu (sonst blieb nach einem Puzzle dessen Stellung stehen, weil der Spielzustand des Tabs nicht `settingUp` war). Im `CoachGamePanel` steht JBL mit 150 px neben dem letzten Satz und dessen Zeichen, ältere Sätze klein darunter. Für Abwechslung merkt sich `rememberSaid` die letzten Sätze: Claude bekommt die letzten vier, den Halbzug und eine von drei Fassungen (`variant`, eigener Speicherplatz in `cacheKey`, Fassung 1 behält den alten); ein Satz, der gerade schon kam, wird durch einen festen Spruch ersetzt. Die Cloud-Funktion muss dafür neu deployt werden (`firebase deploy --only functions`).

Seit 1.2.20 gibt es großen Jubel für krasse Momente: `CoachCelebration` (im Root eingehängt) zeigt die Einträge aus `coachCelebrationAtom` nacheinander als Vollbild-Ebene ohne Mausfänger, mit Konfetti auf einer Leinwand, Lichtblitz, großem Schriftzug und dem Ton `fanfare` (big) oder `mega`. Bei `prefers-reduced-motion` nur der Schriftzug. `CoachGamePanel` löst aus: !! und drei ! oder !! in Folge (Combo) während der Partie, nach der Partie Matt, Boss-Sieg, erster Sieg auf einer Stufe (`coachBeatenAtom`, `jbl-coach-beaten`), Level-up, neue Bestleistung und Trophäen. Der Kassenzettel hat dafür `mate` (+25 XP) und `firstWin` (+40 XP).

Nach 1.2.20 (nur Cloud-Funktion, nach `firebase deploy --only functions` aktiv): Alle Claude-Texte des Coaches sind kurz und günstig. „Warum?“ hat 1 bis 2 Sätze (höchstens 200 Tokens, 300 Zeichen), die ausführliche Erklärung 3 bis 4 Sätze (380 Tokens, 700 Zeichen), Sprüche in der Partie höchstens 12 Wörter (70 Tokens), der Partiebericht 2 bis 3 Sätze (260 Tokens). Die Speicherschlüssel für „Warum?“, ausführlich und Bericht haben ein `short`, damit keine alten, langen Antworten mehr aus dem Speicher kommen.

Seit 1.2.22 ist JBL 260 px groß (`FIGURE_OVERHANG` 120), das Zeichen steht groß daneben und die Sprechblase mit Spitze darunter über die ganze Breite (`CoachGamePanel.module.css`, kleine Einblend-Animationen). Seit 1.2.21 ist JBL im `CoachGamePanel` 200 px groß und ragt oben aus dem Rahmen (`FIGURE_OVERHANG`: das Panel hat oben Abstand, die Figur einen negativen Rand, `overflow: visible`, Schlagschatten).

Ebenfalls seit 1.2.12 formuliert **Claude alle Sätze von JBL** in der Partie: den Kommentar zu jedem eigenen Zug (`mode: "say"`, ein Satz, höchstens 3,5 s Wartezeit), die Begrüßung und den Satz zum Ende (`event`, höchstens 2,5 s). Kommt keine Antwort oder ist man nicht angemeldet, gelten die festen Sprüche. Kurze Sätze haben ein eigenes Tageslimit (`coachSayUsage`, 400 am Tag), getrennt von den Erklärungen. Admins und Konten mit dem Recht `noLimits` haben ab 1.2.39 keine Tageslimits (gezählt wird weiter, die Kostenbremse `budgetGuard` greift trotzdem). Damit Bewertung und Kommentar zum Zug passen, hält die Partie **JBLs Antwortzug** zurück, bis der Kommentar zum letzten eigenen Zug da ist, höchstens 6 s. Theorie (indigo) und solide Züge (grün) sind in der Zugliste eingefärbt.

In der Partie gegen JBL ist **„Analyze“ bis zum Ende gesperrt** (Schloss). Nach einem ?, ?? oder übersehenem Matt öffnet „Erklär mir …“ ein eigenes **Erklärfenster** (`CoachDeepDive`): links JBL, rechts das Brett mit „Die Antwort“ (Antwort des Gegners und was sie trifft) und seit 1.2.34 „Besser war“ (rot gespielt, grün besser, dann die Folge des besseren Zugs). Das Taktikmotiv erkennt die App selbst (`coachMotifs.ts`: Gabel, Fesselung, Spieß, ungedeckte Figur, Matt droht), Claude erklärt es ausführlich (`mode: "deep"`). Ohne Claude erklärt JBL das Motiv mit festen Sätzen.

Nach jeder Partie gegen JBL erscheint automatisch ein **Partiebericht** (`CoachReport`): Ergebnis, Eröffnung, wie viele Züge Theorie, solide, stark, ungenau, Fehler und Patzer waren, die drei wichtigsten Momente mit besserem Zug und Motiv und eine Zusammenfassung von Claude (`mode: "report"`). Über „Partiebericht“ im Panel lässt er sich wieder öffnen.

Die Cloud-Funktion `coachExplain` muss dafür neu ausgerollt werden: `firebase deploy --only functions`.

Die **Serie** zählt Tage in Folge mit mindestens einer Partie oder einem Puzzle; ein verpasster Tag pro Woche wird überbrückt. Sie steht mit Flamme auf Karte und Coach-Seite.

Die **Sperre**: nach einer Niederlage sind drei Puzzles fällig, nach einem Remis eines, bevor „Gegen JBL spielen“ wieder geht. Karte und Coach-Seite zeigen, wie viele noch fehlen.

Bonus für Lambrusco und ×2 am Geburtstag sind im Kassenzettel vorbereitet, aber noch nicht aktiv. Der Code: `coachProgress.ts` (Serie, Sperre, Kassenzettel, Ereignisse) und `CoachReceipt.tsx`.

### Vitrine, Tagesaufgabe und Stärke-Schätzung

Seit 1.2.3 füllt sich die **Vitrine** auf der Coach-Seite. Jedes Level schaltet eine Verzierung frei: Sonnenbrille (Level 2), Schal (3), Mütze (4), Kopfhörer (5), Fliege (6), blaue Box (8), Krone (15). Ein Klick legt sie an oder ab; pro Stelle (Augen, Kopf, Hals, Farbe) trägt JBL eine, und er trägt sie überall, auf der Karte, auf der Coach-Seite und in der Partie. Partyhütchen, Hasenohren und Medaille gibt es nur über besondere Tage und Easter Eggs. **Rahmen** um JBL: Standard, Bronze ab Level 5, Silber ab 10, Gold ab 20, dazu später Duell, OberBoss und Karotte. **Titel**: alle erreichten Level-Titel lassen sich auswählen, dazu Sondertitel. **Trophäen**: erster Sieg, erstes !!, sauberer Sieg, Sieg auf „Schwer“, 7 und 30 Tage Serie, Level 10, dazu drei geheime.

Nach einer Niederlage oder einem Remis ist die erste Aufgabe der **schlimmste eigene Zug** der Partie: JBL zeigt die Stellung davor, und man hat zwei Versuche, den besseren Zug zu finden (der beste Zug und jeder, der höchstens 0,3 Bauern schlechter ist, zählt). Richtig gibt 10 XP; danach gelten die Puzzles wie bisher.

Jeden Tag gibt es eine **Tagesaufgabe** für 40 XP (ein ! finden, eine Partie gewinnen, 3 Puzzles, 10 Repertoire-Züge oder eine saubere Partie), für alle am selben Tag dieselbe. Nach jeder Partie gibt es mit 10 % Chance einen **Bonus-Track**: Die nächste Partie bringt doppelte XP, JBL sagt es erst zu Beginn dieser Partie an. Ab der vierten Partie am Tag gähnt JBL und schlägt Training vor. Jeder richtig gewusste Zug im Repertoire-Training bringt 2 XP.

Nach 5 Partien schätzt JBL eine **Spielstärke** aus den letzten 30 Ergebnissen gegen die Stufen (Leistungszahl nach Elo) und sagt eine neue Bestmarke an.

Der Code: `coachRewards.ts` (Verzierungen, Rahmen, Titel, Trophäen, Bonus-Track, Tagesaufgabe, Schätzung), `CoachShowcase.tsx` und `CoachMistakeTask.tsx`.

Seit 1.2.24 steht JBL auch auf anderen Seiten: `CoachTip` (in `src/components/coach/CoachTip.tsx`) zeigt die Figur (96px, winkt beim Auftauchen) mit einem kurzen Tipp `Coach.Tip.<ort>.<n>` und dem Knopf „Zum Coach“ (`useOpenCoach`: vorhandenen Coach-Tab zeigen oder neuen öffnen). Orte sind Repertoires, Insight, Datenbanken, Engines, Konten, Puzzles und Dateien (`COACH_TIP_PLACES` mit der Zahl der Tipps). `tipIndex` wählt pro Tag einen Tipp, das X merkt sich den Tag in `jbl-coach-tips-hidden` und blendet den Tipp dort für `COACH_TIP_PAUSE_DAYS` (7) Tage aus. Rahmen und Verlauf nutzen `--jbl-accent`.

### Coach in der Cloud und Geburtstag

Seit 1.2.4 gleicht der Cloud-Sync auch den Coach ab, im Dokument `users/{uid}/coach/state`. Jeder Rechner schreibt nur seine eigenen XP (`xpByDevice`), die Summe ist das Level; so gehen XP nie verloren, wenn auf zwei Rechnern gespielt wird. Trophäen, Verzierungen, Rahmen und Titel werden vereinigt, die Serie mit dem späteren letzten Tag gewinnt, und für Stärke, Sperre, eigenen Fehler, Outfit, Tagesaufgabe und Ergebnisse gilt die letzte Änderung. Ein Fehler beim Coach-Abgleich hält den übrigen Sync nicht auf.

Das **Coach-Profil** `coachProfiles/{uid}` trägt nur der Admin in der Firebase-Konsole ein (siehe `firebase/SETUP.md`): Geburtstag (`MM-TT`), persönliche Easter Eggs (`eggs`), Name und Rivale. Die App liest es beim Sync und merkt es sich lokal.

**Geburtstag:** Beim ersten Öffnen des Startbildschirms am Geburtstag kommt JBL mit Partyhütchen und Torte. Ein Klick auf die Torte pustet die Kerzen aus: 250 XP und das Partyhütchen zum Behalten. Den ganzen Tag trägt JBL das Hütchen, Partien bringen doppelte XP, und nach einer Niederlage gibt es keine Pflichtaufgaben. War die App am Geburtstag nicht offen, gibt es bis zu 3 Tage später ein „Nachträglich alles Gute!“. Der Code: `coachSync.ts`, `coachProfile.ts`, `coachBirthdayState.ts`, `CoachBirthday.tsx` und `src/utils/cloud/coachCloud.ts`.

### Gedächtnis und Training

Seit 1.2.5 führt JBL ein verborgenes **Tagebuch** über die Partien gegen ihn: die ersten 30 Halbzüge der letzten 200 Partien, wer welchen Zug gespielt hat und welche eigenen Züge schlecht waren. Schlüssel ist die Stellung, nicht der Zugweg. Das Tagebuch bleibt auf dem Rechner und geht nicht in die Cloud.

- **Steuern:** In jeder zweiten Partie steuert JBL heimlich in Linien, in denen du früher mit ? oder ?? danebengegriffen hast. Weichst du ab, rechnet wieder Stockfish.
- **Abwechslung:** Spielst du dreimal hintereinander dieselbe Eröffnung, sagt JBL es an und probiert etwas anderes.
- **Eröffnungs-Sparring:** Ein Schalter beim Partiestart. JBL spielt die Gegnerzüge aus deinem Hauptrepertoire (sonst dem größten eigenen), gewichtet nach der Zahl der Linien. Verlässt du dein Repertoire, sagt JBL, was dort steht.
- **Nach der Partie:** JBL zeigt, wo die Partie dein Repertoire verlassen hat, und bietet an, die Linie mit einem Klick ins Repertoire zu übernehmen.
- **Hinweise auf der Coach-Seite:** fehlendes Repertoire für eine Farbe, oder eine Stellung, die in mindestens zwei Partien vorkam und für die dein Repertoire keine Antwort hat.
- **Tagebuch lesen:** Ab Level 10 darf man nachschauen, was JBL über einen weiß: Bilanz, häufigste Eröffnungen und Problemstellen.

Technisch bekommt die Partie-Engine ein eigenes Zugbuch (`moveBook` in `GameConfig`), das vor dem Polyglot-Buch gefragt wird. Der Code: `coachDiary.ts`, `coachPlan.ts`, `CoachHints.tsx` und `src-tauri/src/game.rs`.

### Angriffsmodus und Easter Eggs

Seit 1.2.6 gibt es ab Level 5 den **Angriffsmodus**: ein Schalter beim Partiestart, dann spielt Patricia statt Stockfish, mit mehr Opfern und Gambits. Die Stärke stellt JBL über Patricias `Skill_Level` ein (Stufe 1 bis 20, ca. 500 bis 3000 Elo). Ist Patricia nicht eingerichtet, bleibt der Schalter aus. Siege gegen Patricia werden gezählt.

**Für alle:**

- **Hasenohren:** Etwa bei jedem 50. Öffnen der Coach-Seite schauen hinter JBL zwei Hasenohren hervor. Wer sie in 3 Sekunden anklickt, sieht Patricia: erst süß, dann die Reißzähne. JBL erschrickt. Belohnung: die Verzierung „Hasenohren“.
- **Bass schlägt Hase:** Sieg im Angriffsmodus mit einem !!: Bass-Drop, ein Hase fliegt über den Bildschirm, Trophäe.
- **Hasenjäger:** 10 Siege im Angriffsmodus: Trophäe, Titel und Karottenrahmen.
- Gewinnende Unterverwandlung in einen Springer, en passant (Salto), Matt mit dem König (geheimer Titel „Königswanderer“) und am 1. April 1.e4 e5 2.Ke2, wenn JBL Weiß hat.

**Persönlich** (über `eggs` im Coach-Profil):

- **Aaron:** Bei einem !! kommt sein Hund und schaut für den Rest der Partie zu. Eine Partie aus dem Repertoire fehlerfrei bis zum eigenen Matt bringt Titel und Rahmen „OberBoss“. Wer ein Matt in 1 übersieht, bekommt einen Strafzettel und 5 Matt-in-1-Aufgaben statt 3 (die Puzzles öffnen dann mit dem Thema Matt in 1).
- **Ben:** Bei einem !! (immer ein Opfer) rollt höchstens einmal am Tag die Lambrusco-Schubkarre herein: +10 % XP auf die Partie.

Der Code: `coachEggs.ts`, `CoachEggArt.tsx`, `PatriciaPeek.tsx` und `CoachEggs.module.css`.

### Boss-Challenge und Duell

Seit 1.2.7 fordert ab Level 5 manchmal **der Boss** heraus: nach einem Sieg mit 10 % Chance, höchstens einmal pro Woche, nie für Admins. Die Karte sagt dann „Der Boss fordert dich heraus!“, und die nächste Partie ist Pflicht. Statt JBL spielt „Jannick“: erst seine Repertoire-Züge, dann Züge aus seinen Chess.com-Partien (häufige öfter), sonst Stockfish mit ca. 1800. Gesucht wird nach Stellung, auch nach Zugumstellung. Ein Sieg bringt dreifache XP, eine eigene Zeile auf dem Kassenzettel und die Trophäe „Boss besiegt“; bei einer Niederlage gilt die normale Sperre. Das Boss-Buch baut der Admin in der Admin-Übersicht (siehe `firebase/SETUP.md`).

**Duell Aaron gegen Ben:** Wer im Coach-Profil einen Rivalen hat, sieht auf der Coach-Karte einen zweiten Balken mit dessen Level, und JBL sagt, wenn einer überholt hat. Auf der Coach-Seite kann man den Rivalen herausfordern; die Züge laufen über Firebase, live oder wie Fernschach. Der Sieger trägt den Titel „Duell-Champion“, bis der andere eine Partie gewinnt, und bekommt den Duell-Rahmen. Remis ändert nichts.

Der Code: `coachBoss.ts`, `coachBossBuild.ts`, `BossBookAdmin.tsx`, `coachDuelState.ts`, `CoachDuel.tsx` und `src/utils/cloud/duelCloud.ts`.

### Einführung und Lernpfad

Seit 1.2.8 begrüßt der Coach beim ersten Anmelden mit einer **Einführung** in fünf Schritten: Hallo, „Wie stark bist du?“ (vier Knöpfe), das eigene Lichess- oder Chess.com-Konto (überspringbar), der Weg (Partien laden, Repertoire bauen, mit JBL wiederholen und spielen) und zum Schluss ein Hinweis auf die Coach-Karte und das Fragezeichen. Ab Schritt 2 lässt sie sich mit „Später“ verschieben; die Coach-Karte erinnert dann einmal daran, und im Fragezeichen-Menü steht jederzeit „Coach-Einführung“. „Gesehen“ wird mit dem Coach-Stand am Konto gespeichert, auf dem zweiten Rechner kommt sie nicht noch einmal.

Die Antwort auf „Wie stark bist du?“ setzt die Stärke von JBL und den Einstieg in den **Lernpfad** auf der Coach-Seite: vier Pfade mit je drei Lektionen.

| Pfad                     | Einstieg bei                  | Lektionen                                             |
| ------------------------ | ----------------------------- | ----------------------------------------------------- |
| 1. Das Spiel             | „Ich lerne gerade die Regeln“ | Schach und Matt, Matt mit der Dame, Matt mit dem Turm |
| 2. Motive und Prinzipien | „Ich kenne die Regeln“        | Hängende Figuren, Figurenwerte, König in Sicherheit   |
| 3. Taktik                | „Ich spiele regelmäßig“       | Gabel, Fesselung, Grundreihenmatt                     |
| 4. Fortgeschritten       | „Ich spiele im Verein“        | Spieß, Abzugsschach, Ersticktes Matt                  |

Offen sind die erste Lektion des Einstiegspfads und alles davor; jedes Coach-Level schaltet eine weitere frei. Eine Lektion hat ein paar Sätze vom Coach, ein Beispiel mit Pfeilen und drei Aufgaben am Brett („Zeig's mir“ hilft nach einem Fehlversuch). Wer fertig ist, bekommt 150 XP und ein Abzeichen, beim Wiederholen gibt es keine XP mehr. Eine neu freigeschaltete Lektion meldet die Coach-Karte direkt nach der Sperre. Die Tests in `coachLessons.test.ts` prüfen jede Aufgabe: Matt ist Matt, eine Gabel greift zwei Figuren an, eine Fesselung fesselt.

Seit 1.2.68 hat der Lernpfad 16 Reihen und 48 Lektionen. Die vier neuen Reihen lehren weitere Taktik-Motive aus den Lichess-Puzzle-Themen und öffnen sich wie alle weiteren Reihen eine Lektion pro Level (Lektion 37 ab Level 34):

| Reihe                    | Lektionen                                  |
| ------------------------ | ------------------------------------------ |
| 13. Störmanöver          | Ablenkung, Zwischenzug, Verstellung        |
| 14. Linien und Batterien | Räumung, Röntgenangriff, Aljechins Kanone  |
| 15. Endspiel-Taktik      | Umwandlung, Zugzwang, Gefangene Figur      |
| 16. Mattbilder II        | Hakenmatt, Schwalbenschwanzmatt, Opernmatt |

Die Stellungen stammen aus der Puzzle-Auswahl (`puzzles/puzzle-auswahl.csv.zst`, Lichess-Puzzles unter CC0), die Puzzle-Nummer steht im Code an jeder Aufgabe. Aufgabe ist die Stellung nach dem ersten Zug des Puzzles, Lösung der zweite Zug. Geprüft mit Stockfish 17.1 (Tiefe 22, MultiPV 2): die Lösung ist der beste Zug und gewinnt mindestens drei Bauern, der zweitbeste Zug liegt höchstens bei +1,2 und drei Bauern dahinter; bei Matt führt kein anderer Zug zum Matt. Bei den Mattbildern gibt es in jeder Stellung genau ein Matt. Aljechins Kanone (Dame hinter zwei Türmen auf einer Linie) ist kein Lichess-Thema: Das Beispiel ist Aljechin gegen Nimzowitsch, San Remo 1930, vor 26. Dc1, die drei Aufgaben sind eigene Stellungen, in denen die Kanone der beste Zug ist oder höchstens 0,1 dahinter (Tiefe 24) und kein anderer Zug sie aufbaut. Der Test prüft das Motiv im Brett: Zwischenzug ist Schach oder Schlag, Zugzwang ein ruhiger Zug, bei der Umwandlung wandelt man in der Folge selbst um, die Kanone steht nur nach der Lösung, Hakenmatt (Turm neben dem König, vom Springer gedeckt, der vom Bauern gedeckt ist), Schwalbenschwanz (Dame schräg neben dem König) und Opernmatt (Turm auf der Grundreihe, vom Läufer gedeckt). Die Folgezüge für einzelne Lektionen rechnet `ONLY=id1,id2 node scripts/coach-lesson-lines.mjs` neu, die übrigen bleiben unverändert.

Seit 1.2.72 sind es 23 Reihen und 69 Lektionen. Die sieben neuen Reihen decken die übrigen Lichess-Puzzle-Themen ab und dazu die Windmühle; sie öffnen sich weiter eine Lektion pro Level (Lektion 49 ab Level 46, die letzte ab Level 66, darum geht das Admin-Level jetzt bis 70):

| Reihe                        | Lektionen                                                 |
| ---------------------------- | --------------------------------------------------------- |
| 17. Königsangriff            | Angriff auf f7, Offener König, Opfer vor dem König        |
| 18. Windmühle und Sonderzüge | Die Windmühle, En passant, Unterverwandlung II            |
| 19. Weitsicht                | Der vorgerückte Bauer, Der Verteidigungszug, Matt in drei |
| 20. Mattbilder III           | Matt mit zwei Läufern, Matt in der Box, Vukovićs Matt     |
| 21. Mattbilder IV            | Matt in der Ecke, Morphys Matt, Pillsburys Matt           |
| 22. Mattbilder V             | Balestra-Matt, Die blinden Schweine, Dreiecksmatt         |
| 23. Endspiel-Technik         | Turmendspiel, Leichtfigurenendspiel, Damenendspiel        |

Geprüft wie bei 1.2.68 (Puzzle-Auswahl, Stockfish 17.1, Tiefe 22, MultiPV 2). Abweichungen: Beim Verteidigungszug hält nur die Lösung die Stellung (Bewertung höchstens +3, der zweitbeste Zug mindestens drei Bauern schlechter). Bei den Mattbildern ist die Aufgabe die Stellung vor dem Mattzug des Puzzles, mit genau einem Matt; der Test prüft das Bild (zum Beispiel blinde Schweine: zwei eigene Türme auf der siebten Reihe; Box: Turm neben dem König, schräg von der Dame gedeckt). Die Windmühle ist kein Lichess-Thema: Beispiel ist Torre gegen Lasker, Moskau 1925 (vor 26. Txg7+), die Aufgaben sind Puzzles, in deren Folge man mindestens zweimal Abzugsschach gibt; das prüft der Test an der Folge, die dafür zehn Halbzüge lang ist. Weitere Prüfungen im Test: en passant schlägt schräg auf ein leeres Feld, der vorgerückte Bauer steht mindestens auf der fünften Reihe, das Opfer kann geschlagen werden, die Endspiele haben außer König und Bauern nur Türme, Leichtfiguren oder je eine Dame.

Der Code: `coachLessonsData.ts`, `CoachLessons.tsx`, `coachIntroState.ts` und `CoachIntro.tsx`.

### „Warum?“ und Töne

Seit 1.2.9 steht in der Partie gegen JBL unter der Sprechblase ein kleiner Knopf „Warum ?? für Qxf7?“. Erst ein Klick fragt die KI: Die App schickt die Fakten aus Stockfish (Stellung, dein Zug, bester Zug, die Folgevariante, Bewertung vorher und nachher aus deiner Sicht, erkannte Motive) und deine Lernstufe aus der Einführung an die Cloud Function `coachExplain`. Dort formuliert Claude Haiku 5.5 daraus 2 bis 4 Sätze im Ton des Coaches; selbst bewertet die KI nichts. Antworten werden gemerkt (Stellung, Zug, Lernstufe, Sprache), pro Spieler gibt es höchstens 20 neue am Tag. Einrichtung: `firebase/SETUP.md`.

Dazu spielt JBL **leise Töne**: ein Dur-Arpeggio bei !!, zwei Töne nach oben bei !, ein Misston bei ?, ein schräger tiefer Akkord bei ??, eine kleine Fanfare beim Sieg und eine traurige Posaune bei einer Niederlage. Die Töne entstehen im Programm, ohne Tondateien, mit einem Viertel der eingestellten Lautstärke. Abschalten: **Einstellungen → Ton und Erinnerung → Coach-Töne**.

Der Code: `coachExplain.ts`, `CoachWhy.tsx`, `coachSound.ts` und `firebase/functions/src/explain.ts`.

Der Code liegt in `src/components/coach/`: `CoachFigure.tsx` (SVG und Animationen), `CoachCard.tsx` (Karte), `CoachPage.tsx` (Coach-Seite), `useCoach.ts` (Aufgaben und Aktionen) und `coachState.ts` (Stärkestufen, XP-Kurve, Titel, Tagesaufgaben).

### Eröffnung lernen (ab 1.2.56)

Auf der Coach-Seite steht unter „Als Nächstes“ die Karte **Eröffnung lernen**. Sie öffnet ein eigenes Fenster in drei Schritten:

1. **Eröffnung:** Suche in den rund 3.600 benannten Eröffnungen und Varianten der Lichess-Liste (`src-tauri/data/*.tsv`, dieselbe Liste wie für die Eröffnungsnamen im Programm). Gesucht wird nach allen Wörtern, ohne Akzente, auch mit deutschen Namen („sizilianisch najdorf“, „londoner“, „königsgambit“). Ohne Suche stehen die angefangenen und beliebte Eröffnungen da.
2. **Farbe und Referenz:** Vorgeschlagen ist die Farbe, die den letzten Zug der Eröffnung macht (Stafford: Schwarz, London: Weiß). Das Repertoire ist neu (Name der Variante) oder ein vorhandenes dieser Farbe; die Hauptlinie der Eröffnung kommt gleich hinein. Als Referenz gibt es:
   - **Von JBL empfohlene Spieler** (`coachOpeningPlayers.ts`): Lichess-Konten, die die Eröffnung nachweislich spielen, siehe unten.
   - **Anderer Lichess-Spieler:** Die App prüft, ob es das Konto gibt, lädt seine letzten 2.000 Partien in dieser Farbe als Datenbank „Referenz Name Schwarz/Weiss“ und sagt, in wie vielen davon die Eröffnung vorkam. Danach geht alles ohne Internet, und die Datenbank steht auch unter Datenbanken.
   - **Eigene Datenbank oder PGN-Datei:** jede Datenbank, oder eine PGN-Datei, die dafür importiert wird.
   - **Meisterpartien** und **alle Lichess-Partien** (brauchen ein verbundenes Lichess-Konto, wie Lichess Top 3).
3. **Aufbauen:** Das Brett aus dem Linien-Assistenten, dazu die Tafel der Referenz (ihre häufigsten Züge in der Stellung, mit Anteil, Partien und Ergebnis aus deiner Sicht; ein Klick spielt den Zug) und das **Eröffnungsbuch**: Hauptlinie und die benannten Fortsetzungen der Eröffnung aus der Liste. JBL sagt dazu, was die Referenz hier spielt bzw. was gegen sie kam. Wie im Linien-Assistenten wird nur ausprobiert; erst „In … übernehmen“ schreibt die Linie ins Repertoire. Wo man zuletzt war, bleibt gespeichert.

Die gewählte Eröffnung steht oben rechts auf der Coach-Seite und im Fenster („Stafford Gambit · Schwarz · EricRosen“); ein Klick darauf öffnet das Aufbauen. Gespeichert in `jbl-coach-opening-studies` (die letzten 12, die aktive zuerst).

**Empfohlene Spieler:** Die KI rät Lichess-Namen nur ungenau. Deshalb ist die Liste mit echten Daten gebaut: Für 43 starke und bekannte Lichess-Spieler (Stand Dezember 2026) wurden ihre letzten bis zu 400 Partien je Farbe (Bullet bis Klassisch) mit Eröffnungsnamen geladen und gezählt. Ein Spieler steht bei einer Eröffnung (141 Einträge), wenn er sie in genug dieser Partien gespielt hat (Eröffnung mindestens 20-mal und 10 %, Variante mindestens 8-mal und 3 %, Wertung ab 2000); angezeigt wird „in n der letzten m Partien“. Große Eröffnungen bekommen bis zu drei Spieler, kleine Varianten einen. Gesucht wird der genaueste Eintrag: „Sicilian Defense“ gilt auch für die Najdorf, wenn es für sie nichts Eigenes gibt. Für Eröffnungen ohne Eintrag gibt man selbst einen Namen ein; die Prüfung beim Laden zeigt dann, ob er passt.

Der Code: `coachOpenings.ts` (Liste, Suche, Lernprojekt), `coachOpeningReference.ts` (Referenzzüge, Spieler laden und prüfen), `coachOpeningPlayers.ts` (empfohlene Spieler), `CoachOpeningStudy.tsx` (Fenster, Karte, Abzeichen). `TryStep` im Linien-Assistenten nimmt dafür einen eigenen Text von JBL und Tafeln über den Werkzeugen.

### Wochenrückblick und Abend-Erinnerung (ab 1.2.66)

**Wochenrückblick:** Öffnest du den Coach zum ersten Mal in einer neuen Woche (meist am Montag) und hast letzte Woche etwas gemacht, steht oben auf der Coach-Seite eine Karte mit drei Schritten, einer nach dem anderen:

1. **Das lief gut:** das Erste, was zutrifft: Ziel der letzten Woche geschafft, Siege gegen JBL, Partien ohne ??, viele ! und !!, 5 oder mehr Übungstage, Puzzles, Repertoire-Züge, Lektionen, gelöste eigene Fehler. Sonst: „Du warst an n Tagen da.“
2. **Das üben wir:** im Schnitt ein ?? pro Partie oder mehr → Puzzles; mindestens zwei ? oder ?? in den ersten 16 Halbzügen (aus JBLs Tagebuch) → Repertoire; unter 60 % richtige Puzzles; weniger als 10 Repertoire-Züge; keine Partie; keine Puzzles; sonst eine Stufe höher. Ein Knopf startet gleich die passende Übung.
3. **Dein Ziel:** an einem Tag mehr üben als letzte Woche (mindestens 2, höchstens 7). Im nächsten Rückblick prüft JBL, ob es geklappt hat.

Das Kreuz oder „Los geht's“ schließt die Karte bis zur nächsten Woche. Gezählt wird im **Wochenbuch** (`jbl-coach-weeks`, die letzten 6 Wochen): Übungstage, Partien mit Ergebnis, ??, ! und !!, saubere Partien, Repertoire-Züge, Puzzles, Lektionen, gelöste eigene Fehler. Wochenbuch und gezeigter Rückblick (`jbl-coach-week-seen`) gleichen sich über die Cloud ab (letzte Änderung gewinnt). Die Texte entstehen im Programm, ohne KI.

**Abend-Erinnerung:** **Einstellungen → Ton und Erinnerung → Abend-Erinnerung** (Standard: aus). Ab der gewählten Uhrzeit (16 bis 22 Uhr, Standard 19 Uhr) schickt JBL höchstens einmal am Tag eine Mitteilung des Systems, wenn du heute noch nichts im Coach gemacht hast; läuft eine Serie, nennt er sie. Das klappt nur, solange JBLBase offen ist, auch minimiert. Beim Einschalten fragt das System einmal nach dem Recht für Mitteilungen; „Testen“ schickt sofort eine. Geprüft wird jede Minute, die erste Prüfung eine Minute nach dem Start (damit der Cloud-Abgleich die Serie von anderen Rechnern schon geholt hat).

Der Code: `coachWeek.ts` (Rückblick), `CoachWeekReview.tsx` (Karte), das Wochenbuch in `coachProgress.ts`, `coachReminder.ts`, `useCoachReminder.ts` und `CoachReminderSettings.tsx`. Mitteilungen über `tauri-plugin-notification`.

## Pfeile und Kreise löschen (ab 1.2.38)

Ein einfacher Rechtsklick aufs Brett, ohne zu ziehen, entfernt alle gezeichneten Pfeile und Kreise. Das gilt für jedes Brett der App, weil es zentral in `src/chessground/Chessground.tsx` sitzt: ein `mouseup`-Listener im Capture am `window` läuft vor dem von Chessground, bricht das Zeichnen ab, leert die Formen (`api.setShapes([])`) und ruft `drawable.onChange([])`, damit Bretter mit eigener Speicherung (Analyse, Puzzles) die Formen am Zug ebenfalls leeren. Ein Rechtsklick mit Ziehen malt weiter einen Pfeil. Kreise gibt es mit Umschalt + Klick (grün) oder Rechtsklick mit Umschalt, Alt oder Strg (andere Farben). Abschalten lässt es sich unter Einstellungen > Brett > Pfeile („Rechtsklick löscht Zeichnungen“, `rightClickClearsDrawingsAtom`), dann malt ein Rechtsklick wieder einen Kreis.

## Brettgröße ändern (ab 1.2.61)

Unten rechts an jedem großen Brett sitzt ein kleiner Griff (beim Darüberfahren deutlich sichtbar). Ziehen nach außen macht das Brett größer, nach innen kleiner; beim Ziehen steht die Größe in Prozent daneben. Doppelklick auf den Griff setzt das Brett auf die normale Größe zurück. Mit der Tastatur: Griff mit Tab wählen, Pfeiltasten oder +/− ändern um 5 %, Pos1 oder 0 setzt zurück. Die Größe wird pro Fenster gespeichert und bleibt nach einem Neustart erhalten (`localStorage` „board-scales“, ein Faktor pro Fenster, kein Pixelwert).

| Fenster                                                                  | Bereich                                               |
| ------------------------------------------------------------------------ | ----------------------------------------------------- |
| Analyse, Repertoire, Partie spielen (ein gemeinsamer Wert)               | 40 % bis 100 % des Platzes                            |
| Puzzles, Motiv-Trainer, Partievorschau in Datenbank und Dateien          | 40 % bis 100 % des Platzes                            |
| Coach: Lektionen und Erklärfenster, Neue Linie und Duell, Fehler-Aufgabe | 40 % bis 200 %, höchstens so groß wie das App-Fenster |
| Rivalität: Brett und Wochen-Challenge                                    | 40 % bis 200 %, höchstens so groß wie das App-Fenster |

Die Vorschau im Repertoire-Baum hatte schon vorher einen eigenen Griff (oben links) und bleibt so. Kleine Hilfsbretter (Zug-Vorschau beim Überfahren einer Engine-Linie, Vorlage im Motiv-Trainer, Stellungssuche) haben keinen Griff.

Der Code: `src/state/boardSize.ts` (gespeicherte Faktoren) und `src/components/boards/BoardResize.tsx` (`BoardResizeHandle` für Bretter, die den Platz füllen, `ScalableBoardBox` für Bretter mit fester Grundgröße).

## Engines einrichten

Seit 1.1.12 bringt der Installer **Stockfish 19** und **Patricia 5.1** mit
(Windows x64 und macOS Apple Silicon). Beim ersten Start kopiert die App sie in
den Engines-Ordner (Unterordner `bundled/`, mit Lizenztexten) und legt sie
unter **Engines** an, mit Einstellungen passend zum Rechner: Stockfish bis zu
10 Threads (ein Kern bleibt frei) und bis zu 4 GB Hash (höchstens ein Viertel
des Arbeitsspeichers), Patricia 2 Threads und bis zu 1 GB. Wer schon eine
eigene Stockfish- oder Patricia-Engine eingebunden hat, behält sie, die
mitgelieferte kommt dann nicht dazu. Eine gelöschte mitgelieferte Engine
kommt nicht wieder. Mit einer neuen Version zeigt die angelegte Engine
automatisch auf das neue Programm, die Einstellungen bleiben.

Von Hand einrichten (andere Version, andere Systeme) geht weiterhin so:

### Stockfish

1. Download: <https://stockfishchess.org/download/>
   - Windows mit Ryzen 3600: Version **„AVX2“** nehmen
     (der Ryzen 3600 kann BMI2, auf Zen 2 ist AVX2 aber meist schneller).
2. Entpacken, z. B. nach `C:\Engines\Stockfish\`.
3. In JBLBase: **Engines → Hinzufügen → Lokal** und die `.exe` auswählen.
4. Empfohlene Optionen (in der Engine-Box über das Zahnrad):
   - `Threads`: **10** (lässt 2 Threads für Oberfläche und zweite Engine frei)
   - `Hash`: **4096** MB (bei 32 GB RAM unbedenklich)
   - `MultiPV`: nach Geschmack 1–3

### Patricia (aggressive Engine)

Patricia ist eine Open-Source-Engine (MIT-Lizenz) von Adam Kulju, gebaut auf
möglichst aggressives, opferfreudiges Spiel.

1. Download: <https://github.com/Adam-Kulju/Patricia/releases>, die neueste
   Windows-`.exe`.
2. Wie oben als lokale Engine hinzufügen.
3. Optionen: `Threads` 2, `Hash` 1024 MB.

**macOS (Apple Silicon):** Patricia bietet selbst keinen Mac-Download an.
Unser Workflow „Build Patricia (macOS)“ kompiliert den unveränderten
Quellcode. Unter **Actions → Build Patricia (macOS) → letzter Lauf →
Artifacts** die ZIP-Datei laden, entpacken und einmal im Terminal ausführen:

```bash
xattr -dr com.apple.quarantine ~/Downloads/patricia-5.1-macos-arm64
chmod +x ~/Downloads/patricia-5.1-macos-arm64
```

Danach am besten in einen festen Ordner verschieben (z. B. `~/Engines/`) und
in JBLBase über **Engines → Engine hinzufügen → Lokal** auswählen.

Beide gleichzeitig: In der Analyse beide Engines aktivieren. Jede bekommt
ihre eigene Box mit Linien und Bewertung. Der Ryzen 3600 hat 12 Threads,
deshalb zusammen nicht mehr als etwa 12 Threads vergeben.

Die GTX 1080 hilft hier nicht: Stockfish und Patricia rechnen auf der CPU.

## Trainingsfortschritt

Der Fortschritt beim Training (FSRS-Karten und alle Wiederholungen) liegt in
`training.sqlite3` im App-Datenordner, neben dem Positionsspeicher.

- Jedes Repertoire bekommt beim ersten Training eine feste ID in seiner
  `.info`-Datei. Der Fortschritt hängt an dieser ID, nicht am Dateipfad. Er
  übersteht deshalb Umbenennen und Verschieben.
- Eine Karte gehört zu einer Stellung (FEN ohne Zugzähler). Dieselbe
  Stellung über eine andere Zugfolge ist dieselbe Karte.
- Wiederholungen werden nur angehängt, nie geändert. „Zurücksetzen“ setzt
  die Karten neu auf, das Protokoll bleibt.
- Beim ersten Öffnen nach dem Update wird der alte Fortschritt aus dem
  Browser-Speicher übernommen. Eine Kopie bleibt dort unter
  `deck-backup-…` liegen.

## Motiv-Trainer: Reversing Mate (ab 1.2.36)

Eigener Tab „Motiv-Trainer“, die Karte auf dem Startbildschirm erscheint nur für Konten mit dem Recht `motifTrainer` (Rechteverwaltung im Admin-Fenster) und für Admins. Geprüft wird mit `canUseMotifTrainer` in `src/components/motifs/motifStore.ts`; die Seite selbst zeigt ohne Recht nur einen Hinweis.

**Format (PGN, eine Datei je Kapitel, mehrere Dateien auf einmal).** Jede Aufgabe ist eine Partie mit `[FEN]`; eine Partie ohne FEN ist der Kapiteltext (nur die Kommentare, Varianten darin fallen weg). Der Kapitelname kommt aus dem Dateinamen (`08_9._RMate__Easy_1.pgn` → „RMate: Easy 1“). Zwei Schemata:

- Kurs-Export mit nummerierten Mattbildern: `[Event "017A Name vs. Name (2018)"]` ist das Matt in 1, `017B` dieselbe Stellung von weiter vorn. Eine Partie direkt nach `nnnA`, deren Einleitung mit „F“ endet (oder dieselben Spielernamen trägt), ist die längere Fassung mit Weiterführungen und wird Schritt B dieses Mattbilds.
- `[Event "4. Example 1 - Variation A"]` (auch „Ejemplo/Variante“, „Beispiel“): A, B, C … sind die Schritte zurück.

Andere Partien mit FEN (z. B. „Example 01: Non-Forcing Sacrifice“) sind je eine eigene Aufgabe. Dateien „Test A/B“ (wiederholen nur die Stellungen, die App hat eigene Testmodi), „Games“ und „References“ werden ausgelassen, die Meldung nach dem Import nennt ihre Zahl. Nebenvarianten an Zügen des Gegners, die wieder im Matt enden, werden Weiterführungen. Kommentare bleiben, Zeichenbefehle wie `[%cal]` fallen weg. Die Schwierigkeit kommt aus dem Kapitelnamen (elementary/easy/intermediate/challenging, auch deutsch und spanisch), sonst aus der Mattlänge, und lässt sich je Kapitel umstellen. Mit dem kompletten Reversing-Mate-Kurs (29 Dateien) ergibt das 13 Kapitel, 517 Mattbilder (500 nummerierte mit A und B, 15 Lernbeispiele, 2 aus der Einführung) und 75 Weiterführungen. Mit „Kapitel hinzufügen“ kommen nur Kapitel dazu, die die Sammlung noch nicht hat (gleicher Kapitelname); wählst du dieselbe Datei noch einmal, bleibt das vorhandene Kapitel samt Fortschritt, die Meldung sagt, wie viele schon da waren (ab 1.2.39).

**Brett.** Ab 1.2.40 richtet sich das Brett beim Lösen nach der Größe des Tabs (`motifBoardSize` in `MotifTrainerPage.tsx`): so groß, wie Breite (abzüglich der 380 px breiten Spalte) und Höhe (abzüglich Zurück-Zeile und Fortschritt) es erlauben, mindestens 280 px. Wird das Brett neben der Spalte kleiner als 380 px, rutscht die Spalte darunter und das Brett nimmt die volle Breite. Die Auswahlseite bleibt auf 1150 px begrenzt.

**Speicher.** Die importierten Sammlungen liegen nur lokal in `motif_trainer.json` im App-Datenordner (gekaufte Kursinhalte gehören nicht in die Cloud), der Fortschritt je Aufgabe in `jbl-motif-progress`. Ab 1.2.39 geht der Fortschritt (nur er) über die Cloud: `users/{uid}/motif/progress` hält je Aufgabe einen Fingerabdruck aus Stellung und Zügen mit richtig/falsch und dem Zeitpunkt des letzten Versuchs, keine Stellungen oder Texte. Importierst du dieselben Dateien auf einem anderen Gerät, findet die App dort den Fortschritt wieder; je Aufgabe gewinnt der neuere Stand. Das läuft mit dem übrigen Cloud-Sync und nur mit dem Recht `motifTrainer`.

**Modi.** Reversing (Lernen): je Mattbild A, dann B … mit der Matt-in-1-Stellung als zuschaltbarer Hilfe (ab 1.2.42 bei Elementary und Easy anfangs offen, ab Intermediate zugeklappt), danach die Weiterführungen. Test Matt in 1 und Test Matt in 2+: gemischt, ohne Titel und Hilfe. Im Lernmodus geht es ab 1.2.43 dort weiter, wo man aufgehört hat: Der Knopf heißt dann „Weiter bei Aufgabe n“ und springt zur ersten Aufgabe der Auswahl ohne Eintrag im Fortschritt (`resumeIndex`), „Von vorn“ beginnt bei der ersten; sind alle schon versucht, geht es von vorn los. Die Testmodi (gemischt) und „Nur Fehler“ beginnen immer vorn. „Nur Fehler wiederholen“ nimmt die Aufgaben, deren letzter Versuch falsch war (Fehler, Tipp oder Lösung gezeigt). Beim letzten Zug zählt jedes Matt, sonst der Zug der Hauptlinie; der Gegner zieht von selbst.

**Hinweis erst nach Fehlzug.** Ab 1.2.41 ist der Knopf „Tipp“ im Motiv-Trainer (`mistakes === 0`) und „Hinweis erhalten“ bei Puzzles und Blind-Puzzles (`completion !== "incorrect"` in `Puzzles.tsx`) gesperrt, bis die Aufgabe einmal falsch gezogen wurde (bei Puzzles auch nach gezeigter Lösung). Der gesperrte Knopf hat keinen Tooltip, verrät also nichts.

## Cloud (im Aufbau)

Der Sync über Firebase liegt im Ordner `firebase/`: Sicherheitsregeln,
Kostenbremse und Rollen. Beschreibung in `firebase/README.md`, die Schritte
in der Konsole in `firebase/SETUP.md`. Ohne Anmeldung ändert sich an der App
nichts.

### Rollen und Einzelrechte (ab 1.2.35)

Drei Stufen: **Nutzer**, **Nutzer mit Rechten** und **Admin**. Admins vergeben
die Rechte in der App unter Einstellungen → Admin → **Konten und Rechte**: Die
Liste zeigt alle Konten der Cloud (Name, E-Mail oder Lichess, Freigabe,
zuletzt aktiv) mit einem Schalter je Recht und einem für die Admin-Rolle.

Ab 1.2.49 ist das Fenster eine schmale Liste ohne Querscrollen: oben Zahlen
(Konten, aktiv in 30 Tagen, nicht freigegeben, gesperrt), Suche (auch nach
Lichess- und Chess.com-Namen) und Filter. Jede Zeile zeigt Stufe, Zustand,
verknüpfte Namen, Coach-Level und wann das Konto zuletzt aktiv war. Ein Klick
öffnet rechts die Details:

- **Konto:** E-Mail und ob bestätigt, Anmeldung über E-Mail oder Lichess,
  Registrierung, letzte Aktivität, mit welcher App-Version das Konto den
  Bedingungen zugestimmt hat, ID zum Kopieren.
- **Verknüpfte Konten:** Lichess und Chess.com aus dem Profil, als Link.
- **JBL Coach:** Level, Titel, XP, Serie, zuletzt im Coach.
- **Nutzung der letzten 30 Tage:** Tage aktiv, Lesen/Schreiben in der Cloud,
  Anzahl Repertoires und Trainingskarten, Geräte mit Betriebssystem,
  App-Version und letztem Tag. Version und System schreibt die App ab 1.2.49
  ins Nutzungsdokument; ältere Versionen zeigen „Version unbekannt“.
- **Rechte** mit Beschreibung, **Freigabe** (auf die Freigabeliste
  `config/access` setzen oder herunternehmen; E-Mail-Konten erst nach
  Bestätigung).
- **Sperren** (meldet das Konto überall ab, Daten bleiben) und **Konto
  löschen** (alle Cloud-Daten, wie „Konto löschen“ in der App; Bestätigung
  durch Eintippen von „löschen“). Admins und das eigene Konto lassen sich
  nicht sperren oder löschen.

Die Daten liest die Function `adminListUsers` mit dem Admin SDK; die
Sicherheitsregeln bleiben dafür unverändert. Neue Functions:
`adminSetDisabled`, `adminSetAllowed`, `adminDeleteUser` (nur für Admins,
Code in `firebase/functions/src/adminUsers.ts`).

| Recht          | Was es erlaubt                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| `deepEvals`    | Bewertungen ohne Tiefengrenze 28 speichern (lokal und in der Cloud)                                             |
| `sharedEvals`  | In den gemeinsamen Positionsspeicher `evals` schreiben (bis 28, mit `deepEvals` tiefer)                         |
| `noLimits`     | Cloud-Sync pausiert nicht an den Tageslimits; ab 1.2.39 auch kein Tageslimit für Coach-Erklärungen und -Sprüche |
| `coachTest`    | Coach-Level mit − und + setzen, Partien lösen keinen Boss aus                                                   |
| `motifTrainer` | Motiv-Trainer (Reversing Mate)                                                                                  |
| `idols`        | Gambit-Ecke mit den Schach-Idolen (privat, ab 1.2.67)                                                           |

Ab 1.2.39 überschreibt ein Konto mit `sharedEvals` (kein Admin) im gemeinsamen Speicher keine tiefere Bewertung mehr: Vor dem Hochladen liest die App, was dort schon liegt, lässt flachere Ergebnisse weg und übernimmt stattdessen die tiefere Bewertung in den eigenen Speicher. Die Sicherheitsregeln prüfen dasselbe (`notShallower`): ersetzen darf nur ein bewiesenes Matt oder ein mindestens gleich tiefes Ergebnis, ein gespeichertes Matt nur ein anderes Matt. Das kostet je 30 hochgeladene Bewertungen einen Lesezugriff.

Admins haben jedes Recht. Die eigene Admin-Rolle kann man sich nicht nehmen.

- Gespeichert als Custom Claims im Firebase-Konto (`admin: true`,
  `perms: { deepEvals: true, … }`). Setzen darf sie nur die Function
  `adminSetPermissions`, und die nur für Aufrufer mit `admin: true`. Die Liste
  kommt von `adminListUsers` (ebenfalls nur für Admins). Code:
  `firebase/functions/src/roles.ts`.
- Die Sicherheitsregeln prüfen die Rechte im Token (`hasPerm` in
  `firebase/firestore.rules`), ein Konto kann sie sich also nicht selbst geben.
- `adminSetPermissions` schreibt zusätzlich `roles/{uid}` (nur lesbar, für die
  App gesperrt). Die App des Kontos hört darauf (`src/utils/cloud/rolesWatch.ts`)
  und erneuert ihr Token, sobald das Dokument neuer ist. Neue Rechte gelten so
  sofort, ohne Ab- und Anmelden.
- Im Code: `can(account, "deepEvals")` aus `src/utils/cloud/permissions.ts`
  oder der Hook `useCan("coachTest")` (`tutorialState.ts`). Ein neues Recht
  kommt in `PERMISSIONS` in `permissions.ts` und `roles.ts` und bekommt die
  Texte `Settings.Cloud.Perm.<name>` und `Settings.Cloud.Perm.<name>.Desc`.
- Im Profil (Einstellungen → JBLBase-Konto) zeigt das Abzeichen die Stufe, bei
  „Nutzer mit Rechten“ darunter die Rechte.

### Ein Profil pro Konto (ab 1.2.13)

Jedes Konto hat sein eigenes Profil auf dem Gerät. Zum Profil gehört alles, was dem Spieler gehört: die Einstellungen und Stände der App (localStorage, darunter Coach, zuletzt geöffnete Dateien, Ordner-Einstellungen), der Dateien-Ordner mit Repertoires, der Datenbanken-Ordner, Training, Statistik, Puzzle-Bewertung und Sicherungen. Gemeinsam für alle Konten bleiben die Engines, die Puzzle-Datenbanken, der Analyse-Speicher und Geräte-Einstellungen wie Fenstergröße.

- Der Stand von vor 1.2.13 ist das Profil `legacy` und bleibt, wo er ist (`Dokumente/JBLBase`, App-Datenordner). Er gehört dem Konto, das ihn übernimmt. War vor dem Update schon ein Konto angemeldet, fragt die App einmal: „Gehören die Daten auf diesem Gerät zu diesem Konto?“ Sonst übernimmt das erste Konto ihn ohne Frage.
- Jedes andere Konto bekommt `Dokumente/JBLBase Konten/<Konto-Id>` und `App-Daten/profiles/u-<Konto-Id>/`. Ohne Anmeldung (nachdem der alte Stand vergeben ist) gilt das Profil `guest`.
- Beim An- oder Abmelden mit einem anderen Konto speichert die App die Einstellungen des bisherigen Profils, lädt die des neuen und startet neu. Die Cloud gleicht erst ab, wenn das Profil zum Konto passt.
- Code: `src/utils/profile.ts`, `src-tauri/src/profile.rs`, die Frage in `ProfileClaim.tsx`.

### Sprache (ab 1.2.14)

Beim ersten Start fragt die App, bevor die Anmeldung erscheint: Systemsprache oder Englisch (ist das System schon Englisch, ist Deutsch die zweite Wahl). Die Systemsprache kommt vom Betriebssystem; gibt es sie in der App nicht, gilt Englisch. Die Sprache liegt im localStorage (`i18nextLng`) und damit im Profil des Kontos: ein neues Konto bekommt die Frage beim ersten Anmelden noch einmal, ein Konto mit schon gewählter Sprache nicht. Wer vor 1.2.14 schon eine Sprache hatte, wird nicht gefragt. Ändern unter Einstellungen → Erscheinungsbild → Sprache. Code: `src/utils/language.ts`, `LanguagePrompt.tsx`.

**JBLBase-Konto** (Einstellungen → JBLBase-Konto):

- Anmelden oder registrieren mit E-Mail und Passwort, mit Bestätigungsmail
  und „Passwort vergessen“.
- „Mit Lichess anmelden“ öffnet den normalen Lichess-Login im Browser. Die
  Cloud Function `lichessLogin` fragt Lichess, wem das Token gehört, und
  meldet die App als `lichess:<id>` an. Das Lichess-Token wird nicht
  gespeichert, und es wird kein Lichess-Konto in der Kontenliste angelegt.
- Chess.com hat keine Anmeldung für fremde Apps und wird nur mit dem
  Benutzernamen verknüpft (geprüft über die öffentliche Chess.com-API).
- Die Rolle (Nutzer oder Admin) wird angezeigt. Sie steuert die
  Tiefengrenze 28 beim Speichern; Matts werden immer gespeichert.
- Firebase wird erst geladen, wenn man sich auf diesem Gerät einmal
  angemeldet hat.

**Private Cloud (Freigabeliste):** Nur Konten in `config/access` (Felder
`emails` und `lichess`, kleingeschrieben) und Admins dürfen synchronisieren;
E-Mail-Konten erst nach Bestätigung der Adresse. Nicht freigeschaltete
Lichess-Konten werden gar nicht angelegt. Einrichten: `firebase/SETUP.md`.

**Nutzungsbedingungen und Datenschutz** (`src/legal/`):

- Vor dem Registrieren und vor „Mit Lichess anmelden“ erscheint ein Fenster
  mit einer Kurzfassung, den vollen Texten und drei Häkchen
  (Nutzungsbedingungen, Datenschutzerklärung, mindestens 16 Jahre). Erst
  danach wird das Konto angelegt.
- Die Zustimmung wird unter `users/{uid}/consents/<AGB-Version>_<Datenschutz-Version>`
  gespeichert (Fassung, Weg, App-Version, Serverzeit). Die Regeln erlauben nur
  Anlegen, kein Ändern.
- Ändert sich ein Text inhaltlich, die Version in `src/legal/legal.ts` erhöhen.
  Angemeldete Konten werden dann beim nächsten Start gefragt; bis zur
  Zustimmung wird nicht synchronisiert. Kann die Zustimmung nicht geprüft
  werden (offline, Regeln noch nicht veröffentlicht), läuft der Sync weiter.
- Die Texte stehen auch unter Einstellungen → Datenschutz und Profil & Konten.
- **Konto löschen** (Profil & Konten) ruft die Cloud Function `deleteAccount`
  auf: Sie löscht alles unter `users/{uid}` und das Firebase-Konto. Die
  Dateien auf dem Gerät bleiben.
- Die Telemetrie von En Croissant (PostHog) ist entfernt; die App schickt keine
  Nutzungsdaten mehr.

**Synchronisierung** (läuft nur angemeldet; beim Start, alle 5 Minuten,
kurz nach Änderungen und per Knopf):

- **Repertoires** werden als ganze Dateien abgeglichen
  (`src/utils/cloud/repertoireSync.ts`). Jedes Gerät merkt sich pro
  Repertoire den Stand nach dem letzten Abgleich. Nur hier geändert:
  hochladen. Nur dort geändert: herunterladen. Beides geändert: Die neuere
  Fassung gilt, die andere bleibt als Datei „… (Konflikt <Datum>)“ (Typ
  „Sonstiges“) liegen. Umbenennen und Verschieben wandern mit. Gelöschte
  Repertoires bekommen eine Löschmarke; auf den anderen Geräten wird die
  Datei in `*.pgn.deleted-<Zeit>` umbenannt, nicht gelöscht. Fehlen auf
  einmal die meisten Dateien (z. B. anderer Ordner), wird nichts gelöscht.
- Beim ersten Abgleich auf einem zweiten Gerät werden Repertoires mit
  gleichem Pfad im Dateien-Ordner verknüpft. Sie übernehmen die ID aus der
  Cloud, der lokale Trainingsfortschritt zieht mit.
- **Trainingsfortschritt** (`src/utils/cloud/trainingSync.ts`): Karten mit
  „letzte Änderung gewinnt“, Wiederholungen nur anhängen. Der lokale
  Speicher merkt sich, was noch hochgeladen werden muss (Schema 2 in
  `training.rs`).
- PGN-Dateien über 900 KB gehen gzip-komprimiert in die Cloud (Feld
  `pgnGz`, etwa ein Fünftel der Größe). Version 1.0.28 kennt das Feld nicht
  und überspringt solche Repertoires. Wird eine Datei auch komprimiert größer
  als 900 KB, wird sie nicht hochgeladen; die Einstellungsseite sagt dann,
  welche.
- Jeder Abgleich merkt sich Serverzeit und Dokument-ID des zuletzt gelesenen
  Dokuments und liest beim nächsten Mal genau danach weiter
  (`src/utils/cloud/cursor.ts`). Ein Lauf ohne Änderungen liest nichts.

## Bauen

Voraussetzungen: Node 22, pnpm, Rust (stable), unter Windows zusätzlich die
„Desktop development with C++“-Werkzeuge von Visual Studio und WebView2
(bei Windows 10/11 meist schon da).

```bash
pnpm install
pnpm prepare:aix-extension   # lädt eine Hilfsbibliothek für die Partiedatenbank
pnpm tauri build             # Installer landet in src-tauri/target/release/bundle
```

Zum Entwickeln: `pnpm dev`.

Tests des Positionsspeichers:

```bash
cd src-tauri
cargo test eval_cache
# mit echter Engine:
JBLBASE_TEST_ENGINE=/pfad/zu/stockfish cargo test -- --ignored engine_cache
```

## Releases und Updates

Neue Versionen entstehen so: Version in `package.json` und
`src-tauri/Cargo.toml` erhöhen, dann auf GitHub unter **Releases → Draft a new
release** ein Release mit neuem Tag (z. B. `v1.0.1`) veröffentlichen. Alternativ
unter **Actions → Release → Run workflow** den Tag eingeben, dann legt der
Workflow das Release selbst an (als Entwurf, veröffentlicht erst, wenn beide Builds fertig sind; so bleibt der Update-Check währenddessen intakt). Der Workflow „Release“ baut dann signierte Installer für Windows und macOS und
veröffentlicht sie unter Releases. Installierte Apps finden das Update über
**Einstellungen → Nach Updates suchen** (und prüfen beim Start automatisch).

Die Update-Pakete sind mit einem eigenen Schlüssel signiert. Der private
Schlüssel liegt als Secret `TAURI_SIGNING_PRIVATE_KEY` im Repo, sein Passwort
als `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Geht eins davon verloren, können installierte Apps keine Updates mehr annehmen.
Die Installer sind nicht von Apple bzw. Microsoft beglaubigt.

**Windows:** Beim ersten Start erscheint eine SmartScreen-Warnung. Klicke auf
„Weitere Informationen“ und dann auf „Trotzdem ausführen“.

**macOS:** Die App ist nur ad-hoc signiert, nicht von Apple notarisiert. Das
würde ein kostenpflichtiges Apple-Developer-Konto (99 $/Jahr) voraussetzen.
Beim ersten Start meldet macOS deshalb „JBLBase“ kann nicht geöffnet werden.
Klicke auf **Fertig** und gehe dann so vor:

1. JBLBase aus der `.dmg` in den Ordner **Programme** ziehen.
2. Einmal starten und die Meldung mit **Fertig** schließen.
3. **Systemeinstellungen → Datenschutz & Sicherheit** öffnen, ganz nach unten
   scrollen und bei „JBLBase wurde blockiert“ auf **Trotzdem öffnen** klicken.
   Danach mit dem Passwort bestätigen.

Alternativ geht es im Terminal mit einem Befehl:

```bash
xattr -dr com.apple.quarantine /Applications/JBLBase.app
```

Danach startet die App normal, auch bei allen weiteren Starts. Nach jedem
neuen Download einer neuen Version ist der Schritt einmal zu wiederholen.
(Der früher übliche Weg „Rechtsklick → Öffnen“ funktioniert seit macOS 15
nicht mehr.)

## Lichess-Puzzles

Im Puzzle-Tab unter **Datenbank hinzufügen** gibt es die Karte
„Lichess-Puzzles (offiziell)“. Sie lädt
<https://database.lichess.org/lichess_db_puzzle.csv.zst> (über 5 Mio. Aufgaben,
CC0) und baut daraus lokal die Datei `Lichess Puzzles.duckdb` im
Puzzle-Ordner. Wer die Datei schon hat, nimmt „Aus Datei importieren“
(`.csv.zst` oder entpackte `.csv`). Ein erneuter Import ersetzt die alte
Fassung, Lichess aktualisiert die Datei monatlich.

## Puzzle-Streak und Puzzle-Elo

Im Puzzle-Tab schaltest du oben zwischen **Training** und **Streak** um.

- **Streak:** Die erste Aufgabe liegt 400 Punkte unter deiner Puzzle-Elo
  (mindestens 600), jede gelöste Aufgabe macht die nächste um 50 Punkte
  schwerer. Ein falscher Zug, ein Hinweis oder das Anzeigen der Lösung beendet
  die Streak, die Schwierigkeit fällt auf den Startwert zurück. Die
  Wertungsspanne und „Steigernd“ sind in der Streak ohne Wirkung. Hat die
  Datenbank bei der Zielwertung keine Aufgabe (kleine eigene Datenbanken), wird
  die nächstliegende genommen.
- **Puzzle-Elo:** Jede Aufgabe zählt beim ersten Versuch, im Training wie in
  der Streak. Du startest bei 1500, gerechnet wird wie beim Schach-Elo gegen
  die Wertung der Aufgabe (K = 40 für die ersten 20 Aufgaben, danach 20).
- **Statistik:** Das Diagramm-Symbol neben den Einstellungen zeigt Elo,
  Höchstwert, beste und aktuelle Streak, Trefferquote, Ø Zeit, den Elo-Verlauf
  und die letzten Streaks. Dort lässt sich alles zurücksetzen.

Gespeichert wird lokal in `puzzle_stats.json` im App-Datenordner (derselbe
Ordner wie der Positionsspeicher). Eine laufende Streak übersteht auch einen
Neustart der App.

## Blind-Puzzles

Im Puzzle-Tab stellst du unter dem Modus **Blind** auf 30, 20 oder 10 Sekunden.
Die Stellung ist dann so lange zu sehen (mit „Jetzt ausblenden“ früher), danach
verschwinden die Figuren und du ziehst auf dem leeren Brett. Der letzte
Gegnerzug steht über dem Brett in Notation, bei längeren Aufgaben auch jeder
weitere Gegnerzug und die bisherigen Züge. Zugpunkte, Zughervorhebung und
Schach-Markierung sind im Blindmodus aus, weil sie die Figuren verraten würden.
Ist die Aufgabe gelöst oder falsch, kommen die Figuren zurück. Blind gilt im
Training wie in der Streak.

- **Feldnamen zeigen:** schreibt a1 bis h8 auf jedes Feld, solange die Figuren
  ausgeblendet sind. Ohne den Schalter gibt es gar keine Koordinaten.
- **Zug eintippen:** ein Eingabefeld über dem Brett. Erkannt wird deutsche und
  englische Notation (`Sxd4`, `Nxd4`, `S:d4`, `Dh5`, `e8D`, `0-0`), auch klein
  geschrieben, mit Schachzeichen oder Zugnummer, und UCI (`f3d4`). Ein Zug, den
  es in der Stellung nicht gibt, wird nur angemerkt und zählt nicht als Fehler.
  Ziehen auf dem Brett geht weiterhin.

## Taktiksuche im Repertoire

Jede Repertoire-Karte hat den Knopf **Taktiken suchen**. Die Engine prüft jede
Stellung, in der der Repertoire-Besitzer am Zug ist (Standardtiefe 18):

- Eine Aufgabe entsteht, wenn es genau einen klar gewinnenden Zug gibt
  (mindestens +2,0 oder Matt, der zweitbeste Zug hält keinen Vorteil) und der
  letzte Zug des Gegners ein echter Fehler war. Erzwungenes Zurückschlagen in
  gewonnener Stellung zählt also nicht.
- Die Lösung läuft weiter, solange es jeweils nur einen Gewinnzug gibt.
- Motive (Gabel, Fesselung, Spieß, Abzug, Opfer, Matt in N, Grundreihenmatt …)
  tragen die Lichess-Namen, der Filter im Puzzle-Tab funktioniert also.
- Die Elo-Schätzung richtet sich danach, ab welcher Suchtiefe die Engine den
  Zug findet, wie lang die Lösung ist und ob geopfert wird. Die Gewichte sind
  von Hand gesetzt (`src-tauri/src/tactics/rating.rs`), bis du sie eichst:
  Auf der Insight-Seite misst „Elo-Schätzung eichen“ eine Stichprobe der
  importierten Lichess-Puzzles mit deiner Engine und passt die Gewichte per
  kleinsten Quadraten an deren Wertungen an (`rating_model.json` im
  App-Datenordner). Die Seite zeigt, wie weit die Schätzung im Schnitt
  danebenliegt. Sie findet die Lichess-Puzzles selbst (sonst die größte
  andere Puzzle-Datenbank) und bietet, wenn keine da ist, den Download an.

Die Aufgaben landen in `Repertoire-Taktiken.duckdb` im Puzzle-Ordner und
erscheinen im Puzzle-Tab als eigene Datenbank. Eine neue Suche ersetzt die
Aufgaben desselben Repertoires. Jede Aufgabe steht nur einmal in der
Datenbank: Führt ein anderes Repertoire (oder eine Zugumstellung) zur selben
Stellung mit demselben Gegnerzug, wird sie nicht noch einmal angelegt. Alle
Bewertungen gehen in den Positionsspeicher, eine zweite Suche rechnet also nur
neue Stellungen.

## Strenge, Tempo und die Suche in eigenen Partien

**Strenge** (bei beiden Taktiksuchen wählbar):

|                                                       | Locker | Normal      | Streng      |
| ----------------------------------------------------- | ------ | ----------- | ----------- |
| Vorsprung nach dem ersten Zug                         | +1,5   | +2,0        | +3,0        |
| Abstand zum zweitbesten Zug (Gewinnchancen)           | 0,4    | 0,5         | 0,6         |
| Zweitbester Zug höchstens                             | +1,5   | +1,0        | +0,5        |
| Fehler des Gegners mindestens (Gewinnchancen)         | 0,25   | 0,3         | 0,4         |
| Einfaches Zurückschlagen, hängende Figur nehmen       | zählt  | zählt nicht | zählt nicht |
| Einzüger braucht ein Motiv (Gabel, Fesselung, Matt …) | nein   | nein        | ja          |
| Nachprüfung tiefer                                    | –      | +4 Halbzüge | +6 Halbzüge |

Dazu kommt „Mindestens eigene Züge in der Lösung“ (ab 2 nur Kombinationen).
Insight nutzt für übersehene Taktiken die Stufe Normal.

**Tempo:** Jede Stellung wird zuerst mit nur einer Linie bewertet (meist
direkt aus dem Positionsspeicher). Nur wo du danach klar besser stehst und der
letzte Zug des Gegners ein echter Fehler war, rechnet die Engine zwei Linien.
Die Antworten des Gegners in der Lösung brauchen ebenfalls nur eine Linie. Statt
einer Engine mit allen Threads rechnen mehrere Engines mit je einem Thread
nebeneinander (höchstens 8, je nach Leistung), jede an ihrer eigenen Stellung
bzw. Partie. Die Engine für die Elo-Schätzung startet erst, wenn wirklich eine
Taktik gefunden ist. Gemessen auf 4 Kernen, Tiefe 14, 16 Partien: vorher 219 s,
jetzt 42 s; ein zweiter Lauf kommt ganz aus dem Speicher (unter 1 s).

**Repertoire:** „Taktiken für Mich / Den Gegner“. Mit „Den Gegner“ findet die
Suche Fallen, die dein Gegner in deinen Linien stellen kann.

**Eigene Partien:** Im Puzzle-Tab öffnet das Zielscheiben-Symbol „Taktiken in
eigenen Partien suchen“. Wählbar sind Spieler (Konten und in Insight
hinzugefügte Spieler), Farbe, Zeitraum, Bedenkzeit, Ergebnis, höchstens N
Partien (neueste zuerst) und ob übersehene, gefundene oder beide Arten von
Taktiken gesammelt werden. Die Aufgaben landen in `Partien-Taktiken.duckdb`,
Partie für Partie, ein Abbruch verliert also nichts. Was Insight in derselben
Partie schon gefunden hat, wird nicht doppelt angelegt.

## Leistung und Restzeit

Taktiksuche, Insight und die Prüfung gemeldeter Aufgaben haben eine gemeinsame
Einstellung **Leistung**: Gering (ein Viertel der Kerne, 64 MB Hash), Mittel
(die Hälfte, 256 MB), Hoch (alle bis auf einen, 512 MB) und Maximal. Sie setzt
nur Threads und Hash, die übrigen Engine-Einstellungen bleiben. Vor dem Start
steht eine geschätzte Dauer, während des Laufs die Restzeit. Die Schätzung ist
anfangs grob und richtet sich nach jedem fertigen Lauf (je Tiefe und Stufe)
nach der gemessenen Geschwindigkeit dieses Rechners.

## Gemeldete Aufgaben

Im Puzzle-Tab meldet das Fähnchen eine Aufgabe als falsch (falsche Lösung,
anderer Zug gewinnt auch, Elo passt nicht, Sonstiges). Die Meldungen liegen
getrennt von den Puzzle-Datenbanken in `puzzle_reports.sqlite3` im
App-Datenordner und erscheinen unter **Gemeldete Aufgaben** (Symbol neben der
Datenbankauswahl). Dort prüft Stockfish sie in Tiefe 30 (einstellbar) und
schlägt vor:

- **Doch richtig**: Die gespeicherte Lösung ist auch tief gerechnet die
  einzige gewinnende (oder die Engine würde sie nur weiterführen).
- **Korrigieren**: Ein anderer erster Zug gewinnt, die Fortsetzung weicht ab
  oder die Aufgabe geht zu weit. Die neue Lösung und Elo stehen dabei.
- **Löschen**: Es gibt keinen eindeutig gewinnenden Zug.

Entschieden wird von Hand. Die Entscheidung wird in der Puzzle-Datenbank
vermerkt (Tabelle `reviews`), damit eine spätere Taktiksuche eine gelöschte
Aufgabe nicht zurückbringt und eine korrigierte korrigiert lässt.

Test mit echter Engine:

```bash
cd src-tauri
JBLBASE_TEST_ENGINE=/pfad/zu/stockfish cargo test -- --ignored tactics
```

## Insight

Die Seite **Insight** (Seitenleiste) analysiert alle Partien der verbundenen
Lichess- und Chess.com-Konten, die neuesten zuerst. Oben wählst du den
Spieler: alle Konten zusammen oder eines davon, für Analyse und Statistik.
„Spieler hinzufügen“ nimmt auch jemanden auf, dessen Partien in einer
Datenbank liegen, ohne verbundenes Konto.

- Tiefe 18 (Standard) oder 24, wahlweise nur eine bestimmte Zahl Partien pro
  Lauf. Anhalten verliert nichts: Fertige Partien stehen in
  `insight.sqlite3` im App-Datenordner, alle Bewertungen im Positionsspeicher.
- Je Zug wird gemessen, wie viel Gewinnchance er kostet (Formeln wie bei
  Lichess): ab 10 Punkten Ungenauigkeit, ab 20 Fehler, ab 30 Patzer (auf der
  Skala von -100 bis 100).
- Statistiken: Genauigkeit gesamt und pro Monat, nach Partiephase, Farbe,
  Bedenkzeit und Ergebnis, dazu die größten Patzer und die brillanten Züge.
- **Eröffnungen:** Getrennt nach Weiß und Schwarz, und nur die Eröffnungen,
  die du selbst gewählt hast: Den Namen gibt die tiefste bekannte Stellung,
  die durch einen deiner eigenen Züge entstand. Was der Gegner danach daraus
  macht, ändert den Namen nicht mehr.
- **Brillante Züge (!!):** Dein Zug ist der beste Zug der Engine, opfert
  mindestens eine Qualität (gemessen wie bei „Brillante Züge suchen“), du
  stehst danach nicht schlechter als −0,8, und vor dem letzten Zug des
  Gegners standest du nicht schon über +4. Ein Opfer, das nur dank eines
  gegnerischen Fehlers geht, zählt also.
- **Zur Partie springen:** Ein Klick auf einen Patzer oder brillanten Zug
  öffnet die Partie auf einem neuen Brett, direkt nach diesem Zug. Deine
  Züge tragen die Markierungen von Insight (?!, ?, ??, !!), nach jedem
  Fehler steht die bessere Fortsetzung als Variante, und jede Stellung hat
  die Bewertung aus dem Positionsspeicher (Bewertungskurve), ohne neu zu
  rechnen.
- Partien, die eine ältere Insight-Version analysiert hat, gelten als nicht
  analysiert, bis du die Analyse erneut startest. Das geht schnell, weil die
  Bewertungen schon im Positionsspeicher liegen; bis dahin bleiben ihre alten
  Zahlen sichtbar, nur ohne !! und eigene Eröffnungen.
- Übersehene Taktiken (du hattest einen einzigen Gewinnzug und hast ihn nicht
  gespielt) werden zu Aufgaben in `Partien-Taktiken.duckdb` und erscheinen im
  Puzzle-Tab, mit Motiv und geschätzter Elo wie bei der Repertoire-Suche.
- **Tempo:** Statt einer Engine mit allen Threads rechnen mehrere Engines
  nebeneinander, jede an einer eigenen Partie mit einem Thread (höchstens
  acht Engines; Hash wird aufgeteilt). Bei „Hoch“ auf 12 Kernen sind das acht
  Engines. Kurze Suchen
  bis Tiefe 18 nutzen viele Threads einer Engine schlecht, mehrere Engines
  schaffen deutlich mehr Stellungen. Jede Stellung wird mit einer Linie
  bewertet; die zweite Linie (ist der Gewinnzug der einzige?) wird nur dort
  gerechnet, wo du einen gewinnenden Zug ausgelassen hast. Tiefe und
  Bewertung bleiben gleich, Stellungen aus dem Positionsspeicher werden wie
  bisher nicht neu gerechnet. Die Engine für die Elo-Schätzung startet erst,
  wenn eine Partie wirklich eine übersehene Taktik hat.

Test mit echter Engine:

```bash
cd src-tauri
JBLBASE_TEST_ENGINE=/pfad/zu/stockfish cargo test -- --ignored insight
```

1.2.37: Die selbst erzeugten „JBL Starter-Puzzles“ sind weg (`install_starter_puzzles` und `starter_puzzles.csv` gelöscht, eine vorhandene Datei löscht `ensurePuzzleDatabase`). Stattdessen gibt es die „Puzzle-Auswahl“: `puzzles/puzzle-auswahl.csv.zst` im Repository, rund 32 000 Lichess-Puzzles (CC0) mit Beliebtheit ≥ 90, ≥ 300 Mal gespielt, Wertungsabweichung ≤ 85, pro 100er-Wertungsstufe bis zu 1200 Mehrzüger und 400 Ein-Züger. Der Befehl `import_puzzle_selection` lädt sie von raw.githubusercontent.com und baut `Puzzle-Auswahl.duckdb`; ohne Puzzle-Datenbank und bei der ersten Einführung passiert das von selbst, in „Puzzle-Datenbank hinzufügen“ gibt es sie als eigene Karte. Die ganze Lichess-Datenbank bleibt dort wählbar. `get_puzzles` holt pro Stapel 15 von 20 Puzzles mit mindestens zwei eigenen Zügen. Blind-Puzzles: Nach jeder Gegnerantwort, nach der noch ein eigener Zug kommt, geht es zurück in die Vorschau, die Stellung ist wieder für die eingestellten Sekunden zu sehen. Das Puzzle-Brett bleibt von Puzzle zu Puzzle gemountet (kein `key` mehr), sonst blinkte es beim Wechsel dunkel.

## Rivalität (ab 1.2.45, bis 1.2.47 „Aaron gegen Ben“)

In der Seitenleiste steht direkt unter **Insights** das Schwerter-Symbol
„Rivalität“ (Seite `/rivalry`, seit 1.2.46; in 1.2.45 war es ein Schalter in
Insights). Sichtbar ist es für Admins und für Konten mit dem Einzelrecht
`rivalry` („Rivalität“), das im Admin-Fenster pro Konto gesetzt wird.

**Spieler (ab 1.2.48):** Standard ist Aaron (Ragingforlife) gegen Ben
(mistersina). Über „Spieler ändern“ trägt man zwei andere Chess.com-Konten mit
Namen ein; das gilt nur auf dem Gerät (`jbl-rivalry-players`, `parsePair`
prüft die Namen und fällt sonst auf den Standard zurück). Intern heißen die
Plätze `a` und `b`; `jbl-rivalry-me` übernimmt die alten Werte `aaron`/`ben`.
Die Coach-Level für Admins suchen die Konten der gerade eingestellten Spieler.

**Geführte Vorbereitung (ab 1.2.48):** Im Reiter „Coach“ geht der Coach die
Tipps Schritt für Schritt durch statt sie alle auf einmal zu zeigen
(`walkthroughSteps`: Stand, Lieblingseröffnungen, höchstens zwei Lücken, je
eine schwache Linie, Niederlagen, was übersehen wird). Bei Eröffnungs-Tipps
springt „Zeig mir das“ in „Vorbereiten“ mit Farbe und Zugfolge
(`prepTarget`). Wer bis zum Ende durchgeht, bekommt einmal am Tag
`PREP_XP` (40) Coach-XP. Die ganze Liste lässt sich weiter aufklappen.
Die Function `adminSetPermissions` kennt das Recht erst nach
`firebase deploy --only functions`, die neuen Leserechte für Admins (Level und
Duelle beider) erst nach `firebase deploy --only firestore:rules`.

**Freischalten nach Coach-Level (ab 1.2.50):** `RIVALRY_UNLOCKS` in
`rivalryStats.ts`: Vorbereitung ab Level 1, Statistik ab 3, Duell-Rückblick ab
4, eigene schwache Stellen ab 5, Wochen-Challenge ab 6, Gegner-Bot ab 8,
Überraschung der Woche ab 10. Admins sehen alles. Gesperrtes zeigt eine Karte
mit den fehlenden XP; der Reiter „Coach“ listet, was schon frei ist.

**Statistik (ab 1.2.50):** Reiter „Statistik“ mit Chess.com-Wertung beider je
Monat (`ratingHistory`, je Spielart), Punkten gegeneinander über die Zeit
(`scoreTimeline`), längsten Serien (`streaks`) und groben Fehlern je
Partiephase aus dem Fehler-Check (`phaseStats`; Eröffnung bis Zug 10,
Endspiel ab höchstens 26 Punkten Figurenmaterial). Die Wertung speichert die
App ab Dateiversion 2 von `rivalry_games.json`; ältere Dateien holen alle
Monate einmal neu.

**Eigene schwache Stellen (ab 1.2.50):** „Was {Gegner} gegen dich ausnutzt“
unter der Statistik (`blindSpots`): die eigenen groben Fehler aus geprüften
direkten Partien, verlorene Partien zuerst, mit Motiv und Knopf zur Partie.

**Duell-Rückblick (ab 1.2.50):** Bei jedem beendeten Duell in der App gibt es
„Rückblick“ (`RivalryDuelReview.tsx`). Stockfish (Tiefe 12) geht die Partie
durch; `duelReview` liefert den Wendepunkt, den teuersten Fehler jeder Seite
mit dem besseren Zug und eine Lehre nach Motiv. Ergebnisse bleiben auf dem
Gerät (`jbl-rivalry-duel-reviews`, höchstens 100).

**Gegner-Bot (ab 1.2.50, ab Coach-Level 8):** In „Vorbereiten“ startet „Bot-Partie
starten“ eine Coach-Partie gegen den Rivalen (`rivalryBot.ts`). Das Buch kommt
aus seinen Chess.com-Partien (nur seine Züge, die ersten 24 Halbzüge, direkte
Partien zählen dreifach, `rivalBook` über `buildBossBook`), danach spielt
Stockfish auf seiner neuesten Wertung (`latestRating`; unter 1320 wie JBL auf
der nächsten leichten Stufe). Das eigene Repertoire kommt wie sonst aus
`prepareCoachGame`, der Coach meldet also, wenn man es verlässt. Der Bot gilt
nur für die eine Partie (`rivalBotAtom` wird beim Start geleert); XP und
Bericht laufen wie bei jeder Coach-Partie.

**Wochen-Challenge (ab 1.2.51, ab Coach-Level 6):** Im Reiter „Coach“. Jede
Woche bekommen beide Rivalen dieselbe Leiter aus `CHALLENGE_SIZE` (20)
Puzzles, von Wertung 900 an je 80 schwerer (`rivalryChallenge.ts`). Wer die
Woche zuerst öffnet, zieht die Puzzles aus der eigenen Puzzle-Datenbank und
legt sie in Firestore ab (`rivalryChallenges/{Woche}_{a}_{b}`,
`challengeCloud.ts`, per Transaktion, damit es nur eine Leiter gibt). Ein
falscher Zug beendet den Lauf, jedes gelöste Puzzle gibt `CHALLENGE_XP` (5)
Coach-XP, ein Matt zählt immer. Wer weiter kommt, gewinnt die Woche; bei
Gleichstand wer früher fertig war (`standings`). Die Regeln erlauben Lesen und
Anlegen mit dem Recht `rivalry`, beim Ändern nur den eigenen Eintrag in
`results`, nur vorwärts und nicht mehr nach dem Ende. Braucht Anmeldung und
`firebase deploy --only firestore:rules`.

**Schneller laden (ab 1.2.51):** Beim Öffnen der Seite und nach einem
Neustart zeigt die App sofort, was in `rivalry_games.json` liegt, und holt nur
dann neu, wenn die letzte Aktualisierung länger als 5 Minuten her ist
(`refreshDue`; der Knopf „Aktualisieren“ holt immer). Monate, die Chess.com nicht
liefert, werden einmal nach 2 Sekunden und danach höchstens stündlich erneut
versucht (`failed` in der Datei, `RETRY_FAILED_MS`). Die Ergebnisse des
Fehler-Checks liegen nicht mehr im Browser-Speicher, sondern in
`rivalry_scans.json` (höchstens 2000 Partien; alte Daten werden beim ersten
Start übernommen). Eine Partie, die die Engine nicht prüfen kann, hält den Check
nicht mehr an: Sie wird gemerkt und übersprungen. Scheitert der ganze Stapel,
liegt es an der Engine, dann wird nichts gemerkt und der Fehler angezeigt.

**Überraschung der Woche (ab 1.2.51, ab Coach-Level 10):** Im Reiter „Coach“,
für beide Farben (`rivalrySurprise.ts`). Aus den Partien des Rivalen mit der
anderen Farbe sucht `surpriseSpots` Stellungen der ersten 10 Halbzüge, in denen der
Rivale mindestens dreimal war; `weeklySpot` wählt jede Woche eine andere.
Stockfish bewertet jeden möglichen Zug einzeln (Tiefe 14, die
Engine-Analyse liefert nur zwei Linien je Stellung);
`chooseSurprise` nimmt den Zug,
den der Rivale am seltensten gesehen hat und der höchstens
`SURPRISE_TOLERANCE` (4) Prozentpunkte Gewinnchance schlechter ist als der
beste. Ist das ohnehin sein üblicher Zug, wird die nächste Stellung versucht
(höchstens drei). Das Ergebnis bleibt pro Woche auf dem Gerät
(`jbl-rivalry-surprise`); „Zeig mir das“ springt in „Vorbereiten“.

- **Konten:** `RIVAL_PLAYERS` in `src/components/rivalry/rivalryGames.ts`:
  Aaron = Ragingforlife, Ben = mistersina. „Ich bin“ oben auf der Seite legt
  fest, aus wessen Sicht geschaut wird (ohne Wahl aus dem Namen im
  Coach-Profil).
- **Partien:** `rivalryStore.ts` holt die Monatsarchive beider Konten direkt
  von der Chess.com-API und speichert sie knapp (Namen, Ergebnis, Ende,
  Tempo, Züge als SAN) in `rivalry_games.json` im App-Datenordner. Ein Monat,
  der beim Holen schon vorbei war, wird nie wieder geladen; der laufende Monat
  kommt beim Öffnen der Seite und dann alle 5 Minuten neu. Partien, die in
  beiden Archiven stehen, gibt es einmal (Kennung ist der Link).
- **Gemeinsamer Baum:** nur die Partien der beiden gegeneinander, wahlweise
  alle, nur mit Aaron als Weiß oder nur mit Ben als Weiß. Jeder Zug zeigt, wer
  ihn wie oft mit welcher Farbe gespielt hat und wie viele Punkte er brachte;
  darunter die Partien durch die Stellung (im Brett öffnen oder auf
  Chess.com). Stellungen ohne Zugzähler, Zugumstellungen landen zusammen.
  Der Baum geht 30 Halbzüge tief.
- **Auf Spieler vorbereiten:** Farbe wählen, dann zeigt das Brett die Züge
  des eigenen Hauptrepertoires dieser Farbe (grün, wie beim Coach:
  `pickRepertoire`), wenn der Gegner am Zug ist zusätzlich rot, was er in
  direkten Partien hier gespielt hat und im Repertoire fehlt, und lila (schmal,
  obendrauf) seine drei häufigsten Züge gegen andere. „Wo Ben dein Repertoire
  verlassen hat“ listet diese Stellen (`repertoireGaps`).
- **Überblick:** Bilanz auf Chess.com, nach Farbe, die letzten zehn
  Ergebnisse, Coach-Level beider und die Duelle in der App. Die Coach-Level
  sehen vorerst nur Admins (ab 1.2.47): Die App holt die Konten über
  `adminListUsers`, erkennt Aaron und Ben am Chess.com-Namen im Profil
  (`users/{uid}.chesscom`), sonst am Namen oder an der E-Mail, und liest
  `users/{uid}/coach/state` (Summe von `xpByDevice`, `rivalryLevels.ts`).
  Aaron und Ben sehen ihre Duelle über ihr Rivalen-Profil, ein Admin liest
  sie direkt (Regeln: `isAdmin()` darf lesen, nie schreiben). Die Leserechte
  für Admins wirken erst nach `firebase deploy --only firestore:rules`.
- **Coach:** Tipps aus den Partien (`rivalryTips.ts`): Bilanz und Serie,
  Lieblingseröffnung des Gegners mit jeder Farbe, Lücken im eigenen
  Repertoire, Eröffnungen, in denen man gegen ihn schlecht punktet,
  Eröffnungen, in denen er gegen alle schlecht punktet, und ob er oft auf Zeit
  verliert oder mattgesetzt wird. Der **Fehler-Check** lässt Stockfish
  (Tiefe 12, über den Positionsspeicher) alle direkten Partien und je die 25
  neuesten Partien gegen andere durchgehen, 20 pro Klick, höchstens 100
  Halbzüge pro Partie. Ein Zug, der mindestens 15 Prozentpunkte
  Gewinnchance kostet (und nicht schon aus verlorener Stellung kam), zählt als
  grober Fehler; das Motiv der besten Antwort (`detectMotifs`: Matt, Gabel,
  Fesselung, Spieß, ungedeckte Figur) ist das, was übersehen wurde. Die
  Ergebnisse bleiben auf dem Gerät (`jbl-rivalry-scans`).
- **Variante ins Repertoire (ab 1.2.62):** Unter dem Brett in „Auf … vorbereiten“
  übernimmt der Knopf „Variante ins Repertoire“ die gezeigte Zugfolge in ein
  Repertoire. Vorgeschlagen wird das Repertoire, das die Vorbereitung gerade
  zeigt; jedes eigene Repertoire (auch in Ordnern) ist wählbar, geteilte nicht.
  Züge, die schon drin sind, werden nicht doppelt eingetragen, und der Eintrag
  steht in der Import-Historie (rückgängig machbar).

## Gambit-Ecke (ab 1.2.67)

Private Seite `/idols` mit Flammen-Symbol in der Seitenleiste, nur für Admins
und Konten mit dem Recht `idols`. Drei Idole: **Eric Rosen**, **Marc
Esserman** und **Jonathan Schrantz**, dazu der Reiter **Horizont**.

- **Konten** (geprüft 2026-12): Rosen ist `EricRosen` auf Lichess (`imrosen`
  auf Chess.com), Esserman `MassterofMayhem` (`masterofmayyhem` auf
  Chess.com). Für Schrantz gibt es kein gesichertes Konto; auf seiner Karte
  kann man einen Lichess-Namen eintragen (wird auf Lichess geprüft und nur auf
  dem Gerät gespeichert).
- **Eröffnungen:** Vorschläge mit Quelle (Online-Partien, Turnierpartien,
  Videos), Mini-Brett, eigene Kurzbeschreibung. „Mit Coach lernen“ öffnet
  „Eröffnung lernen“ mit Eröffnung, Farbe und dem Idol als Referenzspieler
  vorbelegt. „Am Brett“ öffnet die Züge im Analysebrett. „Stockfish-Urteil“
  rechnet die Endstellung auf Tiefe 22: spielbar (ab −0,4), riskant (bis
  −0,9), fragwürdig (bis −1,8), sonst „objektiv verloren, aber lustig“, immer
  aus Sicht der Gambit-Seite. Mayhem in the Morra steht als „hast du schon“
  bei Esserman und wird nicht vorgeschlagen.
- **Partien:** „Partien laden“ holt die letzten 600 Lichess-Partien (Blitz bis
  Klassisch, öffentlich, ohne Anmeldung). Behalten werden bis zu 250 Gambits
  und Partien in seinen Eröffnungen. Jede Eröffnungskarte zeigt dann, wie oft
  er sie wirklich gespielt hat, und „Was er wirklich spielt“ listet seine
  häufigsten Gambits (nur mit ihm auf der Gambit-Seite) mit Ergebnis.
- **Kuriose Taktiken:** Stockfish (Tiefe 14, die ersten 80 Halbzüge) prüft je
  10 Partien und sammelt vier Arten von Momenten: **Opfer, das saß** (Material
  weg, Engine einverstanden), **wildes Opfer** (kostet mindestens 12
  Prozentpunkte Gewinnchance), **übersehen** (er hatte Vorteil und verlor
  mindestens 18 Punkte) und **Falle** (der Gegner verliert mindestens 25
  Punkte; die Aufgabe ist die Stellung danach). Jeder Moment ist eine Aufgabe
  am Brett mit Geschichte, Lösung, Fortsetzung und „Ganze Partie“.
- **Horizont:** jede Woche (Wechsel montags) eine dubiose Eröffnung, dazu
  weitere zum Ausprobieren.

Kein Inhalt aus Kursen, Büchern oder Videos: nur Namen, eigene
Beschreibungen und Links. Alles bleibt auf dem Gerät (`jbl-idol-*` im
Speicher der App), nichts geht in die Cloud. Code: `src/components/idols/`.

## Update auf Windows (ab 1.2.46)

Der Installer läuft beim Update aus der App sichtbar
(`plugins.updater.windows.installMode = "basicUi"` in `tauri.conf.json`).
Vorher lief er unsichtbar („passive“): Wurde er auf einem Rechner blockiert
(SmartScreen, Virenscanner), ging die App zu, ohne dass etwas passierte, und
beim nächsten Start wurde dasselbe Update wieder angeboten. Jetzt erscheinen
Warnungen und Fehler auf dem Bildschirm, und die letzte Seite startet mit dem
Haken „JBLBase ausführen“ die neue Version. Wer noch eine ältere Version hat,
bei der das Update hängt, lädt den Installer (`…_x64-setup.exe`) einmal selbst
von der Release-Seite.

## Windows: Intelligente App-Steuerung und „Latest“-Release (ab 1.2.64)

Die Datenbank-Erweiterung `aixchess.duckdb_extension` ist eine nicht
signierte DLL. Ist unter Windows 11 die **Intelligente App-Steuerung**
(Smart App Control) eingeschaltet, blockiert Windows das Laden mit
Fehlerstatus `0xc0e90002` („Ungültiges Bild“). Die Datei ist dabei nicht
kaputt. Seit 1.2.64 unterdrückt die App das Windows-Fenster
(`SetErrorMode` in `main.rs`) und zeigt stattdessen eine verständliche
Meldung mit der Abhilfe (Windows-Sicherheit → App- & Browsersteuerung →
Intelligente App-Steuerung → Aus). Dauerhaft löst das nur eine
Code-Signatur der DLL und des Installers (z. B. Azure Trusted Signing).

Der Updater liest `latest.json` vom Release, das GitHub als „Latest“
markiert. Beendete ein älterer Release-Lauf als letzter, war die ältere
Version „Latest“ und Windows bekam kein Update angeboten (so geschehen mit
1.2.56 statt 1.2.59). Der Release-Workflow markiert jetzt immer die höchste
Versionsnummer als „Latest“.
