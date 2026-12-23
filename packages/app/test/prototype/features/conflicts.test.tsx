import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/conflicts') {
  const view = renderPrototype({ path });
  await screen.findByRole('table', { name: 'Conflicts of this workspace' }, { timeout: 8000 });
  return view;
}

describe('conflicts screen', () => {
  it('lists conflicts and compares base, current and incoming versions side by side', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Conflicts' })).toBeInTheDocument();
    const table = screen.getByRole('table', {
      name: 'Conflicts of this workspace',
    });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    const group = await screen.findByRole('group', {
      name: /Three-way comparison/,
    });
    expect(within(group).getByRole('region', { name: 'Base' })).toBeInTheDocument();
    expect(within(group).getByRole('region', { name: 'Current (main)' })).toBeInTheDocument();
    expect(within(group).getByRole('region', { name: 'Incoming (branch)' })).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(group).queryByText('The base version is not available.'),
      ).not.toBeInTheDocument(),
    );
    expect(within(group).getByText(/Branch edit: round half up/)).toBeInTheDocument();
  });

  it('resolves a conflict in simulation only after a choice is made, and shows the result', async () => {
    const user = userEvent.setup();
    await open();
    const apply = await screen.findByRole('button', {
      name: 'Apply resolution (simulated)',
    });
    expect(apply).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Take the incoming version (branch)' }));
    expect(apply).toBeEnabled();
    await user.click(apply);
    expect(
      await screen.findByText('Resolved by keeping the incoming version (simulated).'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Show conflicts' }));
    await user.click(await screen.findByRole('option', { name: 'Resolved only' }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('table', { name: 'Conflicts of this workspace' })).getAllByRole(
          'row',
        ),
      ).toHaveLength(3),
    );
  });

  it('reports an unknown outcome and keeps the choice when the write times out, and retries with the same key', async () => {
    const user = userEvent.setup();
    renderPrototype({ path: '/app/conflicts?scenario=error' });
    // reads fail first in this scenario: retry until the screen is there
    for (
      let i = 0;
      i < 4 && !screen.queryByRole('table', { name: 'Conflicts of this workspace' });
      i++
    ) {
      const retry = await screen.findByRole('button', { name: 'Try again' }, { timeout: 8000 });
      await user.click(retry);
      await screen.findByRole('heading', { level: 1, name: 'Conflicts' });
    }
    await user.click(
      await screen.findByRole('radio', {
        name: 'Keep the current version (main)',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Apply resolution (simulated)' }));
    expect(await screen.findByText(/the outcome is unknown/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Keep the current version (main)' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Apply resolution (simulated)' }));
    expect(
      await screen.findByText('Resolved by keeping the current version (simulated).'),
    ).toBeInTheDocument();
  });

  it('never shows the content of a redacted memory in a conflict', async () => {
    const user = userEvent.setup();
    await open('/app/conflicts?scenario=redacted');
    const row = screen.getAllByRole('button', {
      name: /Show conflict on Redacted memory/,
    });
    expect(row.length).toBeGreaterThan(0);
    await user.click(row[0]!);
    expect((await screen.findAllByText('Redacted content')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Branch edit/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Apply resolution (simulated)' }),
    ).not.toBeInTheDocument();
  });

  it('shows a permission-free empty state in the restricted scenario and a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/conflicts?scenario=restricted' });
    expect(
      await screen.findByText('No conflicts match this filter.', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  });

  it('shows a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/conflicts?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({
      path: '/app/conflicts',
      adapterOptions: { systemLocale: 'tr' },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Çakışmalar' }),
    ).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    await open();
    await screen.findByRole('group', { name: /Three-way comparison/ });
    await expectNoA11yViolations();
  });
});
