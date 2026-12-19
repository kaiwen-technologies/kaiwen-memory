import { useTranslation } from "@kaiwen-technologies/i18n";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
} from "@kaiwen-technologies/ui";

/** What the project screens do not do, said plainly (create exists in the daemon API but is not served here). */
export function Unsupported() {
  const { t } = useTranslation();
  const items = ["create", "rename", "archive", "move"] as const;
  return (
    <Alert>
      <AlertTitle>{t("product.projects.unsupported.title")}</AlertTitle>
      <AlertDescription>
        <p>{t("product.projects.unsupported.body")}</p>
        <ul
          className="mt-2 flex flex-wrap gap-2"
          aria-label={t("product.projects.unsupported.title")}
        >
          {items.map((i) => (
            <li key={i}>
              <Badge variant="outline">
                {t(`product.projects.unsupported.items.${i}`)}
              </Badge>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
