import { tKey, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Link } from 'react-router';
import { PROTOTYPE_BASE_PATH, buildPath, screenById } from '../routes';
import { useCurrentScreen } from './current';

interface Crumb {
  label: string;
  to?: string;
}

/** Breadcrumb of the current address: Demo / [parent] / screen / record. */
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
    <Breadcrumb aria-label={t('product.shell.breadcrumb.label')}>
      <BreadcrumbList>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <React.Fragment key={`${i}-${c.label}`}>
              <BreadcrumbItem>
                {last || !c.to ? (
                  <BreadcrumbPage>{c.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink render={<Link to={c.to} />}>{c.label}</BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {last ? null : <BreadcrumbSeparator />}
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
