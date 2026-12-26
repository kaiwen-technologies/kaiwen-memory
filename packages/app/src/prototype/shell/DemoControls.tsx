import { tKey, useTranslation, type ParseKeys } from '@kaiwen-technologies/i18n';
import {
  Button,
  ConfirmationDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  StatusIndicator,
  toast,
} from '@kaiwen-technologies/ui';
import { EyeOffIcon, PaletteIcon, RotateCcwIcon } from 'lucide-react';
import * as React from 'react';
import { useLocale, useTheme } from '../../state/appearance';
import { isThemePreference } from '../../state/preferences';
import { useDaemonConnection } from '../../state/platform';
import {
  useHasPrivacyBoundary,
  usePrivacyEpisodes,
  type PrivacyEpisode,
} from '../../state/privacy-boundary';
import {
  DELAYED_CHANGE_MS,
  PRIVACY_SIGNAL_MODES,
  SCENARIO_IDS,
  isPrivacySignalMode,
  isScenarioId,
} from '../data/scenarios';
import { useDemo } from './DemoContext';

/**
 * The environment indicator. It always says this is a demo on synthetic data without a daemon: it never claims a
 * real connection, whatever the scenario. A simulated outage is shown as an additional, clearly "simulated" badge.
 */
export function DemoIndicator() {
  const { t } = useTranslation();
  const connection = useDaemonConnection();
  return (
    <div
      role="status"
      aria-label={t('product.shell.demo.label')}
      title={t('product.shell.demo.tooltip')}
      data-slot="demo-indicator"
      className="flex flex-wrap items-center gap-1.5"
    >
      <StatusIndicator status="info" label={t('product.shell.demo.indicator')} />
      {connection.state === 'unavailable' ? (
        <StatusIndicator status="danger" label={t('product.shell.demo.unreachable')} />
      ) : null}
    </div>
  );
}

