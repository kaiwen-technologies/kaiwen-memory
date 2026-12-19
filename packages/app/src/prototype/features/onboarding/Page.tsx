import {
  formatDate,
  tKey,
  useTranslation,
  type ParseKeys,
} from "@kaiwen-technologies/i18n";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Label,
  Progress,
  ProgressLabel,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@kaiwen-technologies/ui";
import type { Workspace } from "@kaiwen-technologies/api-client";
import { CheckIcon } from "lucide-react";
import * as React from "react";
import { Link, useNavigate } from "react-router";
import { useLocale, useTheme } from "../../../state/appearance";
import { isThemePreference } from "../../../state/preferences";
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from "../../shell";

const STEPS = [
  "welcome",
  "intro",
  "preferences",
  "workspace",
  "localFirst",
  "privacy",
  "finish",
] as const;
type StepId = (typeof STEPS)[number];

const POINTS: Partial<Record<StepId, readonly string[]>> = {
  welcome: ["one", "two", "three"],
  intro: ["memory", "agents", "control"],
  localFirst: ["device", "offline", "noAccount", "export"],
  privacy: ["demo", "daemon", "device", "credentials", "vault"],
};

function Points({ step }: { step: StepId }) {
  const { t } = useTranslation();
  return (
    <ul className="flex list-disc flex-col gap-2 ps-5 text-sm">
      {(POINTS[step] ?? []).map((p) => (
        <li key={p}>
          {tKey(t, `product.onboarding.steps.${step}.points.${p}` as ParseKeys)}
        </li>
      ))}
    </ul>
  );
}

function Preferences() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const themes = [
    { value: "light", label: t("theme.light") },
    { value: "dark", label: t("theme.dark") },
    { value: "system", label: t("theme.system") },
  ];
  const locales = [
    { value: "en", label: t("locale.en") },
    { value: "tr", label: t("locale.tr") },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onb-locale">{t("locale.label")}</Label>
          <Select
            items={locales}
            value={locale}
            onValueChange={(v) => (v === "en" || v === "tr") && setLocale(v)}
          >
            <SelectTrigger id="onb-locale" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {locales.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onb-theme">{t("theme.label")}</Label>
          <Select
            items={themes}
            value={theme}
            onValueChange={(v) => isThemePreference(v) && setTheme(v)}
          >
            <SelectTrigger id="onb-theme" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {themes.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {t("product.onboarding.steps.preferences.note")}
      </p>
    </div>
  );
}

function WorkspaceChoice() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { workspaceId, setWorkspaceId } = useDemo();
  const workspaces = useProtoQuery<{ items: Workspace[] }>({
    operationId: "list_workspaces",
  });
  return (
    <div className="flex flex-col gap-3">
      <QueryBoundary query={workspaces} isEmpty={(d) => d.items.length === 0}>
        {(data) => (
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">
              {t("product.onboarding.steps.workspace.legend")}
            </legend>
            <RadioGroup
              value={
                data.items.some((w) => w.id === workspaceId) ? workspaceId : ""
              }
              onValueChange={(v) =>
                typeof v === "string" && v !== "" && setWorkspaceId(v)
              }
              aria-label={t("product.onboarding.steps.workspace.legend")}
            >
              {data.items.map((w) => (
                <div key={w.id} className="flex items-start gap-2">
                  <RadioGroupItem value={w.id} id={`onb-ws-${w.id}`} />
                  <Label
                    htmlFor={`onb-ws-${w.id}`}
                    className="flex flex-col items-start gap-0.5"
                  >
                    <span>{w.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {t("product.onboarding.steps.workspace.created", {
                        date: formatDate(locale, w.created_at, {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        }),
                      })}
                    </span>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
        )}
      </QueryBoundary>
      <p className="text-sm text-muted-foreground">
        {t("product.onboarding.steps.workspace.note")}
      </p>
    </div>
  );
}

function Finish() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { locale } = useLocale();
  const { workspaceId } = useDemo();
  const workspaces = useProtoQuery<{ items: Workspace[] }>({
    operationId: "list_workspaces",
  });
  const name =
    workspaces.data?.items.find((w) => w.id === workspaceId)?.name ??
    workspaceId;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">{t("product.onboarding.steps.finish.body")}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{t("locale.label")}</dt>
          <dd>{t(`locale.${locale}`)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("theme.label")}</dt>
          <dd>{t(`theme.${theme}`)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">
            {t("product.onboarding.steps.finish.workspace")}
          </dt>
          <dd>{name}</dd>
        </div>
      </dl>
    </div>
  );
}

function StepBody({ step }: { step: StepId }) {
  if (step === "preferences") return <Preferences />;
  if (step === "workspace") return <WorkspaceChoice />;
  if (step === "finish") return <Finish />;
  return <Points step={step} />;
}

/** `/app/welcome`: a first-run tour. It starts no daemon, asks for no credentials and creates no vault. */
export default function Page() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [index, setIndex] = React.useState(0);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const moved = React.useRef(false);
  const step = STEPS[index] ?? "welcome";
  const last = index === STEPS.length - 1;
  const position = t("product.onboarding.progress", {
    current: index + 1,
    total: STEPS.length,
  });

  React.useEffect(() => {
    // after the user moves, keyboard and screen-reader focus follows the new step heading
    if (moved.current) headingRef.current?.focus();
  }, [index]);

  return (
    <div className="flex flex-col" data-screen="onboarding">
      <PageHeader screen="onboarding" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ol
          aria-label={t("product.onboarding.stepper")}
          className="flex flex-wrap gap-x-4 gap-y-1 text-sm"
        >
          {STEPS.map((s, i) => (
            <li
              key={s}
              {...(i === index ? { "aria-current": "step" as const } : {})}
              className={
                i === index
                  ? "font-semibold"
                  : i < index
                    ? "text-foreground"
                    : "text-muted-foreground"
              }
            >
              <span className="inline-flex items-center gap-1">
                {i < index ? (
                  <CheckIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  <span aria-hidden="true">{i + 1}.</span>
                )}
                {t(`product.onboarding.steps.${s}.short`)}
              </span>
            </li>
          ))}
        </ol>
        <Progress value={((index + 1) / STEPS.length) * 100} max={100}>
          <ProgressLabel>{position}</ProgressLabel>
        </Progress>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="outline-none focus-visible:underline"
              >
                {t(`product.onboarding.steps.${step}.title`)}
              </h2>
            </CardTitle>
            <CardDescription>
              {t(`product.onboarding.steps.${step}.description`)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <StepBody step={step} />
          </CardContent>
          <CardFooter className="flex flex-wrap justify-between gap-2">
            <Button
              variant="outline"
              disabled={index === 0}
              onClick={() => {
                moved.current = true;
                setIndex((i) => Math.max(0, i - 1));
              }}
            >
              {t("product.onboarding.back")}
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              {last ? null : (
                <Link
                  className="text-sm underline underline-offset-4"
                  to="/app"
                >
                  {t("product.onboarding.skip")}
                </Link>
              )}
              {last ? (
                <Button onClick={() => void navigate("/app")}>
                  {t("product.onboarding.finish")}
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    moved.current = true;
                    setIndex((i) => Math.min(STEPS.length - 1, i + 1));
                  }}
                >
                  {t("product.onboarding.next")}
                </Button>
              )}
            </div>
          </CardFooter>
        </Card>
        <p role="status" aria-live="polite" className="sr-only">
          {`${position}: ${t(`product.onboarding.steps.${step}.title`)}`}
        </p>
      </div>
    </div>
  );
}
