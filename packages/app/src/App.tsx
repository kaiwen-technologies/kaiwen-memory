import type { PlatformAdapter } from '@kaiwen-technologies/platform';
import * as React from 'react';
import { BrowserRouter, useRoutes } from 'react-router';
import { AppProviders } from './AppProviders';
import { RouteFallback } from './pages/RouteFallback';
import { defaultRoutes } from './routes';

function AppRoutes() {
  return useRoutes(defaultRoutes());
}

/**
 * When the product prototype is enabled the whole application runs on a data router (needed by the prototype's
 * navigation blocker); the condition is inlined on `import.meta.env` like the other gates, so production builds
 * drop the lazy import and keep the plain `BrowserRouter`.
 */
const DataRouterApp =
  import.meta.env.DEV || import.meta.env.VITE_KAIWEN_PROTOTYPE === '1'
    ? React.lazy(() => import('./prototype/DataRouterApp'))
    : null;

/** The shared application: providers + routes. The host (web or desktop) supplies the platform adapter. */
export function App({ platform }: { platform: PlatformAdapter }) {
  return (
    <AppProviders platform={platform}>
      {DataRouterApp ? (
        <React.Suspense fallback={<RouteFallback />}>
          <DataRouterApp />
        </React.Suspense>
      ) : (
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      )}
    </AppProviders>
  );
}
