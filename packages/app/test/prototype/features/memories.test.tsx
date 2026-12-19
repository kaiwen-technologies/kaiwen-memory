import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/memories') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1, name: /Memories|Bellek kayıtları/ });
  return view;
}

describe('memories (explorer)', () => {
  it('lists a bounded page with kind, evidence, revision and a relative updated time', async () => {
    await open();
    const table = await screen.findByRole('table', { name: 'Memories' });
    const rows = within(table).getAllByRole('row');
    expect(rows.length).toBeGreaterThan(2);
    expect(rows.length).toBeLessThanOrEqual(16); // header + at most 15
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Title', 'Kind', 'Validity', 'Evidence', 'Revision', 'Updated']);
    expect(within(rows[1]!).getByText(/^Revision \d+$/)).toBeInTheDocument();
    expect(rows[1]!.querySelector('time[datetime]')?.textContent).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled();
  });

  it('pages with a cursor and filters by kind and search text', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText(/Page 2,/);
    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    await screen.findByText(/Page 1,/);

    await user.type(screen.getByRole('searchbox', { name: 'Search memories' }), 'rounding');
    await waitFor(
      () => {
        const t = screen.getByRole('table', { name: 'Memories' });
        const links = within(t).getAllByRole('link');
        expect(links.length).toBeGreaterThan(0);
        for (const l of links) expect(l.textContent?.toLowerCase()).toContain('rounding');
      },
      { timeout: 3000 },
    );
    expect(screen.getByText('1 filters active')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(screen.queryByText('1 filters active')).not.toBeInTheDocument());
  });

  it('opens the detail of a memory with content, evidence, relations, revision and links', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const table = await screen.findByRole('table', { name: 'Memories' });
    const first = within(table).getAllByRole('link')[0]!;
    await user.click(first);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/app\/memories\/mem_/));
    const detail = await screen.findByTestId('memory-detail');
    expect(within(detail).getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/edit$/),
    );
    expect(within(detail).getByRole('link', { name: 'History' })).toBeInTheDocument();
    expect(within(detail).getByText('Current revision')).toBeInTheDocument();
    expect(within(detail).getByText('Evidence', { selector: 'h4' })).toBeInTheDocument();
    expect(within(detail).getByText('Relations', { selector: 'h4' })).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('has no axe violations in the list', async () => {
    await open();
    await screen.findByRole('table');
    await expectNoA11yViolations();
  });

  it('renders the Turkish title and table headers', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('table');
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Türkçe' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bellek kayıtları' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Bellek kayıtları' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Revizyon' })).toBeInTheDocument();
  });

  it('shows a restricted state without counts when access is refused', async () => {
    await open('/app/memories/mem_acme_001?scenario=restricted');
    expect(await screen.findByText('Not found')).toBeInTheDocument();
  });

  it('shows the empty workspace as an empty state with a way to create', async () => {
    await open('/app/memories?scenario=empty');
    expect(await screen.findByText('No memories yet')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'New memory' }).length).toBeGreaterThan(0);
  });

  it('shows a disconnected state, not an empty list', async () => {
    await open('/app/memories?scenario=disconnected');
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
    expect(screen.queryByText('No memories yet')).not.toBeInTheDocument();
  });

  it('shows masked rows and a redaction notice, never the content, in the redacted scenario', async () => {
    const user = userEvent.setup();
    await open('/app/memories?scenario=redacted&q=');
    await screen.findByRole('table', { name: 'Memories' });
    // the redacted project's memories are masked in the list
    await user.click(screen.getByRole('combobox', { name: 'Project' }));
    await user.click(await screen.findByRole('option', { name: /Portal/ }));
    await waitFor(() => expect(screen.getAllByText('Redacted memory').length).toBeGreaterThan(0));
    await user.click(screen.getAllByRole('link', { name: 'Redacted memory' })[0]!);
    expect(await screen.findByText('Content redacted')).toBeInTheDocument();
    expect(screen.queryByTestId('memory-detail')).not.toBeInTheDocument();
  });

  it('shows a recoverable error with a retry that then succeeds', async () => {
    const user = userEvent.setup();
    await open('/app/memories?scenario=error');
    await user.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 }));
    expect(
      await screen.findByRole('table', { name: 'Memories' }, { timeout: 4000 }),
    ).toBeInTheDocument();
  });
});
