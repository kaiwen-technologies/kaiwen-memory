import { tKey, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@kaiwen-technologies/ui';
import { BrainIcon, ChevronRightIcon } from 'lucide-react';
import * as React from 'react';
import { NavLink, useLocation } from 'react-router';
import { PROTOTYPE_BASE_PATH, screenById, type ScreenDef, type ScreenId } from '../routes';
import { AppearanceControls, RailAppearanceMenu } from './DemoControls';

function isActive(pathname: string, screen: ScreenDef): boolean {
  if (screen.path === PROTOTYPE_BASE_PATH) return pathname === PROTOTYPE_BASE_PATH;
  const base = screen.path;
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * What a first-time user needs is always visible; everything else is one click away under "Advanced" (open by
 * itself when the current page is inside it, and always open in the icon rail). No screen is removed: every route in
 * the registry is reachable from here, from the command palette and from the screens that link to it.
 */
const ESSENTIALS: readonly ScreenId[] = [
  'overview',
  'memories',
  'search',
  'history',
  'projects',
  'workspaces',
];
const ADVANCED: readonly ScreenId[] = [
  'graph',
  'activity',
  'branches',
  'conflicts',
  'impact',
  'agents',
  'sessions',
  'context',
  'operations',
  'retrieval',
  'backup',
  'diagnostics',
];
const ACCOUNT: readonly ScreenId[] = ['settings', 'privacy'];

function NavItems({ ids, pathname }: { ids: readonly ScreenId[]; pathname: string }) {
  const { t } = useTranslation();
  return (
    <>
      {ids.map((id) => {
        const screen = screenById(id);
        const title = tKey(t, screen.titleKey);
        const Icon = screen.icon;
        return (
          <SidebarMenuItem key={id}>
            <SidebarMenuButton
              isActive={isActive(pathname, screen)}
              tooltip={title}
              render={<NavLink to={screen.path} end={screen.path === PROTOTYPE_BASE_PATH} />}
            >
              <Icon aria-hidden="true" />
              <span>{title}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </>
  );
}

function Group({
  label,
  ids,
  pathname,
}: {
  label: string;
  ids: readonly ScreenId[];
  pathname: string;
}) {
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu aria-label={label}>
          <NavItems ids={ids} pathname={pathname} />
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function AdvancedGroup({ pathname }: { pathname: string }) {
  const { t } = useTranslation();
  const { state, isMobile } = useSidebar();
  const insideAdvanced = ADVANCED.some((id) => isActive(pathname, screenById(id)));
  // The group stays however the user left it while they move between pages: it opens when they navigate into an
  // Advanced page and is never closed by navigating elsewhere. The trigger is a plain disclosure button that always
  // works (aria-expanded comes from the collapsible), so it is never disabled.
  const [userOpen, setUserOpen] = React.useState(insideAdvanced);
  const [wasInside, setWasInside] = React.useState(insideAdvanced);
  if (insideAdvanced !== wasInside) {
    setWasInside(insideAdvanced);
    if (insideAdvanced) setUserOpen(true);
  }
  // The icon rail has no labels to fold, so it always shows the icons.
  const railOpen = state === 'collapsed' && !isMobile;
  const open = railOpen || userOpen;
  const label = t('product.shell.nav.groups.advanced');
  return (
    <Collapsible open={open} onOpenChange={setUserOpen}>
      <SidebarGroup>
        <CollapsibleTrigger className="group/advanced flex h-8 w-full items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 outline-hidden ring-sidebar-ring hover:text-sidebar-foreground focus-visible:ring-2 group-data-[collapsible=icon]:hidden">
          <span className="flex-1 text-left">{label}</span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 transition-transform group-data-[panel-open]/advanced:rotate-90"
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu aria-label={label}>
              <NavItems ids={ADVANCED} pathname={pathname} />
            </SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}

/**
 * Official shadcn Sidebar composition: collapsible to an icon rail on desktop (the official Ctrl/Cmd+B shortcut
 * works), a Sheet on small screens. Navigation comes from the route registry.
 */
export function AppSidebar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <Sidebar
      collapsible="icon"
      mobileTitle={t('product.shell.nav.mobileTitle')}
      mobileDescription={t('product.shell.nav.mobileDescription')}
    >
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5 font-semibold">
          <BrainIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="truncate group-data-[collapsible=icon]:hidden">{t('app.name')}</span>
        </div>
      </SidebarHeader>
      {/* the icon rail shows every screen, so it must scroll too (the base component stops scrolling there) */}
      <SidebarContent className="overflow-x-hidden group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto">
        <nav aria-label={t('product.shell.nav.label')} className="flex flex-col gap-2">
          <Group
            label={t('product.shell.nav.groups.essentials')}
            ids={ESSENTIALS}
            pathname={pathname}
          />
          <AdvancedGroup pathname={pathname} />
          <Group label={t('product.shell.nav.groups.system')} ids={ACCOUNT} pathname={pathname} />
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <div className="flex flex-col gap-2 px-2 group-data-[collapsible=icon]:hidden">
          <div className="flex gap-2 [&>*]:min-w-0 [&>*]:flex-1">
            <AppearanceControls />
          </div>
          <p className="text-xs text-sidebar-foreground/70">{t('product.shell.menu.userRole')}</p>
        </div>
        <RailAppearanceMenu />
      </SidebarFooter>
      <SidebarRail label={t('product.shell.nav.rail')} />
    </Sidebar>
  );
}
