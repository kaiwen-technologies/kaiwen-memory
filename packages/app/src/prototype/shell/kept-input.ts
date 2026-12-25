import type { DraftBinding } from '@kaiwen-technologies/api-client';
import { SYNTHETIC_IDENTITY } from '@kaiwen-technologies/platform';
import * as React from 'react';
import { useInvalidation } from '../../state/invalidation-provider';
import { useMayKeepInput } from '../../state/privacy-boundary';
import { OWNER_ID } from '../data/fixtures';
import { useDemo } from './DemoContext';

/**
 * Unsaved input survives when the privacy boundary removes the screen (window minimised, no answer), and only then:
 * leaving the screen on purpose drops it. It stays in memory and is lost on a redaction or when access changed.
 * Input for a record must contain the version it started from: a record that changed meanwhile then ends in the usual
 * conflict instead of a lost text.
 */
export function useKeptInput<T>(recordId: string): { readonly kept?: T } {
  const { drafts } = useInvalidation();
  const { workspaceId } = useDemo();
  const [kept] = React.useState(() => drafts.get<T>(bindingOf(workspaceId, recordId)));
  // handed over once
  React.useEffect(() => drafts.delete(workspaceId, recordId), [drafts, workspaceId, recordId]);
  return kept ? { kept: kept.value } : {};
}

/** `input` is called when the screen is removed; `null` when there is nothing to keep. */
export function useKeepInput<T>(recordId: string, input: () => T | null): void {
  const { drafts } = useInvalidation();
  const { workspaceId } = useDemo();
  const mayKeep = useMayKeepInput();
  const latest = React.useRef({ recordId, input });
  React.useLayoutEffect(() => {
    latest.current = { recordId, input };
  });
  React.useLayoutEffect(
    () => () => {
      const value = latest.current.input();
      if (value !== null && mayKeep())
        drafts.save(bindingOf(workspaceId, latest.current.recordId), value);
    },
    [drafts, workspaceId, mayKeep],
  );
}

const bindingOf = (workspaceId: string, recordId: string): DraftBinding => ({
  vaultId: SYNTHETIC_IDENTITY.vaultId,
  lineageId: SYNTHETIC_IDENTITY.lineageId,
  principalId: OWNER_ID,
  workspaceId,
  recordId,
  baseRevision: 0, // the input knows its own base
});
