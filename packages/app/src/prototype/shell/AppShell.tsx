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
import { DemoBar } from './DemoControls';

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
      className="ms-auto min-w-0 justify-center px-2 text-muted-foreground sm:w-56 sm:justify-start sm:px-2.5"
      aria-label={t('product.shell.header.searchLabel')}
      onClick={() => setOpen(true)}
    >
      <SearchIcon aria-hidden="true" />
      <span className="hidden truncate sm:inline">{t('product.shell.header.search')}</span>
      <Kbd className="ms-auto hidden sm:inline-flex">{SHORTCUT_HINT}</Kbd>
    </Button>
  );
}

/**
 * Application shell: sidebar, a separate demo bar (indicator, scenario, reset: prototype-only), the product header
 * (breadcrumbs, search, workspace and project context) and the page outlet. Theme and language live in the sidebar.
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
          <DemoBar />
          <div
            role="group"
            aria-label={t('product.shell.header.controls')}
            className="z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-3 py-2 sm:sticky sm:top-0"
          >
            <SidebarTrigger label={t('product.shell.nav.toggle')} />
            <Separator orientation="vertical" className="hidden h-5 sm:block" />
            <Breadcrumbs />
            <SearchTrigger />
            <div className="basis-full sm:basis-auto">
              <ContextSwitcher />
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
