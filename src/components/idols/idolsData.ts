import type { LineColor } from "@/components/coach/coachLines";

// Gambit-Ecke (1.2.67): private Ecke für die Schach-Idole. Nur Namen, eigene
// Kurzbeschreibungen und Links, kein Inhalt aus Kursen, Büchern oder Videos.
// Die Eröffnungen sind Vorschläge; wie oft ein Idol sie wirklich spielt, zählt
// die App aus seinen geladenen Lichess-Partien nach.

export type IdolId = "rosen" | "esserman" | "schrantz";

export type IdolOpening = {
    // Name wie in der Eröffnungsliste (src-tauri/data/*.tsv)
    name: string;
    // Züge ohne Nummern, wie in der Liste
    moves: string;
    // Wer die Eröffnung spielt (die Seite, die man damit lernt)
    color: LineColor;
    // Eigene Worte: worum es geht
    note: string;
    // Woher der Vorschlag kommt
    source: "games" | "otb" | "videos" | "classic";
};

export type IdolLink = { label: string; url: string };

export type Idol = {
    id: IdolId;
    name: string;
    title: string;
    // Geprüftes Lichess-Konto (Stand 2026-12), null wenn keins bekannt ist
    lichess: string | null;
    chesscom: string | null;
    tagline: string;
    links: IdolLink[];
    // Was der Nutzer schon besitzt: wird angezeigt, aber nicht vorgeschlagen
    owned: string[];
    openings: IdolOpening[];
};

