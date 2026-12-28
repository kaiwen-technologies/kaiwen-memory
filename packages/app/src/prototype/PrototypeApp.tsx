import { useTranslation } from '@kaiwen-technologies/i18n';
import { registerProductCatalogs } from '@kaiwen-technologies/i18n/product';
import { EmptyState, LoadingState } from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Link, Route, Routes, useSearchParams } from 'react-router';
import { isScenarioId } from './data/scenarios';
import { PROTOTYPE_BASE_PATH, PROTOTYPE_SCREENS, screenPaths } from './routes';
import { AppShell } from './shell/AppShell';
import { PrivacyBoundary } from '../state/privacy-boundary';
import { DemoProvider, useDemo } from './shell/DemoContext';
import { PrivacyCover } from './shell/PrivacyCover';
import { NavigationGuardProvider } from './shell/guard';

/** Path relative to the `/app/*` route that mounts this component. */
const relative = (path: string): string =>
  path.slice(PROTOTYPE_BASE_PATH.length).replace(/^\//, '');

function PageFallback() {
  const { t } = useTranslation();
  return <LoadingState label={t('product.shell.states.loading')} />;
}

function PrototypeNotFound() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t('product.shell.states.notFoundTitle')}</h1>
      <EmptyState
        title={t('product.shell.states.notFoundTitle')}
        description={t('product.shell.states.notFoundBody')}
        action={
          <Link className="underline underline-offset-4" to={PROTOTYPE_BASE_PATH}>
            {t('product.overview.title')}
          </Link>
        }
      />
    </div>
  );
}

/**
 * The desktop build shows content only behind the privacy boundary. The web prototype stays as it was approved:
 * switching browser tabs would otherwise reload its screens.
 */
const privacyBoundaryEnabled = (): boolean => import.meta.env.VITE_KAIWEN_PRIVACY_BOUNDARY === '1';

function Boundary({ children }: { children: React.ReactNode }) {
  const { workspaceId } = useDemo();
  if (!privacyBoundaryEnabled()) return children;
  return (
    <PrivacyBoundary workspaceId={workspaceId} cover={(state) => <PrivacyCover state={state} />}>
      {children}
    </PrivacyBoundary>
  );
}

/**
 * The product prototype (WP-06I): every screen under `/app`, on synthetic data served by a nested platform
 * adapter. Loaded lazily and only in development or with VITE_KAIWEN_PROTOTYPE=1 (see ../routes.tsx).
 */
export default function PrototypeApp() {
  const { i18n } = useTranslation();
  // The prototype strings are not part of the main catalogues (they must not reach production bundles): register
  // them before anything here is translated. Idempotent.
  if (!i18n.exists('product.shell.title')) registerProductCatalogs(i18n);
  // `?scenario=restricted` starts a demo in that scenario (read once; the shell selector changes it afterwards)
  const [params] = useSearchParams();
  const requested = params.get('scenario');
  return (
    <DemoProvider {...(isScenarioId(requested) ? { initialScenario: requested } : {})}>
      <Boundary>
        <NavigationGuardProvider>
          <Routes>
            <Route element={<AppShell />}>
              {PROTOTYPE_SCREENS.flatMap((screen) =>
                screenPaths(screen).map((path) => {
                  const Page = screen.Page;
                  const rel = relative(path);
                  return (
                    <Route
                      key={path}
                      {...(rel === '' ? { index: true } : { path: rel })}
                      element={
                        <React.Suspense fallback={<PageFallback />}>
                          <Page />
                        </React.Suspense>
                      }
                    />
                  );
                }),
              )}
              <Route path="*" element={<PrototypeNotFound />} />
            </Route>
          </Routes>
        </NavigationGuardProvider>
      </Boundary>
    </DemoProvider>
  );
}
