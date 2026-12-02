import type { LineColor } from "./coachLines";

// Kuratierte Referenzspieler (1.2.56): Lichess-Konten, die eine Eröffnung
// nachweislich spielen. Geprüft an ihren letzten Lichess-Partien (bis zu 400
// je Farbe, Bullet bis Klassisch): `games` von `of` Partien in dieser Farbe
// erreichten die Eröffnung. Große Eröffnungen haben mehrere Spieler, kleine
// Varianten einen.

export type CuratedPlayer = {
    name: string;
    title?: string;
    games: number;
    of: number;
};

export type CuratedOpening = {
    // Name wie in der Eröffnungsliste; passt auch auf alle Varianten darunter
    opening: string;
    color: LineColor;
    players: CuratedPlayer[];
};

// Stand der Prüfung
export const CURATED_CHECKED = "2026-12";

export const OPENING_PLAYERS: CuratedOpening[] = [
    {
        opening: "Alekhine Defense: Modern Variation",
        color: "white",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 17, of: 400 }],
    },
    {
        opening: "Alekhine Defense: Scandinavian Variation",
        color: "black",
        players: [{ name: "Night-King96", title: "GM", games: 35, of: 400 }],
    },
    {
        opening: "Alekhine Defense",
        color: "black",
        players: [{ name: "Night-King96", title: "GM", games: 129, of: 400 }],
    },
    {
        opening: "Benoni Defense: Hromádka System",
        color: "black",
        players: [{ name: "kassa", games: 25, of: 400 }],
    },
    {
        opening: "Benoni Defense: Old Benoni",
        color: "black",
        players: [{ name: "kassa", games: 32, of: 400 }],
    },
    {
        opening: "Benoni Defense",
        color: "black",
        players: [{ name: "kassa", games: 66, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense: Accelerated Panov Attack",
        color: "white",
        players: [{ name: "athena-pallada", title: "GM", games: 24, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense: Advance Variation, Short Variation",
        color: "white",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 21, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense: Advance Variation",
        color: "white",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 51, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense: Exchange Variation",
        color: "white",
        players: [{ name: "RebeccaHarris", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense: Main Line",
        color: "white",
        players: [{ name: "Lance5500", title: "LM", games: 12, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense: Two Knights Attack",
        color: "white",
        players: [{ name: "TSMFTXH", title: "GM", games: 13, of: 154 }],
    },
    {
        opening: "Caro-Kann Defense: von Hennig Gambit",
        color: "white",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 20, of: 400 }],
    },
    {
        opening: "Caro-Kann Defense",
        color: "black",
        players: [
            { name: "alexandra_botez", games: 155, of: 400 },
            { name: "opperwezen", title: "IM", games: 127, of: 400 },
            { name: "athena-pallada", title: "GM", games: 106, of: 400 },
        ],
    },
    {
        opening: "English Opening: Agincourt Defense",
        color: "black",
        players: [{ name: "msb2", title: "GM", games: 19, of: 400 }],
    },
    {
        opening: "English Opening: Anglo-Indian Defense, Anti-Anti-Grünfeld",
        color: "white",
        players: [{ name: "Fins", title: "IM", games: 15, of: 400 }],
    },
    {
        opening: "English Opening: Anglo-Indian Defense",
        color: "black",
        players: [{ name: "Lance5500", title: "LM", games: 20, of: 400 }],
    },
    {
        opening: "English Opening: King's English Variation",
        color: "black",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 13, of: 400 }],
    },
    {
        opening: "English Opening: Symmetrical Variation",
        color: "black",
        players: [{ name: "Grukjr", title: "GM", games: 12, of: 400 }],
    },
    {
        opening: "English Opening",
        color: "white",
        players: [
            { name: "FairChess_on_YouTube", title: "GM", games: 53, of: 400 },
            { name: "Fins", title: "IM", games: 51, of: 400 },
        ],
    },
    {
        opening: "Englund Gambit: Soller Gambit Deferred",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 13, of: 400 }],
    },
    {
        opening: "Four Knights Game: Gunsberg Variation",
        color: "white",
        players: [{ name: "dalmatinac101", title: "GM", games: 15, of: 400 }],
    },
    {
        opening: "Four Knights Game: Naroditsky Variation",
        color: "white",
        players: [{ name: "RebeccaHarris", title: "GM", games: 42, of: 400 }],
    },
    {
        opening: "Four Knights Game: Scotch Variation Accepted",
        color: "black",
        players: [{ name: "nihalsarin2004", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "French Defense: Advance Variation",
        color: "white",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 51, of: 400 }],
    },
    {
        opening: "French Defense: Classical Variation",
        color: "black",
        players: [{ name: "msb2", title: "GM", games: 45, of: 400 }],
    },
    {
        opening: "French Defense: Exchange Variation",
        color: "white",
        players: [{ name: "agadmator", games: 23, of: 400 }],
    },
    {
        opening: "French Defense: Queen's Knight",
        color: "white",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 14, of: 400 }],
    },
    {
        opening: "French Defense: Rubinstein Variation, Blackburne Defense",
        color: "black",
        players: [{ name: "penguingim1", title: "GM", games: 34, of: 400 }],
    },
    {
        opening: "French Defense: Rubinstein Variation",
        color: "black",
        players: [{ name: "penguingim1", title: "GM", games: 36, of: 400 }],
    },
    {
        opening: "French Defense: Tarrasch Variation, Closed Variation",
        color: "black",
        players: [{ name: "msb2", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "French Defense: Tarrasch Variation, Guimard Defense",
        color: "black",
        players: [{ name: "EricRosen", title: "IM", games: 13, of: 400 }],
    },
    {
        opening: "French Defense: Tarrasch Variation, Open System",
        color: "black",
        players: [{ name: "Grukjr", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "French Defense: Tarrasch Variation",
        color: "white",
        players: [{ name: "Lance5500", title: "LM", games: 33, of: 400 }],
    },
    {
        opening: "French Defense: Winawer Variation, Advance Variation",
        color: "white",
        players: [{ name: "Grukjr", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "French Defense: Winawer Variation",
        color: "black",
        players: [{ name: "Grukjr", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "French Defense",
        color: "black",
        players: [
            { name: "msb2", title: "GM", games: 163, of: 400 },
            { name: "kassa", games: 152, of: 400 },
            { name: "penguingim1", title: "GM", games: 102, of: 400 },
        ],
    },
    {
        opening: "Hungarian Opening: Indian Defense",
        color: "black",
        players: [{ name: "Night-King96", title: "GM", games: 13, of: 400 }],
    },
    {
        opening: "Hungarian Opening: Slav Formation",
        color: "black",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 12, of: 400 }],
    },
    {
        opening: "Indian Defense: Accelerated London System",
        color: "white",
        players: [{ name: "EricRosen", title: "IM", games: 89, of: 400 }],
    },
    {
        opening: "Indian Defense: Anti-Nimzo-Indian",
        color: "white",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 12, of: 400 }],
    },
    {
        opening: "Indian Defense: Budapest Defense",
        color: "black",
        players: [{ name: "agadmator", games: 12, of: 400 }],
    },
    {
        opening: "Indian Defense: Gibbins-Weidenhagen Gambit",
        color: "white",
        players: [{ name: "penguingim1", title: "GM", games: 47, of: 400 }],
    },
    {
        opening: "Indian Defense: London System",
        color: "white",
        players: [{ name: "opperwezen", title: "IM", games: 21, of: 400 }],
    },
    {
        opening: "Indian Defense: Wade-Tartakower Defense",
        color: "black",
        players: [{ name: "Night-King96", title: "GM", games: 18, of: 400 }],
    },
    {
        opening: "Indian Defense",
        color: "black",
        players: [
            { name: "agadmator", games: 51, of: 400 },
            { name: "Night-King96", title: "GM", games: 40, of: 400 },
        ],
    },
    {
        opening: "Italian Game: Giuoco Pianissimo",
        color: "white",
        players: [{ name: "Lance5500", title: "LM", games: 17, of: 400 }],
    },
    {
        opening: "Italian Game: Two Knights Defense, Knight Attack",
        color: "white",
        players: [{ name: "agadmator", games: 13, of: 400 }],
    },
    {
        opening: "Italian Game: Two Knights Defense, Modern Bishop's Opening",
        color: "white",
        players: [{ name: "AnishGiri", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "Italian Game: Two Knights Defense",
        color: "black",
        players: [{ name: "may6enexttime", title: "GM", games: 12, of: 400 }],
    },
    {
        opening: "Italian Game",
        color: "white",
        players: [{ name: "Lance5500", title: "LM", games: 53, of: 400 }],
    },
    {
        opening: "King's Gambit Accepted: King's Knight's Gambit",
        color: "white",
        players: [{ name: "kassa", games: 15, of: 400 }],
    },
    {
        opening: "King's Indian Attack: Symmetrical Defense",
        color: "black",
        players: [{ name: "RebeccaHarris", title: "GM", games: 21, of: 400 }],
    },
    {
        opening: "King's Indian Attack",
        color: "white",
        players: [
            { name: "Konevlad", title: "GM", games: 44, of: 400 },
            { name: "alexandra_botez", games: 43, of: 400 },
        ],
    },
    {
        opening: "King's Indian Defense: Normal Variation, King's Knight Variation",
        color: "white",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 13, of: 400 }],
    },
    {
        opening: "King's Indian Defense: Normal Variation",
        color: "white",
        players: [{ name: "msb2", title: "GM", games: 42, of: 400 }],
    },
    {
        opening: "King's Indian Defense",
        color: "white",
        players: [{ name: "msb2", title: "GM", games: 42, of: 400 }],
    },
    {
        opening: "Mieses Opening",
        color: "white",
        players: [{ name: "alexandra_botez", games: 48, of: 400 }],
    },
    {
        opening: "Mikenas Defense",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 57, of: 400 }],
    },
    {
        opening: "Modern Defense: Averbakh System",
        color: "white",
        players: [{ name: "msb2", title: "GM", games: 15, of: 400 }],
    },
    {
        opening: "Modern Defense: Standard Defense",
        color: "black",
        players: [{ name: "dalmatinac101", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "Modern Defense",
        color: "black",
        players: [
            { name: "TSMFTXH", title: "GM", games: 30, of: 158 },
            { name: "dalmatinac101", title: "GM", games: 43, of: 400 },
        ],
    },
    {
        opening: "Nimzo-Larsen Attack: Classical Variation",
        color: "black",
        players: [{ name: "penguingim1", title: "GM", games: 31, of: 400 }],
    },
    {
        opening: "Nimzo-Larsen Attack: Indian Variation",
        color: "black",
        players: [{ name: "Night-King96", title: "GM", games: 22, of: 400 }],
    },
    {
        opening: "Nimzo-Larsen Attack: Modern Variation",
        color: "black",
        players: [{ name: "EricRosen", title: "IM", games: 17, of: 400 }],
    },
    {
        opening: "Nimzo-Larsen Attack",
        color: "white",
        players: [
            { name: "dalmatinac101", title: "GM", games: 133, of: 400 },
            { name: "Andrey_Esipenko", title: "GM", games: 108, of: 400 },
        ],
    },
    {
        opening: "Nimzowitsch Defense: Kennedy Variation",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 27, of: 400 }],
    },
    {
        opening: "Petrov's Defense: Stafford Gambit",
        color: "black",
        players: [{ name: "EricRosen", title: "IM", games: 32, of: 400 }],
    },
    {
        opening: "Petrov's Defense",
        color: "black",
        players: [{ name: "EricRosen", title: "IM", games: 55, of: 400 }],
    },
    {
        opening: "Philidor Defense: Lion Variation",
        color: "black",
        players: [{ name: "athena-pallada", title: "GM", games: 36, of: 400 }],
    },
    {
        opening: "Queen's Gambit Accepted: Central Variation, Alekhine System",
        color: "black",
        players: [{ name: "athena-pallada", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "Queen's Gambit Accepted: Janowski-Larsen Variation",
        color: "black",
        players: [{ name: "athena-pallada", title: "GM", games: 31, of: 400 }],
    },
    {
        opening: "Queen's Gambit Accepted: Old Variation",
        color: "white",
        players: [{ name: "Lance5500", title: "LM", games: 12, of: 400 }],
    },
    {
        opening: "Queen's Gambit Accepted",
        color: "black",
        players: [{ name: "athena-pallada", title: "GM", games: 78, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined: Albin Countergambit",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 13, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined: Chigorin Defense, Main Line",
        color: "black",
        players: [{ name: "Grukjr", title: "GM", games: 12, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined: Chigorin Defense",
        color: "black",
        players: [{ name: "Grukjr", title: "GM", games: 23, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined: Exchange Variation",
        color: "white",
        players: [{ name: "msb2", title: "GM", games: 45, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined: Ragozin Defense",
        color: "black",
        players: [{ name: "msb2", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined: Three Knights Variation",
        color: "white",
        players: [{ name: "Vladimirovich9000", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "Queen's Gambit Declined",
        color: "black",
        players: [{ name: "msb2", title: "GM", games: 52, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: Accelerated London System",
        color: "white",
        players: [{ name: "penguingim1", title: "GM", games: 56, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: Anglo-Slav Opening",
        color: "black",
        players: [{ name: "alexandra_botez", games: 38, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: Chigorin Variation",
        color: "white",
        players: [{ name: "Night-King96", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: Colle System",
        color: "white",
        players: [{ name: "nihalsarin2004", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: London System, with e6",
        color: "white",
        players: [{ name: "opperwezen", title: "IM", games: 22, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: London System",
        color: "white",
        players: [{ name: "EricRosen", title: "IM", games: 60, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: Modern Defense",
        color: "black",
        players: [{ name: "TSMFTXH", title: "GM", games: 13, of: 158 }],
    },
    {
        opening: "Queen's Pawn Game: Symmetrical Variation",
        color: "black",
        players: [{ name: "EricRosen", title: "IM", games: 17, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game: Zukertort Variation",
        color: "white",
        players: [{ name: "Fins", title: "IM", games: 16, of: 400 }],
    },
    {
        opening: "Queen's Pawn Game",
        color: "white",
        players: [
            { name: "EricRosen", title: "IM", games: 120, of: 400 },
            { name: "opperwezen", title: "IM", games: 108, of: 400 },
            { name: "penguingim1", title: "GM", games: 81, of: 400 },
        ],
    },
    {
        opening: "Rapport-Jobava System",
        color: "white",
        players: [
            { name: "Night-King96", title: "GM", games: 88, of: 400 },
            { name: "athena-pallada", title: "GM", games: 54, of: 400 },
        ],
    },
    {
        opening: "Ruy Lopez: Berlin Defense, Rio Gambit Accepted",
        color: "black",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 13, of: 400 }],
    },
    {
        opening: "Ruy Lopez: Berlin Defense",
        color: "black",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 15, of: 400 }],
    },
    {
        opening: "Ruy Lopez: Fianchetto Defense",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 12, of: 400 }],
    },
    {
        opening: "Ruy Lopez: Morphy Defense",
        color: "black",
        players: [{ name: "Konevlad", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "Scandinavian Defense: Blackburne-Kloosterboer Gambit",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 13, of: 400 }],
    },
    {
        opening: "Scandinavian Defense: Gubinsky-Melts Defense",
        color: "black",
        players: [{ name: "agadmator", games: 78, of: 400 }],
    },
    {
        opening: "Scandinavian Defense: Main Line, Leonhardt Gambit",
        color: "white",
        players: [{ name: "kassa", games: 12, of: 400 }],
    },
    {
        opening: "Scandinavian Defense: Main Line, Mieses Variation",
        color: "black",
        players: [{ name: "Fins", title: "IM", games: 32, of: 400 }],
    },
    {
        opening: "Scandinavian Defense: Main Line",
        color: "black",
        players: [{ name: "Fins", title: "IM", games: 91, of: 400 }],
    },
    {
        opening: "Scandinavian Defense: Mieses-Kotroc Variation",
        color: "black",
        players: [{ name: "agadmator", games: 30, of: 400 }],
    },
    {
        opening: "Scandinavian Defense",
        color: "black",
        players: [
            { name: "Fins", title: "IM", games: 137, of: 400 },
            { name: "agadmator", games: 128, of: 400 },
        ],
    },
    {
        opening: "Sicilian Defense: Alapin Variation, Smith-Morra Declined",
        color: "black",
        players: [{ name: "Lance5500", title: "LM", games: 12, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Alapin Variation",
        color: "white",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 85, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Closed, Traditional",
        color: "black",
        players: [{ name: "AnishGiri", title: "GM", games: 14, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Closed",
        color: "white",
        players: [{ name: "Bortnyk", games: 12, of: 103 }],
    },
    {
        opening: "Sicilian Defense: Delayed Alapin Variation, with e6",
        color: "white",
        players: [{ name: "AnishGiri", title: "GM", games: 12, of: 400 }],
    },
    {
        opening: "Sicilian Defense: French Variation, Normal",
        color: "black",
        players: [{ name: "Grukjr", title: "GM", games: 13, of: 400 }],
    },
    {
        opening: "Sicilian Defense: French Variation",
        color: "black",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 25, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Grand Prix Attack",
        color: "white",
        players: [{ name: "TSMFTXH", title: "GM", games: 8, of: 154 }],
    },
    {
        opening: "Sicilian Defense: Hyperaccelerated Dragon",
        color: "black",
        players: [{ name: "RebeccaHarris", title: "GM", games: 20, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Löwenthal Variation",
        color: "black",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 16, of: 400 }],
    },
    {
        opening: "Sicilian Defense: McDonnell Attack",
        color: "white",
        players: [{ name: "kassa", games: 57, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Modern Variations, Anti-Qxd4 Move Order Accepted",
        color: "black",
        players: [{ name: "Lance5500", title: "LM", games: 27, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Modern Variations, Anti-Qxd4 Move Order",
        color: "black",
        players: [{ name: "Lance5500", title: "LM", games: 55, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Modern Variations, Main Line",
        color: "black",
        players: [{ name: "may6enexttime", title: "GM", games: 47, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Modern Variations",
        color: "black",
        players: [{ name: "Lance5500", title: "LM", games: 109, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Moscow Variation, Main Line",
        color: "black",
        players: [{ name: "Lance5500", title: "LM", games: 16, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Nimzowitsch Variation",
        color: "black",
        players: [{ name: "RebeccaHarris", title: "GM", games: 20, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Nyezhmetdinov-Rossolimo Attack",
        color: "white",
        players: [{ name: "AnishGiri", title: "GM", games: 26, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Old Sicilian",
        color: "black",
        players: [{ name: "Zhigalko_Sergei", title: "GM", games: 25, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Open",
        color: "white",
        players: [{ name: "Grukjr", title: "GM", games: 13, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Portsmouth Gambit",
        color: "white",
        players: [{ name: "agadmator", games: 39, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Taimanov Variation",
        color: "black",
        players: [{ name: "FairChess_on_YouTube", title: "GM", games: 34, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Wing Gambit Deferred",
        color: "white",
        players: [{ name: "agadmator", games: 18, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Wing Gambit, Deferred Variation",
        color: "white",
        players: [{ name: "agadmator", games: 37, of: 400 }],
    },
    {
        opening: "Sicilian Defense: Wing Gambit",
        color: "white",
        players: [{ name: "agadmator", games: 37, of: 400 }],
    },
    {
        opening: "Sicilian Defense",
        color: "black",
        players: [
            { name: "Lance5500", title: "LM", games: 202, of: 400 },
            { name: "Zhigalko_Sergei", title: "GM", games: 144, of: 400 },
            { name: "FairChess_on_YouTube", title: "GM", games: 136, of: 400 },
        ],
    },
    {
        opening: "Slav Defense: Exchange Variation",
        color: "white",
        players: [{ name: "Fins", title: "IM", games: 29, of: 400 }],
    },
    {
        opening: "Slav Defense: Modern Line",
        color: "white",
        players: [{ name: "alexandra_botez", games: 19, of: 400 }],
    },
    {
        opening: "Slav Defense: Two Knights Attack",
        color: "black",
        players: [{ name: "Fins", title: "IM", games: 13, of: 400 }],
    },
    {
        opening: "Three Knights Opening: Steinitz Defense",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 13, of: 400 }],
    },
    {
        opening: "Van Geet Opening",
        color: "white",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 148, of: 400 }],
    },
    {
        opening: "Vienna Game: Vienna Gambit",
        color: "white",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 13, of: 400 }],
    },
    {
        opening: "Zukertort Opening: Black Mustang Defense",
        color: "black",
        players: [{ name: "Kingscrusher-YouTube", title: "CM", games: 23, of: 400 }],
    },
    {
        opening: "Zukertort Opening: Herrstrom Gambit",
        color: "black",
        players: [{ name: "penguingim1", title: "GM", games: 24, of: 400 }],
    },
    {
        opening: "Zukertort Opening: Kingside Fianchetto",
        color: "black",
        players: [{ name: "TSMFTXH", title: "GM", games: 20, of: 158 }],
    },
    {
        opening: "Zukertort Opening: Reversed Mexican Defense",
        color: "white",
        players: [{ name: "opperwezen", title: "IM", games: 15, of: 400 }],
    },
    {
        opening: "Zukertort Opening: Slav Invitation",
        color: "black",
        players: [{ name: "opperwezen", title: "IM", games: 27, of: 400 }],
    },
    {
        opening: "Zukertort Opening",
        color: "white",
        players: [
            { name: "Fins", title: "IM", games: 93, of: 400 },
            { name: "alexandra_botez", games: 66, of: 400 },
            { name: "nihalsarin2004", title: "GM", games: 47, of: 400 },
        ],
    },
];

// Die Spieler für eine Eröffnung und Farbe: der genaueste Eintrag, dessen Name
// am Anfang des gesuchten Namens steht („Sicilian Defense“ passt auf
// „Sicilian Defense: Najdorf Variation“, wenn es dafür nichts Eigenes gibt).
export function curatedPlayers(
    name: string,
    color: LineColor,
    list: CuratedOpening[] = OPENING_PLAYERS,
): CuratedOpening | null {
    let best: CuratedOpening | null = null;
    for (const entry of list) {
        if (entry.color !== color) continue;
        const fits =
            name === entry.opening ||
            name.startsWith(`${entry.opening}:`) ||
            name.startsWith(`${entry.opening},`);
        if (!fits) continue;
        if (!best || entry.opening.length > best.opening.length) best = entry;
    }
    return best;
}
