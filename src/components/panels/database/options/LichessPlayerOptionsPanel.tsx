import { Group, Stack } from "@mantine/core";
import { MonthPickerInput } from "@mantine/dates";
import {
  IconChevronRight,
  IconChevronsRight,
  IconClockHour4,
  IconFlame,
  IconHourglassHigh,
  IconSend,
} from "@tabler/icons-react";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { match } from "ts-pattern";
import ToggleButtonGroup, {
  type ToggleButtonGroupOption,
} from "@/components/common/ToggleButtonGroup";
import { lichessPlayerOptionsAtom } from "@/state/atoms";
import { capitalize } from "@/utils/format";
import { MIN_DATE } from "@/utils/lichess/api";
import type { LichessGameSpeed } from "@/utils/lichess/explorer";

type Mode = "rated" | "casual";

// Filters for one Lichess player's games: time controls, rated/casual and period.
// Name and colour sit in the panel header.
const LichessPlayerOptionsPanel = () => {
  const { t } = useTranslation();
  const [options, setOptions] = useAtom(lichessPlayerOptionsAtom);

  const timeControls: LichessGameSpeed[] = [
    "ultraBullet",
    "bullet",
    "blitz",
    "rapid",
    "classical",
    "correspondence",
  ];

  // Keeps at least one entry selected, like the other explorer filters
  function toggle<T>(list: T[] | undefined, value: T): T[] {
    const next = [...(list ?? [])];
    const index = next.indexOf(value);
    if (index >= 0) {
      if (next.length > 1) next.splice(index, 1);
    } else {
      next.push(value);
    }
    return next;
  }

  function mapTimeControl(speed: LichessGameSpeed): ToggleButtonGroupOption<LichessGameSpeed> {
    const name = `${speed.charAt(0).toUpperCase()}${speed.slice(1)}`;
    const icon = match(speed)
      .with("ultraBullet", () => <IconChevronsRight />)
      .with("bullet", () => <IconChevronRight />)
      .with("blitz", () => <IconFlame />)
      .with("rapid", () => <IconHourglassHigh />)
      .with("classical", () => <IconClockHour4 />)
      .with("correspondence", () => <IconSend />)
      .exhaustive();
    return {
      content: icon,
      name: t(`TimeControl.${capitalize(name)}`),
      value: speed,
      isToggled: (options.speeds ?? []).includes(speed),
    };
  }

  const modes: ToggleButtonGroupOption<Mode>[] = (["rated", "casual"] as Mode[]).map((mode) => ({
    content: (
      <span>
        {mode === "rated" ? t("Board.Database.Player.Rated") : t("Board.Database.Player.Casual")}
      </span>
    ),
    name: mode,
    value: mode,
    isToggled: (options.modes ?? ["rated", "casual"]).includes(mode),
  }));

  return (
    <Stack justify="flex-start">
      <ToggleButtonGroup
        label={t("Board.Database.TimeControl")}
        options={timeControls.map(mapTimeControl)}
        toggleOption={(speed) => setOptions({ ...options, speeds: toggle(options.speeds, speed) })}
        minButtonWidth="9ch"
        includeTooltips
      />
      <ToggleButtonGroup
        label={t("Board.Database.Player.Mode")}
        options={modes}
        toggleOption={(mode) =>
          setOptions({ ...options, modes: toggle(options.modes ?? ["rated", "casual"], mode) })
        }
        minButtonWidth="12ch"
      />
      <Group grow>
        <MonthPickerInput
          label={t("Common.Since")}
          placeholder={t("Common.PickDate")}
          value={options.since}
          minDate={MIN_DATE}
          maxDate={new Date()}
          onChange={(value) =>
            setOptions({ ...options, since: value ? new Date(value) : undefined })
          }
          clearable
        />
        <MonthPickerInput
          label={t("Common.Until")}
          placeholder={t("Common.PickDate")}
          value={options.until}
          minDate={MIN_DATE}
          maxDate={new Date()}
          onChange={(value) =>
            setOptions({ ...options, until: value ? new Date(value) : undefined })
          }
          clearable
        />
      </Group>
    </Stack>
  );
};

export default LichessPlayerOptionsPanel;
