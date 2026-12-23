import { tKey, useTranslation } from '@kaiwen-technologies/i18n';
import { StatusIndicator, type Status } from '@kaiwen-technologies/ui';
import * as React from 'react';
import { screenById, type Capability, type ScreenId } from '../routes';

const TONE: Record<Capability, Status> = {
  'implemented-backend': 'success',
  'mock-experience': 'info',
  experimental: 'warning',
  planned: 'neutral',
};

/** States how much of a screen is real (see `Capability`). Colour is never the only signal: icon plus text. */
export function CapabilityBadge({ capability }: { capability: Capability }) {
  const { t } = useTranslation();
  return (
    <StatusIndicator
      status={TONE[capability]}
      label={t(`product.shell.capability.${capability}`)}
      title={t(`product.shell.capability.descriptions.${capability}`)}
      data-capability={capability}
    />
  );
}

export interface PageHeaderProps {
  /** The screen whose title, description and capability are shown. */
  screen: ScreenId;
  /** Override the translated title (for a detail page: the record's name). */
  title?: string;
  description?: string;
  /** Primary actions of the page (buttons). */
  actions?: React.ReactNode;
}

/** The one h1 of every page, with its description, capability badge and an actions slot. */
export function PageHeader({ screen, title, description, actions }: PageHeaderProps) {
  const { t } = useTranslation();
  const def = screenById(screen);
  return (
    <header
      data-slot="page-header"
      className="flex flex-col gap-3 pb-2 md:flex-row md:items-start md:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight wrap-break-word">
            {title ?? tKey(t, def.titleKey)}
          </h1>
          <CapabilityBadge capability={def.capability} />
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {description ?? tKey(t, def.descriptionKey)}
        </p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 max-md:[&>*]:h-auto max-md:[&>*]:min-h-9 max-md:[&>*]:max-w-full max-md:[&>*]:shrink max-md:[&>*]:whitespace-normal">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
