import { tKey, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  cn,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Link } from 'react-router';
import { PROTOTYPE_BASE_PATH, buildPath, screenById } from '../routes';
import { useCurrentScreen } from './current';

interface Crumb {
  label: string;
  to?: string;
}

/** Breadcrumb of the current address: Demo / [parent] / screen / record. A phone shows the last two, on one line. */
export function Breadcrumbs() {
  const { t } = useTranslation();
  const current = useCurrentScreen();
  const crumbs: Crumb[] = [{ label: t('product.shell.breadcrumb.root'), to: PROTOTYPE_BASE_PATH }];
  if (current) {
    const { screen, pattern, params } = current;
    const firstParam = Object.values(params)[0];
    const title = tKey(t, screen.titleKey);
    if (screen.parent) {
      const parent = screenById(screen.parent);
      crumbs.push({ label: tKey(t, parent.titleKey), to: parent.path });
      crumbs.push(
        firstParam
          ? { label: firstParam, to: buildPath(parent.extraPaths[0] ?? parent.path, params) }
          : { label: t('product.shell.breadcrumb.new') },
      );
      crumbs.push({ label: title });
    } else if (pattern !== screen.path) {
      crumbs.push({ label: title, to: screen.path });
      crumbs.push({ label: firstParam ?? t('product.shell.breadcrumb.new') });
    } else if (screen.id !== 'overview') {
      crumbs.push({ label: title });
    } else {
      crumbs.push({ label: title });
    }
  }
  return (
    <Breadcrumb
      aria-label={t('product.shell.breadcrumb.label')}
      className="max-sm:min-w-0 max-sm:flex-1"
    >
      <BreadcrumbList className="max-sm:flex-nowrap">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          const phone = i < crumbs.length - 2 ? 'max-sm:hidden' : 'max-sm:min-w-0';
          return (
            <React.Fragment key={`${i}-${c.label}`}>
              <BreadcrumbItem className={phone}>
                {last || !c.to ? (
                  <BreadcrumbPage className="max-sm:truncate">{c.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink className="max-sm:truncate" render={<Link to={c.to} />}>
                    {c.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {last ? null : (
                <BreadcrumbSeparator className={cn(i < crumbs.length - 2 && 'max-sm:hidden')} />
              )}
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
