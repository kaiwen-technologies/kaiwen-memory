import { tKey, useTranslation } from '@kaiwen-technologies/i18n';
import {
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
} from '@kaiwen-technologies/ui';
import { BrainIcon } from 'lucide-react';
import { NavLink, useLocation } from 'react-router';
import { NAV_GROUPS, PROTOTYPE_BASE_PATH, navScreens, type ScreenDef } from '../routes';

function isActive(pathname: string, screen: ScreenDef): boolean {
  if (screen.path === PROTOTYPE_BASE_PATH) return pathname === PROTOTYPE_BASE_PATH;
  const base = screen.path;
  return pathname === base || pathname.startsWith(`${base}/`);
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
      <SidebarContent>
        <nav aria-label={t('product.shell.nav.label')} className="flex flex-col gap-2">
          {NAV_GROUPS.map((group) => {
            const label = t(`product.shell.nav.groups.${group}`);
            return (
              <SidebarGroup key={group}>
                <SidebarGroupLabel>{label}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu aria-label={label}>
                    {navScreens(group).map((screen) => {
                      const title = tKey(t, screen.titleKey);
                      const Icon = screen.icon;
                      const active = isActive(pathname, screen);
                      return (
                        <SidebarMenuItem key={screen.id}>
                          <SidebarMenuButton
                            isActive={active}
                            tooltip={title}
                            render={
                              <NavLink to={screen.path} end={screen.path === PROTOTYPE_BASE_PATH} />
                            }
                          >
                            <Icon aria-hidden="true" />
                            <span>{title}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 text-xs text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">
          {t('product.shell.menu.userRole')}
        </p>
      </SidebarFooter>
      <SidebarRail label={t('product.shell.nav.rail')} />
    </Sidebar>
  );
}
