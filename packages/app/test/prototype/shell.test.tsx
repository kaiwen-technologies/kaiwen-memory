import { useTranslation } from '@kaiwen-technologies/i18n';
import { registerProductCatalogs } from '@kaiwen-technologies/i18n/product';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { Link, RouterProvider, createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '../../src/AppProviders';
import { MockPlatformAdapter } from '@kaiwen-technologies/platform';
import { NAV_GROUPS, navScreens } from '../../src/prototype/routes';
import { DemoStore, REDACTED_COMMIT_MESSAGE } from '../../src/prototype/data';
import { NavigationGuardProvider, useUnsavedChangesGuard } from '../../src/prototype/shell';
import { expectNoA11yViolations } from '../helpers';
import { renderPrototype } from './helpers';

async function openShell(options: Parameters<typeof renderPrototype>[0] = {}) {
  const view = renderPrototype(options);
  await screen.findByRole('heading', { level: 1 });
  return view;
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('shell navigation', () => {
  it('shows the essentials first, keeps the other screens one click away and marks the current page', async () => {
    const user = userEvent.setup();
    await openShell({ path: '/app' });
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    for (const g of ['Essentials', 'System'])
      expect(within(nav).getByRole('list', { name: g })).toBeInTheDocument();
    // Progressive disclosure: only the essentials and the account screens until "Advanced" is opened.
    expect(within(nav).getAllByRole('link')).toHaveLength(8);
    expect(within(nav).queryByRole('link', { name: 'Knowledge graph' })).not.toBeInTheDocument();
    await user.click(within(nav).getByRole('button', { name: 'Advanced' }));
    expect(within(nav).getByRole('list', { name: 'Advanced' })).toBeInTheDocument();
    // Every one of the 20 navigable screens stays reachable.
    expect(within(nav).getAllByRole('link')).toHaveLength(20);
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Search' })).not.toHaveAttribute('aria-current');
  });

  it('every navigable screen in the route registry has exactly one sidebar link', async () => {
    const user = userEvent.setup();
    await openShell({ path: '/app' });
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('button', { name: 'Advanced' }));
    const hrefs = within(nav)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'))
      .sort();
    const expected = NAV_GROUPS.flatMap((g) => navScreens(g).map((s) => s.path)).sort();
    expect(hrefs).toEqual(expected);
  });

  it('the Advanced group is a real disclosure: it can always be toggled and keeps its state between pages', async () => {
    const user = userEvent.setup();
    const { router } = await openShell({ path: '/app/graph' });
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    const trigger = within(nav).getByRole('button', { name: 'Advanced' });
    // Inside an Advanced page the group is open and the trigger is not disabled.
    expect(trigger).toBeEnabled();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // Moving to an Essentials page does not collapse it behind the user.
    await act(() => router.navigate('/app/memories'));
    await screen.findByRole('heading', { level: 1, name: 'Memories' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // The user can close and reopen it by hand.
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('the collapsed rail keeps theme and language reachable through one menu button', async () => {
    const user = userEvent.setup();
    await openShell({ adapterOptions: { systemTheme: 'light' } });
    await user.click(screen.getByRole('button', { name: 'Toggle navigation' }));
    expect(document.querySelector('[data-slot=sidebar]')).toHaveAttribute(
      'data-state',
      'collapsed',
    );
    await user.click(screen.getByRole('button', { name: 'Theme and language' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Dark' }));
    expect(document.documentElement).toHaveClass('dark');
  });

  it('localises the fixed redaction placeholder without changing what is withheld', async () => {
    const user = userEvent.setup();
    const store = new DemoStore();
    const touching = store.data.commits.find((x) =>
      x.changes.some((ch) => store.data.redactedMemoryIds.includes(ch.memory_id)),
    )!;
    await openShell({ path: `/app/history/${touching.commit.commit_id}?scenario=redacted` });
    expect(await screen.findAllByText(REDACTED_COMMIT_MESSAGE)).not.toHaveLength(0);
    await choose(user, 'Language', 'Türkçe');
    expect(
      await screen.findAllByText(
        'Karartılmış bir bellek kaydında değişiklik (ayrıntılar gösterilmiyor)',
      ),
    ).not.toHaveLength(0);
    expect(screen.queryByText(REDACTED_COMMIT_MESSAGE)).not.toBeInTheDocument();
  });

  it('navigates with the sidebar and keeps the section highlighted on a detail address', async () => {
    const user = userEvent.setup();
    const { router } = await openShell({ path: '/app' });
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('button', { name: 'Advanced' }));
    await user.click(within(nav).getByRole('link', { name: 'Knowledge graph' }));
    expect(router.state.location.pathname).toBe('/app/graph');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Knowledge graph' }),
    ).toBeInTheDocument();
    await act(() => router.navigate('/app/memories/mem_acme_001'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Memories' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Memories' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows breadcrumbs for a detail address', async () => {
    await openShell({ path: '/app/memories/mem_acme_001/edit' });
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Demo' })).toHaveAttribute('href', '/app');
    expect(within(crumbs).getByRole('link', { name: 'Memories' })).toHaveAttribute(
      'href',
      '/app/memories',
    );
    expect(within(crumbs).getByRole('link', { name: 'mem_acme_001' })).toHaveAttribute(
      'href',
      '/app/memories/mem_acme_001',
    );
    expect(within(crumbs).getByText('Memory editor')).toHaveAttribute('aria-current', 'page');
  });

  it('collapses and expands the sidebar from its toggle', async () => {
    const user = userEvent.setup();
    await openShell();
    const sidebar = () => document.querySelector('[data-slot=sidebar]')!;
    expect(sidebar()).toHaveAttribute('data-state', 'expanded');
    await user.click(screen.getByRole('button', { name: 'Toggle navigation' }));
    expect(sidebar()).toHaveAttribute('data-state', 'collapsed');
    expect(sidebar()).toHaveAttribute('data-collapsible', 'icon');
    await user.click(screen.getByRole('button', { name: 'Toggle navigation' }));
    expect(sidebar()).toHaveAttribute('data-state', 'expanded');
  });

  it('registers a navigation command per screen with the palette (Ctrl+K)', async () => {
    const user = userEvent.setup();
    const { router } = await openShell();
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('combobox', { name: 'Search commands' });
    await user.type(input, 'Knowledge graph');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/graph'));
  });

  it('the search button opens the same palette', async () => {
    const user = userEvent.setup();
    await openShell();
    await user.click(screen.getByRole('button', { name: 'Open the command palette' }));
    expect(await screen.findByRole('combobox', { name: 'Search commands' })).toBeInTheDocument();
  });
});

describe('theme and language inside the shell', () => {
  it('switches the theme', async () => {
    const user = userEvent.setup();
    await openShell({ adapterOptions: { systemTheme: 'light' } });
    expect(document.documentElement).not.toHaveClass('dark');
    await choose(user, 'Theme', 'Dark');
    expect(document.documentElement).toHaveClass('dark');
    await choose(user, 'Theme', 'Light');
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('switches the language and translates the shell, the catalogue and the page title', async () => {
    const user = userEvent.setup();
    await openShell({ path: '/app/graph' });
    expect(screen.getByRole('heading', { level: 1, name: 'Knowledge graph' })).toBeInTheDocument();
    await choose(user, 'Language', 'Türkçe');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bilgi grafiği' }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('tr');
    expect(screen.getByRole('navigation', { name: 'Ana gezinme' })).toBeInTheDocument();
    expect(
      screen.getByText('Demo ortamı — sentetik veri, arka plan hizmeti yok'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Çalışma alanı' })).toBeInTheDocument();
  });
});

describe('demo indicator and scenarios', () => {
  const claimsConnection = (text: string) =>
    /\bconnected\b/i.test(text) || /\bonline\b/i.test(text);

  it('always says demo, synthetic, no daemon; never claims a real connection', async () => {
    await openShell();
    const indicator = screen.getByRole('status', { name: 'Environment status' });
    expect(indicator).toHaveTextContent('Demo environment — synthetic data, no daemon');
    expect(claimsConnection(document.body.textContent ?? '')).toBe(false);
  });

  it('the disconnected scenario is a simulated outage and still never says connected', async () => {
    const user = userEvent.setup();
    await openShell();
    await choose(user, 'Demo scenario', 'Disconnected');
    const indicator = screen.getByRole('status', { name: 'Environment status' });
    await waitFor(() =>
      expect(indicator).toHaveTextContent('Simulated: the demo daemon is unreachable'),
    );
    expect(indicator).toHaveTextContent('Demo environment — synthetic data, no daemon');
    expect(claimsConnection(document.body.textContent ?? '')).toBe(false);
  });

  it('leaving the disconnected scenario reloads the data without a manual retry', async () => {
    const user = userEvent.setup();
    await openShell({ path: '/app/memories' });
    await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(5));
    await choose(user, 'Demo scenario', 'Disconnected');
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
    await choose(user, 'Demo scenario', 'Normal');
    // the cache is discarded only after the new adapter is installed, so nothing keeps the old failure
    await waitFor(() => expect(screen.queryByText('The demo daemon is unreachable')).toBeNull());
    await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(5));
  });

  it('data loaded in the normal scenario does not stay on screen after switching to restricted access', async () => {
    const user = userEvent.setup();
    await openShell({ path: '/app/memories' });
    await screen.findByText('Reference: crash reports');
    await choose(user, 'Demo scenario', 'Restricted access');
    await waitFor(() => expect(screen.queryByText('Reference: crash reports')).toBeNull());
  });

  it('the restricted scenario shows only the one workspace you may see', async () => {
    const user = userEvent.setup();
    await openShell();
    await choose(user, 'Demo scenario', 'Restricted access');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Workspace' })).toHaveTextContent(
        'Example Research Lab',
      ),
    );
    await user.click(screen.getByRole('combobox', { name: 'Workspace' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Example Research Lab']);
  });

  it('starts in a scenario from the address (?scenario=)', async () => {
    await openShell({ path: '/app?scenario=restricted' });
    expect(screen.getByRole('combobox', { name: 'Demo scenario' })).toHaveTextContent(
      'Restricted access',
    );
  });

  it('reset demo asks first, then restores the normal scenario', async () => {
    const user = userEvent.setup();
    await openShell({ path: '/app?scenario=disconnected' });
    expect(screen.getByRole('combobox', { name: 'Demo scenario' })).toHaveTextContent(
      'Disconnected',
    );
    await user.click(screen.getByRole('button', { name: 'Reset demo' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Reset the demo?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reset demo' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Demo scenario' })).toHaveTextContent('Normal'),
    );
  });

  it('switching workspace discards the previous workspace data and changes the project list', async () => {
    const user = userEvent.setup();
    await openShell();
    await choose(user, 'Workspace', 'Sandbox Personal');
    await user.click(await screen.findByRole('combobox', { name: 'Project' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['All projects', 'Home Lab']);
  });
});

describe('unsaved-changes guard', () => {
  function Editing({ dirty }: { dirty: boolean }) {
    useUnsavedChangesGuard(dirty);
    return <Link to="/elsewhere">Go elsewhere</Link>;
  }
  function renderGuard(dirty = true) {
    function Page() {
      const { i18n } = useTranslation();
      if (!i18n.exists('product.shell.title')) registerProductCatalogs(i18n);
      return (
        <NavigationGuardProvider>
          <Editing dirty={dirty} />
        </NavigationGuardProvider>
      );
    }
    const router = createMemoryRouter([
      { path: '/', element: <Page /> },
      { path: '/elsewhere', element: <p>Elsewhere</p> },
    ]);
    render(
      <AppProviders platform={new MockPlatformAdapter()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );
    return router;
  }
  it('asks before leaving with unsaved edits; staying keeps the page', async () => {
    const user = userEvent.setup();
    const router = renderGuard();
    await user.click(screen.getByRole('link', { name: 'Go elsewhere' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe('/');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('leaving discards the edits and navigates', async () => {
    const user = userEvent.setup();
    const router = renderGuard();
    await user.click(screen.getByRole('link', { name: 'Go elsewhere' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Discard and leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'));
  });

  it('does not ask when nothing is unsaved', async () => {
    const user = userEvent.setup();
    const router = renderGuard(false);
    await user.click(screen.getByRole('link', { name: 'Go elsewhere' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('accessibility', () => {
  it.each([
    ['light', 'en'],
    ['dark', 'en'],
    ['light', 'tr'],
    ['dark', 'tr'],
  ] as const)('the shell has no axe violations (%s, %s)', async (theme, locale) => {
    await openShell({ adapterOptions: { systemTheme: theme, systemLocale: locale } });
    await screen.findByRole('navigation', {
      name: locale === 'en' ? 'Main navigation' : 'Ana gezinme',
    });
    expect(document.documentElement.classList.contains('dark')).toBe(theme === 'dark');
    expect(document.documentElement.lang).toBe(locale);
    await expectNoA11yViolations();
  });

  it('has no violations with the sidebar collapsed, the palette open or the reset dialog open', async () => {
    const user = userEvent.setup();
    await openShell();
    await user.click(screen.getByRole('button', { name: 'Toggle navigation' }));
    await expectNoA11yViolations();
    await user.keyboard('{Control>}k{/Control}');
    await screen.findByRole('combobox', { name: 'Search commands' });
    await expectNoA11yViolations();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Reset demo' }));
    await screen.findByRole('alertdialog');
    await expectNoA11yViolations();
  });

  it('has a skip link to the main landmark and one main landmark', async () => {
    await openShell();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });
});
