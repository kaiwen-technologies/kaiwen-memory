import * as React from 'react';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { defaultRoutes } from '../routes';

/**
 * The application's routes on a DATA router. The prototype's unsaved-changes guard needs react-router's blocker API,
 * which exists only there. Loaded lazily and only when the prototype is enabled (see ../App.tsx), so a default
 * production build keeps the plain `BrowserRouter` and none of the data-router runtime.
 */
export default function DataRouterApp() {
  const [router] = React.useState(() => createBrowserRouter(defaultRoutes()));
  return <RouterProvider router={router} />;
}
