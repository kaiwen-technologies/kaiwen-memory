import type { Workspace } from '@kaiwen-technologies/api-client';
import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  EmptyState,
  LoadingState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kaiwen-technologies/ui';
import { EyeOffIcon } from 'lucide-react';
import * as React from 'react';
import type { PrivacyCoverState } from '../../state/privacy-boundary';
import { DemoBar } from './DemoControls';
import { useDemo } from './DemoContext';
import { useProtoQuery } from './hooks';

/** Replaces the whole shell while content may not be shown. It names no record, project or current workspace. */
export function PrivacyCover({ state }: { state: PrivacyCoverState }) {
  const { t } = useTranslation();
  React.useEffect(() => {
    document.title = t('app.name');
  }, [t]);
  return (
    <div className="flex min-h-svh flex-col" data-privacy-state={state}>
      <DemoBar />
      <main id="main" className="flex flex-1 items-center justify-center p-6">
        <h1 className="sr-only">{t('app.name')}</h1>
        {state === 'checking' || state === 'hidden' ? (
          <LoadingState variant="spinner" label={t('product.shell.privacy.checking')} />
        ) : (
          <EmptyState
            icon={<EyeOffIcon aria-hidden="true" />}
            title={t(`product.shell.privacy.${state}Title`)}
            description={t(`product.shell.privacy.${state}Body`)}
            {...(state === 'refused' ? { action: <OtherWorkspace /> } : {})}
          />
        )}
      </main>
    </div>
  );
}

/** Access to the open workspace ended, so the way out is another one. */
function OtherWorkspace() {
  const { t } = useTranslation();
  const { workspaceId, setWorkspaceId } = useDemo();
  const query = useProtoQuery<{ items: Workspace[] }>({ operationId: 'list_workspaces' });
  const items = (query.data?.items ?? [])
    .filter((w) => w.id !== workspaceId)
    .map((w) => ({ value: w.id, label: w.name }));
  return (
    <Select
      items={items}
      value={null}
      onValueChange={(id: string | null) => {
        if (id) setWorkspaceId(id);
      }}
    >
      <SelectTrigger aria-label={t('product.shell.privacy.otherWorkspace')} size="sm">
        <SelectValue placeholder={t('product.shell.privacy.otherWorkspace')} />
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
