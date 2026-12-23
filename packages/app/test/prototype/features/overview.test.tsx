import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1 });
  return view;
}

/** The five system cards are folded away until asked for (progressive disclosure). */
async function expandDetails() {
  await userEvent.click(await screen.findByRole('button', { name: /System details/ }));
}

describe('overview', () => {
  it('summarises the active workspace and labels every number as synthetic', async () => {
    await open();
    expect(screen.getByText(/synthetic demo value/)).toBeInTheDocument();
    await expandDetails();
    expect(await screen.findByRole('heading', { level: 2, name: 'Memories' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Recent memory changes',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Agent activity' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Storage' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Retrieval and indexing',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Recent operations',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'System status' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Healthy')).toBeInTheDocument();
  });

  it('the kind chart is an accessible group with a table alternative of the same data', async () => {
    const user = userEvent.setup();
    await open();
    const group = await screen.findByRole('group', {
      name: 'Memories by kind',
    });
    expect(group).toHaveAccessibleDescription(/Number of memories of each kind/);
    expect(group.className).toContain('has-focus-visible:ring');
    const toggles = screen.getAllByRole('button', { name: 'Table' });
    await user.click(toggles[0]!);
    const table = await screen.findByRole('table', {
      name: 'Memories by kind',
    });
    expect(within(table).getByRole('columnheader', { name: 'Kind' })).toBeInTheDocument();
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(2);
  });

  it('follows the active project', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('group', { name: 'Memories by kind' });
    await user.click(screen.getByRole('combobox', { name: 'Project' }));
    await user.click(await screen.findByRole('option', { name: 'Billing Service' }));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Billing Service' })).toBeInTheDocument(),
    );
  });

  it('shows empty states, not zero charts, for an empty workspace', async () => {
    await open('/app?scenario=empty');
    expect(await screen.findByText('No memories yet')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Memories by kind' })).not.toBeInTheDocument();
  });

  it('hides vault-wide totals and admin cards when access is restricted', async () => {
    await open('/app?scenario=restricted');
    // The restriction is stated in the always-visible notice, before anything is expanded.
    expect(await screen.findByRole('alert')).toHaveTextContent(/Vault-wide totals are hidden/);
    await expandDetails();
    expect(await screen.findByRole('heading', { level: 2, name: 'Storage' })).toBeInTheDocument();
    expect((await screen.findAllByText(/Vault-wide totals are hidden/)).length).toBe(2);
    expect(screen.queryByText('Memories in the vault')).not.toBeInTheDocument();
    expect((await screen.findAllByText('Access restricted')).length).toBeGreaterThan(0);
  });

  it('shows a simulated outage when disconnected', async () => {
    await open('/app?scenario=disconnected');
    expect((await screen.findAllByText('The demo daemon is unreachable')).length).toBeGreaterThan(
      0,
    );
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({ path: '/app', adapterOptions: { systemLocale: 'tr' } });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Genel bakış' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Türe göre bellekler',
      }),
    ).toBeInTheDocument();
  });

  it('has no axe violations (chart and table view)', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('group', { name: 'Memories by kind' });
    await expandDetails();
    await screen.findByRole('heading', { level: 2, name: 'System status' });
    await expectNoA11yViolations();
    await user.click(screen.getAllByRole('button', { name: 'Table' })[0]!);
    await screen.findByRole('table', { name: 'Memories by kind' });
    await expectNoA11yViolations();
  });
});
