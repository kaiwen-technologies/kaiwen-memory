import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  DisconnectedState,
  EmptyState,
  ErrorState,
  LoadingState,
  PermissionDeniedState,
} from '@kaiwen-technologies/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ApiCallError } from '@kaiwen-technologies/api-client';
import * as React from 'react';

export interface QueryBoundaryProps<T> {
  query: UseQueryResult<T, ApiCallError>;
  /** True when the data holds nothing to show; renders the empty state. */
  isEmpty?: (data: T) => boolean;
  /** Replace the default empty state (e.g. with a call to action). */
  empty?: React.ReactNode;
  loadingRows?: number;
  children: (data: T) => React.ReactNode;
}

/**
 * Maps the state of a read to the shared state components. An unreachable daemon is a DisconnectedState (never an
 * empty list); FORBIDDEN is a permission state that shows no counts; NOT_FOUND is deliberately the same answer for
 * "missing" and "not visible"; MEMORY_REDACTED says the content is gone.
 */
export function QueryBoundary<T>({
  query,
  isEmpty,
  empty,
  loadingRows,
  children,
}: QueryBoundaryProps<T>) {
  const { t } = useTranslation();
  if (query.isPending)
    return <LoadingState label={t('product.shell.states.loading')} rows={loadingRows ?? 3} />;
  if (query.isError) {
    const e = query.error;
    const retry = {
      retryLabel: t('product.shell.states.retry'),
      onRetry: () => void query.refetch(),
    };
    if (e.code === 'DAEMON_UNAVAILABLE')
      return (
        <DisconnectedState
          title={t('product.shell.states.disconnectedTitle')}
          description={t('product.shell.states.disconnectedBody')}
          {...retry}
        />
      );
    if (e.code === 'FORBIDDEN' || e.code === 'UNAUTHENTICATED')
      return (
        <PermissionDeniedState
          title={t('product.shell.states.forbiddenTitle')}
          description={t('product.shell.states.forbiddenBody')}
        />
      );
    if (e.code === 'NOT_FOUND')
      return (
        <EmptyState
          title={t('product.shell.states.notFoundTitle')}
          description={t('product.shell.states.notFoundBody')}
        />
      );
    if (e.code === 'MEMORY_REDACTED')
      return (
        <EmptyState
          title={t('product.shell.states.redactedTitle')}
          description={t('product.shell.states.redactedBody')}
        />
      );
    return (
      <ErrorState
        title={t('product.shell.states.errorTitle')}
        description={t('product.shell.states.errorBody')}
        code={e.code}
        {...retry}
      />
    );
  }
  if (isEmpty?.(query.data))
    return (
      empty ?? (
        <EmptyState
          title={t('product.shell.states.emptyTitle')}
          description={t('product.shell.states.emptyBody')}
        />
      )
    );
  return <>{children(query.data)}</>;
}