export const IDOLS: Idol[] = [
    {
        id: "rosen",
        name: "Eric Rosen",
        title: "IM",
        lichess: "EricRosen",
        chesscom: "imrosen",
        tagline:
            "Fallen, Stellungen, die verloren aussehen, und der berühmte Satz, wenn die Dame plötzlich weg ist. Spielt locker, findet aber immer die eine fiese Idee.",
        links: [
            { label: "YouTube: Eric Rosen", url: "https://www.youtube.com/rosenchess" },
            { label: "Twitch: imrosen", url: "https://www.twitch.tv/imrosen" },
            { label: "Lichess: EricRosen", url: "https://lichess.org/@/EricRosen" },
            { label: "Chess.com: IMRosen", url: "https://www.chess.com/member/IMRosen" },
        ],
        owned: [],
        openings: [
            {
                name: "Petrov's Defense: Stafford Gambit",
                moves: "e4 e5 Nf3 Nf6 Nxe5 Nc6",
                color: "black",
                note: "Schwarz gibt den e-Bauern und lockt Weiß in Fallen um f2 und e4. Objektiv dubios, praktisch eine Waffe.",
                source: "games",
            },
            {
                name: "Indian Defense: Accelerated London System",
                moves: "d4 Nf6 Bf4",
                color: "white",
                note: "Sein London mit frühem Bf4, oft mit Nc3 und schnellem Angriff. Ruhig im Aufbau, giftig im Detail.",
                source: "games",
            },
            {
                name: "French Defense: Tarrasch Variation, Guimard Defense",
                moves: "e4 e6 d4 d5 Nd2 Nc6",
                color: "black",
                note: "Springer vor den c-Bauern gegen Tarrasch. Ungewöhnlich und schnell auf e5 und Druck auf d4 aus.",
                source: "games",
            },
            {
                name: "Nimzo-Larsen Attack: Modern Variation",
                moves: "b3 e5",
                color: "black",
                note: "Gegen 1.b3 einfach das Zentrum nehmen und schnell entwickeln.",
                source: "games",
            },
            {
                name: "Ruy Lopez: Berlin Defense, Fishing Pole Variation",
                moves: "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4",
                color: "black",
                note: "Die Angel: Springer nach g4, dann h5. Nimmt Weiß den Köder mit h3 und hxg4, geht die h-Linie auf.",
                source: "videos",
            },
        ],
    },
    {
        id: "esserman",
        name: "Marc Esserman",
        title: "IM",
        lichess: "MassterofMayhem",
        chesscom: "masterofmayyhem",
        tagline:
            "Der Meister des Chaos. Opfert Bauern für Entwicklung und Linien und hat aus dem Smith-Morra eine Philosophie gemacht.",
        links: [
            {
                label: "Lichess: MassterofMayhem",
                url: "https://lichess.org/@/MassterofMayhem",
            },
            { label: "Lichess-Coach-Seite", url: "https://lichess.org/coach/MassterofMayhem" },
            {
                label: "Chess.com: MasterofMayyhem",
                url: "https://www.chess.com/member/masterofmayyhem",
            },
            { label: "YouTube: mrlang65", url: "https://www.youtube.com/user/mrlang65" },
            { label: "Patreon", url: "https://www.patreon.com/MasterofMayhem" },
            { label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Marc_Esserman" },
        ],
        owned: ["Mayhem in the Morra (Buch und Kurs)"],
        openings: [
            {
                name: "Sicilian Defense: Wing Gambit",
                moves: "e4 c5 b4",
                color: "white",
                note: "Der Bruder des Morra: Weiß gibt den b-Bauern, um den c-Bauern wegzulocken und das Zentrum zu bekommen.",
                source: "videos",
            },
            {
                name: "Sicilian Defense: Alapin Variation",
                moves: "e4 c5 c3",
                color: "white",
                note: "Seine häufigste Antwort auf Sizilianisch am Brett. Wenn Schwarz ...cxd4 spielt, ist man oft nur einen Zug vom Morra entfernt.",
                source: "otb",
            },
            {
                name: "Caro-Kann Defense: Advance Variation, Short Variation",
                moves: "e4 c6 d4 d5 e5 Bf5 Nf3",
                color: "white",
                note: "Vorstoß mit Nf3 und Be2, dann schnell c4 oder ein Angriff am Königsflügel.",
                source: "otb",
            },
            {
                name: "Sicilian Defense: Najdorf Variation",
                moves: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6",
                color: "black",
                note: "Mit Schwarz geht er in den schärfsten Sizilianer überhaupt. Gegenangriff statt Verteidigung.",
                source: "otb",
            },
        ],
    },
    {
        id: "schrantz",
        name: "Jonathan Schrantz",
        title: "NM",
        lichess: null,
        chesscom: null,
        tagline:
            "Hat mit TheChessWebsite unzähligen Leuten Eröffnungen erklärt, gern die wilden. Wenn eine Eröffnung einen lustigen Namen hat, gibt es von ihm wahrscheinlich ein Video dazu.",
        links: [
            { label: "TheChessWebsite", url: "https://www.thechesswebsite.com" },
            {
                label: "YouTube: thechesswebsite",
                url: "https://www.youtube.com/@thechesswebsite",
            },
            {
                label: "Lichess-Videos",
                url: "https://lichess.org/video/author/Joanthan%20Schrantz",
            },
        ],
        owned: [],
        openings: [
            {
                name: "Danish Gambit",
                moves: "e4 e5 d4 exd4 c3",
                color: "white",
                note: "Weiß gibt bis zu zwei Bauern für zwei Läufer, die auf den König zielen.",
                source: "videos",
            },
            {
                name: "Four Knights Game: Halloween Gambit",
                moves: "e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5",
                color: "white",
                note: "Ein ganzer Springer für das Zentrum. Die Bauern jagen die schwarzen Springer übers Brett.",
                source: "videos",
            },
            {
                name: "Blackmar-Diemer Gambit",
                moves: "d4 d5 e4",
                color: "white",
                note: "Weiß opfert den e-Bauern, spielt f3 und hat die f-Linie gegen den König.",
                source: "videos",
            },
            {
                name: "Englund Gambit",
                moves: "d4 e5",
                color: "black",
                note: "Schwarz gibt sofort einen Bauern gegen 1.d4. Viele Fallen, objektiv fragwürdig.",
                source: "videos",
            },
            {
                name: "Queen's Gambit Declined: Albin Countergambit",
                moves: "d4 d5 c4 e5",
                color: "black",
                note: "Das Gegengambit gegen das Damengambit. Der Bauer auf d4 wird zum Dorn im weißen Lager.",
                source: "videos",
            },
        ],
    },
];

// Horizont: dubiose Eröffnungen, die keiner der drei als Hauptwaffe hat
export const HORIZON: IdolOpening[] = [
    {
        name: "Elephant Gambit",
        moves: "e4 e5 Nf3 d5",
        color: "black",
        note: "Schwarz schlägt sofort im Zentrum zurück. Riskant, aber Weiß muss genau wissen, was er tut.",
        source: "classic",
    },
    {
        name: "Latvian Gambit",
        moves: "e4 e5 Nf3 f5",
        color: "black",
        note: "Ein Königsgambit mit vertauschten Farben und einem Tempo weniger. Ein Ruf wie Donnerhall.",
        source: "classic",
    },
    {
        name: "Italian Game: Jerome Gambit",
        moves: "e4 e5 Nf3 Nc6 Bc4 Bc5 Bxf7+",
        color: "white",
        note: "Zwei Figuren für einen Königsangriff, der eigentlich nicht reicht. Gegen Unvorbereitete reicht er oft trotzdem.",
        source: "classic",
    },
    {
        name: "Indian Defense: Budapest Defense",
        moves: "d4 Nf6 c4 e5",
        color: "black",
        note: "Bauer gegen schnelle Figuren gegen 1.d4 und 2.c4. Erstaunlich solide für ein Gambit.",
        source: "classic",
    },
    {
        name: "Italian Game: Evans Gambit",
        moves: "e4 e5 Nf3 Nc6 Bc4 Bc5 b4",
        color: "white",
        note: "Der Klassiker der Romantik: b-Bauer weg, Tempo mit c3 und d4 gewonnen.",
        source: "classic",
    },
    {
        name: "King's Gambit",
        moves: "e4 e5 f4",
        color: "white",
        note: "Der König der Gambits. f-Linie auf, Läufer nach c4, und los.",
        source: "classic",
    },
];

export function idolById(id: IdolId): Idol {
    return IDOLS.find((i) => i.id === id) ?? IDOLS[0];
}

// Eröffnung der Woche: wechselt montags, gleiche Woche gleiche Eröffnung
export function weekIndex(date: Date): number {
    const monday = Date.UTC(1970, 0, 5);
    const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.floor((day - monday) / (7 * 24 * 3600 * 1000));
}

export function openingOfTheWeek(date: Date, list: IdolOpening[] = HORIZON): IdolOpening {
    const i = weekIndex(date);
    return list[((i % list.length) + list.length) % list.length];
}

export function openingMoves(o: IdolOpening): string[] {
    return o.moves.split(" ").filter(Boolean);
}