export function ScenarioSelect() {
  const { t } = useTranslation();
  const { scenario, setScenario } = useDemo();
  const items = SCENARIO_IDS.map((id) => ({
    value: id,
    label: t(`product.shell.scenario.${id}`),
  }));
  return (
    <Select
      items={items}
      value={scenario}
      onValueChange={(v) => {
        if (isScenarioId(v)) setScenario(v);
      }}
    >
      <SelectTrigger aria-label={t('product.shell.scenario.label')} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Desktop build only: simulates what the daemon's privacy change signal can do. */
export function PrivacySignalMenu() {
  const { t } = useTranslation();
  const { store, workspaceId, generation } = useDemo();
  const [mode, setMode] = React.useState(store.privacySignal);
  const [seen, setSeen] = React.useState(generation);
  if (seen !== generation) {
    setSeen(generation);
    setMode(store.privacySignal);
  }
  if (!useHasPrivacyBoundary()) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="sm" />}
        data-slot="privacy-signal"
      >
        <EyeOffIcon aria-hidden="true" />
        {t('product.shell.privacy.signal')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('product.shell.privacy.change')}</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => store.simulateRedaction(workspaceId)}>
            {t('product.shell.privacy.changeNow')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setTimeout(() => store.simulateRedaction(workspaceId), DELAYED_CHANGE_MS);
            }}
          >
            {t('product.shell.privacy.changeLater')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('product.shell.privacy.answers')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mode}
            onValueChange={(v) => {
              if (!isPrivacySignalMode(v)) return;
              store.setPrivacySignal(v);
              setMode(v);
            }}
          >
            {PRIVACY_SIGNAL_MODES.map((v) => (
              <DropdownMenuRadioItem key={v} value={v}>
                {t(`product.shell.privacy.mode.${v}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <PrivacyEpisodes />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One result for each real sleep, lock or minimising that a person tried. */
function PrivacyEpisodes() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const episodes = usePrivacyEpisodes();
  const time = (at: number) =>
    new Date(at).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      hour12: false,
    });
  const verdict = (e: PrivacyEpisode) => {
    if (e.late) return { status: 'danger', label: t('product.shell.privacy.result.late') } as const;
    // without a pause, as with a lock, the page cannot know what came first
    if (e.pausedMs === 0)
      return { status: 'info', label: t('product.shell.privacy.result.hidden') } as const;
    return { status: 'success', label: t('product.shell.privacy.result.inTime') } as const;
  };
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t('product.shell.privacy.results')}</DropdownMenuLabel>
      <div className="flex max-w-80 flex-col gap-2 px-2 pb-1.5 text-sm">
        {episodes.length === 0 ? (
          <p className="text-muted-foreground">{t('product.shell.privacy.result.none')}</p>
        ) : (
          <ol className="flex flex-col gap-2" data-slot="privacy-results">
            {[...episodes].reverse().map((e) => (
              <li key={e.hiddenAt} className="flex flex-col gap-0.5">
                <StatusIndicator {...verdict(e)} />
                <span className="tabular-nums text-muted-foreground">
                  {t('product.shell.privacy.result.hiddenAt', {
                    time: time(e.hiddenAt),
                  })}
                </span>
                {e.pausedMs > 0 ? (
                  <span className="tabular-nums text-muted-foreground">
                    {t('product.shell.privacy.result.paused', {
                      seconds: Math.round(e.pausedMs / 1000),
                    })}
                  </span>
                ) : null}
                <span className="tabular-nums text-muted-foreground">
                  {e.contentAt === undefined
                    ? t('product.shell.privacy.result.stillHidden')
                    : t('product.shell.privacy.result.contentAt', {
                        time: time(e.contentAt),
                      })}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="text-xs text-muted-foreground">{t('product.shell.privacy.result.note')}</p>
      </div>
    </DropdownMenuGroup>
  );
}

export function ResetDemoButton() {
  const { t } = useTranslation();
  const { resetDemo } = useDemo();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <RotateCcwIcon aria-hidden="true" />
        {t('product.shell.menu.reset')}
      </Button>
      <ConfirmationDialog
        open={open}
        onOpenChange={setOpen}
        title={t('product.shell.menu.resetTitle')}
        description={t('product.shell.menu.resetBody')}
        confirmLabel={t('product.shell.menu.resetConfirm')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => {
          resetDemo();
          toast.add({ title: t('product.shell.menu.resetDone') });
        }}
      />
    </>
  );
}

/** Theme (light, dark, system) and language (English, Turkish) selectors; the same preferences as everywhere. */
export function AppearanceControls() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const themes = [
    { value: 'light', label: t('theme.light') },
    { value: 'dark', label: t('theme.dark') },
    { value: 'system', label: t('theme.system') },
  ];
  const locales = [
    { value: 'en', label: t('locale.en') },
    { value: 'tr', label: t('locale.tr') },
  ];
  return (
    <>
      <Select
        items={themes}
        value={theme}
        onValueChange={(v) => {
          if (isThemePreference(v)) setTheme(v);
        }}
      >
        <SelectTrigger aria-label={t('theme.label')} size="sm">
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
      <Select
        items={locales}
        value={locale}
        onValueChange={(v) => {
          if (v === 'en' || v === 'tr') setLocale(v);
        }}
      >
        <SelectTrigger aria-label={t('locale.label')} size="sm">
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
    </>
  );
}

/**
 * Theme and language for the collapsed icon rail: one icon that opens a menu, instead of two selects that do not fit.
 * Same preferences and same labels as the expanded sidebar.
 */
export function RailAppearanceMenu() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const label = t('product.shell.menu.appearance');
  return (
    <SidebarMenu className="hidden group-data-[collapsible=icon]:flex">
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton tooltip={label} aria-label={label} />}>
            <PaletteIcon aria-hidden="true" />
            <span>{label}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end" className="min-w-44">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('theme.label')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={theme}
                onValueChange={(v) => {
                  if (isThemePreference(v)) setTheme(v);
                }}
              >
                {(['light', 'dark', 'system'] as const).map((v) => (
                  <DropdownMenuRadioItem key={v} value={v}>
                    {t(`theme.${v}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('locale.label')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={locale}
                onValueChange={(v) => {
                  if (v === 'en' || v === 'tr') setLocale(v);
                }}
              >
                {(['en', 'tr'] as const).map((v) => (
                  <DropdownMenuRadioItem key={v} value={v}>
                    {t(`locale.${v}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** Short description of the selected scenario (what it simulates). */
export function ScenarioNote() {
  const { t } = useTranslation();
  const { scenario } = useDemo();
  return (
    <p className="sr-only" data-slot="scenario-note">
      {tKey(t, `product.shell.scenario.descriptions.${scenario}` as ParseKeys)}
    </p>
  );
}

/**
 * The demo strip: everything that belongs to the mock environment and not to the product (the indicator, the scenario
 * selector and the reset). It sits above the product header with its own muted, dashed look so it is never mistaken for
 * product navigation or actions.
 */
export function DemoBar() {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('product.shell.demo.controlsLabel')}
      data-slot="demo-bar"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-dashed bg-muted/50 px-3 py-1.5"
    >
      <DemoIndicator />
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <PrivacySignalMenu />
        <ScenarioSelect />
        <ResetDemoButton />
      </div>
      <ScenarioNote />
    </div>
  );
}
