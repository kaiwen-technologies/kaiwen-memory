import { createQueryClient } from '@kaiwen-technologies/api-client';
import { MockPlatformAdapter, type MockPlatformOptions } from '@kaiwen-technologies/platform';
import { render } from '@testing-library/react';
import * as React from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { AppProviders } from '../../src/AppProviders';
import { createRoutes } from '../../src/routes';

/**
 * Renders the application on a DATA router (the prototype's unsaved-changes guard needs one) with the prototype
 * enabled. Retries of failed reads are immediate so error scenarios settle quickly.
 */
export function renderPrototype(
  options: { path?: string; adapterOptions?: MockPlatformOptions } = {},
) {
  const platform = new MockPlatformAdapter(options.adapterOptions);
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  });
  const router = createMemoryRouter(
    createRoutes({ previewEnabled: false, prototypeEnabled: true }),
    {
      initialEntries: [options.path ?? '/app'],
    },
  );
  const view = render(
    <AppProviders platform={platform} queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { platform, router, queryClient, ...view };
}
