import { useTranslation } from '@kaiwen-technologies/i18n';
import { EmptyState } from '@kaiwen-technologies/ui';
import { PageHeader } from './PageHeader';
import type { ScreenId } from '../routes';

/**
 * The placeholder every feature page starts as. A feature agent replaces `features/<id>/Page.tsx` with the real
 * screen; this component stays for screens that are not built yet.
 */
export function StubPage({ screen }: { screen: ScreenId }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col" data-screen={screen}>
      <PageHeader screen={screen} />
      <EmptyState
        title={t('product.shell.placeholder.label')}
        description={t('product.shell.placeholder.body')}
      />
    </div>
  );
}
