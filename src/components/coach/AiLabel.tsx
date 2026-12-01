import { Badge, Tooltip } from "@mantine/core";
import { useTranslation } from "react-i18next";

// Hinweis auf KI-Text (EU AI Act, Art. 50): Wer liest, was JBL sagt, soll
// sehen, dass Claude den Satz formuliert hat. Bewusst dezent: ein kleines
// graues „KI“ am Ende des Textes, der ganze Satz als Tooltip und für
// Screenreader. Die Coach-Einführung erklärt das Zeichen einmal.
// Nur ein Span, damit es mitten in einem Text-Absatz stehen darf.
export default function AiLabel() {
  const { t } = useTranslation();
  return (
    <Tooltip label={t("Coach.Ai.Label")} withArrow>
      <Badge
        component="span"
        size="xs"
        variant="light"
        color="gray"
        radius="sm"
        aria-label={t("Coach.Ai.Label")}
        style={{ verticalAlign: "middle", cursor: "help", opacity: 0.8 }}
      >
        {t("Coach.Ai.Badge")}
      </Badge>
    </Tooltip>
  );
}
