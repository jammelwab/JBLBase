import { Box } from "@mantine/core";
import { useViewportSize } from "@mantine/hooks";
import { IconArrowsDiagonal2 } from "@tabler/icons-react";
import { type PointerEvent as ReactPointerEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BOARD_SCALE_MAX,
  BOARD_SCALE_MIN,
  type BoardSizeView,
  clampScale,
  useBoardScale,
} from "@/state/boardSize";
import classes from "./BoardResize.module.css";

/**
 * Griff unten rechts am Brett (1.2.61): Ziehen macht das Brett größer oder
 * kleiner, Doppelklick setzt es auf die normale Größe zurück. Die Größe wird
 * pro Fenster gespeichert. Das Elternelement muss `position: relative` haben,
 * seine Breite ist die Brettgröße.
 *
 * `centered`: das Brett wächst nach beiden Seiten (mittig ausgerichtet), dann
 * bewegt sich der Griff nur halb so weit wie die Größe sich ändert.
 */
export function BoardResizeHandle({
  view,
  centered = false,
  minScale = BOARD_SCALE_MIN,
  maxScale = BOARD_SCALE_MAX,
}: {
  view: BoardSizeView;
  centered?: boolean;
  minScale?: number;
  maxScale?: number;
}) {
  const { t } = useTranslation();
  const [stored, setScale] = useBoardScale(view);
  const scale = clampScale(stored, minScale, maxScale);
  const [dragging, setDragging] = useState(false);

  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    const board = handle.parentElement;
    const startSize = board?.getBoundingClientRect().width ?? 0;
    if (startSize <= 0) return;
    handle.setPointerCapture(e.pointerId);
    setDragging(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const startScale = scale;
    const factor = centered ? 2 : 1;
    const move = (ev: PointerEvent) => {
      const delta = (ev.clientX - startX + (ev.clientY - startY)) / 2;
      const nextSize = startSize + delta * factor;
      setScale(clampScale((startScale * nextSize) / startSize, minScale, maxScale));
    };
    const stop = () => {
      setDragging(false);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };

  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  return (
    <>
      {dragging && <div className={classes.badge}>{Math.round(scale * 100)} %</div>}
      <div
        className={classes.grip}
        data-dragging={dragging || undefined}
        data-testid="board-resize"
        title={t("Board.Resize")}
        aria-label={t("Board.Resize")}
        role="separator"
        onPointerDown={startResize}
        tabIndex={0}
        aria-valuenow={Math.round(scale * 100)}
        aria-valuemin={Math.round(minScale * 100)}
        aria-valuemax={Math.round(maxScale * 100)}
        onKeyDown={(e) => {
          // Tastatur: Pfeile oder +/- ändern um 5 %, Pos1/0 setzt zurück
          const step = {
            ArrowUp: 0.05,
            ArrowRight: 0.05,
            "+": 0.05,
            ArrowDown: -0.05,
            ArrowLeft: -0.05,
            "-": -0.05,
          }[e.key];
          if (step !== undefined) setScale(clampScale(scale + step, minScale, maxScale));
          else if (e.key === "Home" || e.key === "0") setScale(clampScale(1, minScale, maxScale));
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setScale(1);
        }}
        onClick={stop}
        onMouseDown={stop}
        onWheel={stop}
        onContextMenu={stop}
      >
        <IconArrowsDiagonal2 size={12} style={{ transform: "rotate(90deg)" }} />
      </div>
    </>
  );
}

/**
 * Brett mit fester Grundgröße (Coach, Rivalität …): `base` mal Faktor, aber nie
 * größer als das Fenster der App erlaubt.
 */
export function useScaledBoardSize(
  view: BoardSizeView,
  base: number,
  reserve = 160,
): { size: number; maxScale: number } {
  const [scale] = useBoardScale(view);
  const { width, height } = useViewportSize();
  const limit = width > 0 && height > 0 ? Math.min(width - 80, height - reserve) : Infinity;
  // Kleiner machen geht immer, größer nur so weit, wie Platz ist
  const maxScale = Math.min(BOARD_SCALE_MAX, Math.max(1, limit / base));
  return { size: Math.round(base * Math.min(scale, maxScale)), maxScale };
}

export function ScalableBoardBox({
  view,
  base,
  reserve,
  centered = false,
  children,
}: {
  view: BoardSizeView;
  base: number;
  reserve?: number;
  centered?: boolean;
  children: ReactNode;
}) {
  const { size, maxScale } = useScaledBoardSize(view, base, reserve);
  return (
    <Box pos="relative" w={size} h={size} style={{ flexShrink: 0 }}>
      {children}
      <BoardResizeHandle view={view} centered={centered} maxScale={maxScale} />
    </Box>
  );
}
