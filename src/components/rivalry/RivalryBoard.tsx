import type { DrawBrushes, DrawShape } from "@lichess-org/chessground/draw";
import type { Key } from "@lichess-org/chessground/types";
import { ActionIcon, Box, Group, Text, Tooltip } from "@mantine/core";
import { IconArrowBackUp, IconPlayerSkipBack } from "@tabler/icons-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Chessground } from "@/chessground/Chessground";
import { boardMoves, lineText, playLine, sanToSquares, squaresToSan } from "@/utils/gamesTree";
import { BoardResizeHandle, useScaledBoardSize } from "../boards/BoardResize";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// Pfeilfarben der Rivalität: grün wie das Repertoire auf der Brettvorschau,
// rot für Abweichungen des Gegners, lila für seine Züge gegen andere
export const ARROW_COLORS = {
  repertoire: "#15781b",
  deviation: "#e03131",
  others: "#9c36b5",
  a: "#1c7ed6",
  b: "#f76707",
} as const;

const BRUSHES = {
  repertoire: { key: "rv", color: ARROW_COLORS.repertoire, opacity: 0.9, lineWidth: 12 },
  deviation: { key: "rd", color: ARROW_COLORS.deviation, opacity: 0.9, lineWidth: 12 },
  others: { key: "ro", color: ARROW_COLORS.others, opacity: 0.85, lineWidth: 5 },
  a: { key: "ra", color: ARROW_COLORS.a, opacity: 0.8, lineWidth: 10 },
  b: { key: "rb", color: ARROW_COLORS.b, opacity: 0.8, lineWidth: 10 },
} as unknown as DrawBrushes;

export type BoardArrow = { san: string; brush: keyof typeof ARROW_COLORS; width?: number };

export function ArrowIcon({ color }: { color: string }) {
  return (
    <svg width="18" height="10" viewBox="0 0 18 10" style={{ flexShrink: 0 }}>
      <line x1="1" y1="5" x2="12" y2="5" stroke={color} strokeWidth="3" />
      <path d="M11,1 L17,5 L11,9 z" fill={color} />
    </svg>
  );
}

/**
 * Brett der Rivalität: zeigt die Stellung nach `line`, Pfeile und lässt
 * weiterziehen. Darunter die Zugfolge mit Zurück und Anfang.
 */
export default function RivalryBoard({
  line,
  orientation,
  arrows,
  onLine,
  size: base = 420,
}: {
  line: string[];
  orientation: "white" | "black";
  arrows: BoardArrow[];
  onLine: (line: string[]) => void;
  size?: number;
}) {
  const { t } = useTranslation();
  const { size, maxScale } = useScaledBoardSize("rivalry", base);
  const { fen, lastMove } = useMemo(() => playLine(START_FEN, line), [line]);
  const { turn, dests } = useMemo(() => boardMoves(fen), [fen]);
  const shapes = useMemo(() => {
    const out: DrawShape[] = [];
    for (const a of arrows) {
      const squares = sanToSquares(fen, a.san);
      if (squares) out.push({ orig: squares[0] as Key, dest: squares[1] as Key, brush: a.brush });
    }
    return out;
  }, [fen, arrows]);

  return (
    <Box w={size} style={{ flexShrink: 0 }}>
      <Box w={size} h={size} pos="relative">
        <Chessground
          coordinates
          turnColor={turn}
          movable={{
            free: false,
            color: turn,
            dests: dests as never,
            showDests: true,
            events: {
              after: (orig, dest) => {
                const san = squaresToSan(fen, orig, dest);
                if (san) onLine([...line, san]);
              },
            },
          }}
          fen={fen}
          orientation={orientation}
          lastMove={lastMove ? (lastMove as Key[]) : undefined}
          drawable={{ enabled: false, visible: true, autoShapes: shapes, brushes: BRUSHES }}
        />
        <BoardResizeHandle view="rivalry" maxScale={maxScale} />
      </Box>
      <Group gap={4} mt={6} wrap="nowrap" align="flex-start">
        <Tooltip label={t("Rivalry.Board.Start")}>
          <ActionIcon
            variant="default"
            size="sm"
            disabled={line.length === 0}
            onClick={() => onLine([])}
            aria-label={t("Rivalry.Board.Start")}
          >
            <IconPlayerSkipBack size="0.9rem" />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("Rivalry.Board.Back")}>
          <ActionIcon
            variant="default"
            size="sm"
            disabled={line.length === 0}
            onClick={() => onLine(line.slice(0, -1))}
            aria-label={t("Rivalry.Board.Back")}
          >
            <IconArrowBackUp size="0.9rem" />
          </ActionIcon>
        </Tooltip>
        <Text size="sm" c={line.length ? undefined : "dimmed"} style={{ flex: 1 }}>
          {line.length ? lineText(line, 0, "...") : t("Rivalry.Board.StartPosition")}
        </Text>
      </Group>
    </Box>
  );
}
