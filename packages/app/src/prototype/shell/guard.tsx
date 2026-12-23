import { useTranslation } from '@kaiwen-technologies/i18n';
import { ConfirmationDialog } from '@kaiwen-technologies/ui';
import * as React from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router';

interface GuardValue {
  setDirty: (owner: string, dirty: boolean) => void;
}

const GuardContext = React.createContext<GuardValue | null>(null);

/**
 * Confirms before the user leaves a screen with unsaved edits. In a data router (the application's) it uses
 * react-router's blocker, so in-app navigation (links, the command palette, back and forward) asks first; the
 * browser's own "leave site" prompt covers closing or reloading the tab. Outside a data router (a plain
 * `MemoryRouter` in a test) only the tab-closing prompt is active: the blocker API does not exist there.
 */
export function NavigationGuardProvider({ children }: { children: React.ReactNode }) {
  const [owners, setOwners] = React.useState<ReadonlySet<string>>(new Set());
  const dataRouter = React.useContext(UNSAFE_DataRouterContext) !== null;
  const dirty = owners.size > 0;
  const value = React.useMemo<GuardValue>(
    () => ({
      setDirty: (owner, isDirty) =>
        setOwners((prev) => {
          if (prev.has(owner) === isDirty) return prev;
          const next = new Set(prev);
          if (isDirty) next.add(owner);
          else next.delete(owner);
          return next;
        }),
    }),
    [],
  );

  React.useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  return (
    <GuardContext.Provider value={value}>
      {children}
      {dataRouter ? <BlockerHost dirty={dirty} /> : null}
    </GuardContext.Provider>
  );
}

function BlockerHost({ dirty }: { dirty: boolean }) {
  const { t } = useTranslation();
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  const proceeded = React.useRef(false);
  React.useEffect(() => {
    if (blocker.state === 'unblocked') proceeded.current = false;
  }, [blocker.state]);
  return (
    <ConfirmationDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked' && !proceeded.current) blocker.reset();
      }}
      title={t('product.shell.guard.title')}
      description={t('product.shell.guard.body')}
      confirmLabel={t('product.shell.guard.leave')}
      cancelLabel={t('product.shell.guard.stay')}
      destructive
      onConfirm={() => {
        proceeded.current = true;
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  );
}

/**
 * Call from a screen with editable state: `useUnsavedChangesGuard(isDirty)`. While `dirty` is true, leaving the
 * screen (in-app navigation) asks for confirmation. Nothing else is needed on the page: the dialog is rendered by
 * the shell. Drafts themselves belong in the in-memory draft store (`useInvalidation().drafts`), never in web storage.
 */
export function useUnsavedChangesGuard(dirty: boolean): void {
  const guard = React.useContext(GuardContext);
  const owner = React.useId();
  const set = guard?.setDirty;
  React.useEffect(() => {
    set?.(owner, dirty);
    return () => set?.(owner, false);
  }, [set, owner, dirty]);
}
