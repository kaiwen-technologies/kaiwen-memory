import { tKey, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Button,
  Kbd,
  Separator,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@kaiwen-technologies/ui';
import { SearchIcon } from 'lucide-react';
import * as React from 'react';
import { Outlet } from 'react-router';
import { useCommandPalette } from '../../state/command-provider';
import { AppSidebar } from './AppSidebar';
import { Breadcrumbs } from './Breadcrumbs';
import { PrototypeCommands } from './commands';
import { ContextSwitcher } from './ContextSwitcher';
import { useCurrentScreen } from './current';
import {
  AppearanceControls,
  DemoIndicator,
  ResetDemoButton,
  ScenarioNote,
  ScenarioSelect,
} from './DemoControls';

/** Marker used by `pnpm run fe:check-bundle` to prove the prototype is absent from production builds. */
export const PROTOTYPE_SENTINEL = 'kaiwen-prototype-sentinel';

/** Display-only hint; the actual shortcut is Mod+K (registered by the command provider). */
const SHORTCUT_HINT = 'Ctrl K';

function SearchTrigger() {
  const { t } = useTranslation();
  const { setOpen } = useCommandPalette();
  return (
    <Button
      variant="outline"
      size="sm"
      className="min-w-0 justify-start text-muted-foreground sm:w-56"
      aria-label={t('product.shell.header.searchLabel')}
      onClick={() => setOpen(true)}
    >
      <SearchIcon aria-hidden="true" />
      <span className="truncate">{t('product.shell.header.search')}</span>
      <Kbd className="ms-auto hidden sm:inline-flex">{SHORTCUT_HINT}</Kbd>
    </Button>
  );
}

/**
 * Application shell: sidebar, header (breadcrumbs, workspace and project context, search, theme, language,
 * scenario, reset) and the page outlet. The header also carries the demo indicator.
 */
export function AppShell() {
  const { t } = useTranslation();
  const current = useCurrentScreen();
  React.useEffect(() => {
    const title = current ? tKey(t, current.screen.titleKey) : t('product.shell.title');
    document.title = `${title} · ${t('app.name')}`;
  }, [current, t]);
  return (
    <div data-prototype={PROTOTYPE_SENTINEL} className="min-h-svh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-80 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
      >
        {t('app.skipToContent')}
      </a>
      <PrototypeCommands />
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset id="main" className="min-w-0">
          <div
            role="group"
            aria-label={t('product.shell.header.controls')}
            className="sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background/95 px-3 py-2 backdrop-blur"
          >
            <SidebarTrigger label={t('product.shell.nav.toggle')} />
            <Separator orientation="vertical" className="hidden h-5 sm:block" />
            <Breadcrumbs />
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <SearchTrigger />
              <ContextSwitcher />
              <ScenarioSelect />
              <AppearanceControls />
              <ResetDemoButton />
            </div>
            <div className="basis-full">
              <DemoIndicator />
              <ScenarioNote />
            </div>
          </div>
          <div className="min-w-0 flex-1 p-4 sm:p-6">
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}
