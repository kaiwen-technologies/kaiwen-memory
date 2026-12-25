import type { DraftBinding } from '@kaiwen-technologies/api-client';
import { SYNTHETIC_IDENTITY } from '@kaiwen-technologies/platform';
import * as React from 'react';
import { useInvalidation } from '../../state/invalidation-provider';
import { useMayKeepInput } from '../../state/privacy-boundary';
import { OWNER_ID } from '../data/fixtures';
import { useDemo } from './DemoContext';

/**
 * Unsaved input survives when the privacy boundary removes the screen (window minimised, no answer), and only then:
 * leaving the screen on purpose drops it. It stays in memory and is lost when its record changed meanwhile, on a
 * redaction, or when access changed.
 */
export function useKeptInput<T>(recordId: string, baseRevision: number): { readonly kept?: T } {
  const { drafts } = useInvalidation();
  const { workspaceId } = useDemo();
  const [kept] = React.useState(() =>
    drafts.get<T>(bindingOf(workspaceId, recordId, baseRevision)),
  );
  // handed over once
  React.useEffect(() => drafts.delete(workspaceId, recordId), [drafts, workspaceId, recordId]);
  return kept ? { kept: kept.value } : {};
}

/** Call with the current input on every render; `null` when there is nothing to keep. */
export function useKeepInput<T>(recordId: string, baseRevision: number, value: T | null): void {
  const { drafts } = useInvalidation();
  const { workspaceId } = useDemo();
  const mayKeep = useMayKeepInput();
  const latest = React.useRef({ recordId, baseRevision, value });
  React.useLayoutEffect(() => {
    latest.current = { recordId, baseRevision, value };
  });
  React.useLayoutEffect(
    () => () => {
      const now = latest.current;
      if (now.value !== null && mayKeep())
        drafts.save(bindingOf(workspaceId, now.recordId, now.baseRevision), now.value);
    },
    [drafts, workspaceId, mayKeep],
  );
}

const bindingOf = (workspaceId: string, recordId: string, baseRevision: number): DraftBinding => ({
  vaultId: SYNTHETIC_IDENTITY.vaultId,
  lineageId: SYNTHETIC_IDENTITY.lineageId,
  principalId: OWNER_ID,
  workspaceId,
  recordId,
  baseRevision,
});
