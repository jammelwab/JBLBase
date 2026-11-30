import { useAtomValue } from "jotai";
import { useMemo } from "react";
import useSWR from "swr";
import { loadOwnRepertoires, pickRepertoire } from "@/components/coach/coachPlan";
import { repertoireVersionAtom, useMainOwner } from "@/utils/repertoires";

/** Das eigene Hauptrepertoire für die Farbe (sonst das größte), wie beim Coach. */
export function useRivalRepertoire(color: "white" | "black") {
    const version = useAtomValue(repertoireVersionAtom);
    const owner = useMainOwner();
    const { data } = useSWR(["rivalry-repertoires", version], loadOwnRepertoires, {
        revalidateOnFocus: false,
    });
    return useMemo(() => (data ? pickRepertoire(data, color, owner) : null), [data, color, owner]);
}
