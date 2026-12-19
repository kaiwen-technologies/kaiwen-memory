import type { Principal } from '@kaiwen-technologies/api-client';
import * as React from 'react';
import { useProtoQuery } from '../../shell';

/**
 * The display name of a principal. The list of principals is an administrator read, so under restricted access it is
 * refused: the id is shown instead and nothing about the refusal is surfaced.
 */
export function useActorName(): (id: string) => string {
  const query = useProtoQuery<{ items: Principal[] }>({ operationId: 'proto.list_principals' });
  const items = query.data?.items;
  return React.useCallback((id: string) => items?.find((p) => p.id === id)?.name ?? id, [items]);
}
