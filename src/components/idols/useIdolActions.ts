import { useNavigate } from "@tanstack/react-router";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { checkEngineOptions, findStockfish } from "@/components/coach/coachGame";
import type { LineColor } from "@/components/coach/coachLines";
import {
    allOpenings,
    coachOpeningOpenAtom,
    type NamedOpening,
} from "@/components/coach/coachOpenings";
import { uciMoves } from "@/components/rivalry/rivalryGames";
import { activeTabAtom, enginesAtom, tabsAtom } from "@/state/atoms";
import { enginePowerAtom, engineOptions } from "@/utils/enginePower";
import { createTab } from "@/utils/tabs";
import { type IdolGame, idolGamePgn, movesPgn } from "./idolGames";
import { type IdolOpening, openingMoves } from "./idolsData";
import { pawnsFor, VERDICT_DEPTH, verdictCacheAtom, verdictKey, verdictOf } from "./idolVerdict";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Die Eröffnung aus der Liste, sonst eine einfache aus Name und Zügen. */
export function namedOpening(o: { name: string; moves: string[] }): NamedOpening {
    const key = o.moves.join(" ");
    return (
        allOpenings().find((n) => n.name === o.name && n.moves.join(" ") === key) ??
        allOpenings().find((n) => n.moves.join(" ") === key) ?? {
            eco: "",
            name: o.name,
            moves: o.moves,
        }
    );
}

/** Öffnet Züge oder eine Partie in einem neuen Analyse-Tab. */
export function useOpenOnBoard() {
    const setTabs = useSetAtom(tabsAtom);
    const setActiveTab = useSetAtom(activeTabAtom);
    const navigate = useNavigate();
    return {
        openMoves: async (name: string, moves: string[]) => {
            await createTab({
                tab: { name, type: "analysis" },
                setTabs,
                setActiveTab,
                pgn: movesPgn(moves),
            });
            void navigate({ to: "/" });
        },
        openGame: async (game: IdolGame) => {
            await createTab({
                tab: { name: `${game.white} - ${game.black}`, type: "analysis" },
                setTabs,
                setActiveTab,
                pgn: idolGamePgn(game),
            });
            void navigate({ to: "/" });
        },
    };
}

/** „Mit Coach lernen“: Coach-Tab öffnen, Eröffnung lernen mit dem Idol als Referenz. */
export function useLearnWithCoach() {
    const { t } = useTranslation();
    const [tabs, setTabs] = useAtom(tabsAtom);
    const setActiveTab = useSetAtom(activeTabAtom);
    const setOpen = useSetAtom(coachOpeningOpenAtom);
    const navigate = useNavigate();
    return async (
        opening: { name: string; moves: string[] },
        color: LineColor,
        player: string | null,
    ) => {
        const existing = tabs.find((tab) => tab.type === "coach");
        let id = existing?.value;
        if (existing) setActiveTab(existing.value);
        else
            id = await createTab({
                tab: { name: t("Coach.Card.Title"), type: "coach" },
                setTabs,
                setActiveTab,
            });
        if (!id) return;
        setOpen({
            tabId: id,
            step: "choose",
            preset: { opening: namedOpening(opening), color, player: player ?? undefined },
        });
        void navigate({ to: "/" });
    };
}

/** Stockfish-Urteil für eine Eröffnung, mit Speicher. */
export function useVerdict() {
    const engines = useAtomValue(enginesAtom);
    const power = useAtomValue(enginePowerAtom);
    const engine = useMemo(() => findStockfish(engines), [engines]);
    const [cache, setCache] = useAtom(verdictCacheAtom);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const running = useRef(false);

    const run = async (o: IdolOpening) => {
        if (!engine || running.current) return;
        const moves = openingMoves(o);
        const key = verdictKey(moves, o.color);
        running.current = true;
        setBusy(key);
        setError(null);
        try {
            const options = checkEngineOptions(engineOptions(engine.settings ?? undefined, power));
            // Nur die Endstellung zählt; die Engine sieht trotzdem den Zugweg
            const res = await commands.analyzeGame(
                "idol_verdict",
                engine.path,
                { t: "Depth", c: VERDICT_DEPTH },
                {
                    fen: START_FEN,
                    moves: uciMoves(moves),
                    annotateNovelties: false,
                    referenceDb: null,
                    reversed: false,
                },
                options,
            );
            if (res.status !== "ok") throw new Error(res.error);
            const last = res.data[res.data.length - 1]?.best[0];
            if (!last) throw new Error("no result");
            const pawns = pawnsFor(last.score, o.color);
            setCache((prev) => ({
                ...prev,
                [key]: { pawns, depth: last.depth, verdict: verdictOf(pawns) },
            }));
        } catch (e) {
            setError(String(e));
        } finally {
            running.current = false;
            setBusy(null);
        }
    };

    return { engine, cache, busy, error, run };
}
