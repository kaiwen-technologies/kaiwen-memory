import {
  ApiCallError,
  fingerprint,
  queryKeys,
  ROOT,
  useOperationMutation,
  useOperationQuery,
} from '@kaiwen-technologies/api-client';
import type { OperationCall } from '@kaiwen-technologies/platform';
import { useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { usePlatform } from '../../state/platform';
import { useDemo } from './DemoContext';

export type ProtoCall = Omit<OperationCall, 'signal'>;

/**
 * Query key of an operation call. Workspace-scoped calls live under the workspace prefix, so switching workspace,
 * redaction and the other discards remove them (see api-client/invalidation). Never put raw search text in a key:
 * the fingerprint is what identifies the parameters.
 */
export function protoQueryKey(call: ProtoCall): readonly unknown[] {
  const ws = call.path?.workspace_id;
  const fp = fingerprint({ p: call.path, q: call.query, b: call.body });
  return ws
    ? [...queryKeys.workspace(ws).all(), 'op', call.operationId, fp]
    : [ROOT, 'proto', call.operationId, fp];
}

/** Read through the nested prototype adapter (the only data source). A thin wrapper over `useOperationQuery`. */
export function useProtoQuery<T = unknown>(
  call: ProtoCall,
  options: { enabled?: boolean; select?: (data: unknown) => T } = {},
) {
  const adapter = usePlatform();
  return useOperationQuery<T>({
    adapter,
    queryKey: protoQueryKey(call),
    call,
    ...(options.enabled !== undefined ? { enabled: options.enabled } : {}),
    ...(options.select ? { select: options.select } : {}),
  });
}

/**
 * A SIMULATED write through the nested prototype adapter. After a successful write the workspace's cached reads are
 * invalidated so lists and details refetch. Sends no idempotency key by itself: build the call with
 * `idempotencyKey` (see `useIdempotencyKey`) and, for updates, the `expected_revision` of what the user saw.
 */
export function useProtoMutation<TData = unknown, TVars = void>(options: {
  name: string;
  /** Defaults to the selected workspace. */
  workspaceId?: string;
  buildCall: (variables: TVars) => ProtoCall;
  onSuccess?: (data: TData, variables: TVars) => void;
  /** Invalidate the workspace's reads after success. Default true. */
  invalidate?: boolean;
}) {
  const adapter = usePlatform();
  const queryClient = useQueryClient();
  const demo = useDemo();
  const workspaceId = options.workspaceId ?? demo.workspaceId;
  return useOperationMutation<TData, TVars>({
    adapter,
    workspaceId,
    name: options.name,
    buildCall: options.buildCall,
    onSuccess: (data, vars) => {
      if (options.invalidate !== false)
        void queryClient.invalidateQueries({ queryKey: queryKeys.workspace(workspaceId).all() });
      options.onSuccess?.(data, vars);
    },
  });
}

let counter = 0;
function makeKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return `idem-${c.randomUUID()}`;
  counter += 1;
  return `idem-${Date.now().toString(36)}-${counter}`;
}

/**
 * One Idempotency-Key per user intent. `current()` returns the same key until `renew()` is called, so a retry of a
 * write whose outcome is unknown (timeout) repeats the SAME key and cannot be applied twice. Call `renew()` after a
 * success or when the user changes what they want to send.
 */
export function useIdempotencyKey(initial?: string): {
  current: () => string;
  /** The key in use, if a request was made with it. */
  peek: () => string | undefined;
  renew: () => void;
} {
  const ref = React.useRef<string | undefined>(initial);
  return React.useMemo(
    () => ({
      current: () => (ref.current ??= makeKey()),
      peek: () => ref.current,
      renew: () => {
        ref.current = undefined;
      },
    }),
    [],
  );
}

/** Narrow an unknown error to the API error (with the revision details of a CONFLICT). */
export function asApiError(error: unknown): ApiCallError | undefined {
  return error instanceof ApiCallError ? error : undefined;
}
