import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/backup') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1 });
  return view;
}

describe('backup screen', () => {
  beforeAll(async () => {
    await import('../../../src/prototype/features/backup/Page');
  }, 60_000);

  it('shows status, a history table and the owner-only boundary', async () => {
    await open();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Backup and export' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Backup and restore run outside this interface')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Backup history' });
    expect(within(table).getByRole('columnheader', { name: 'Verification' })).toBeInTheDocument();
    expect(within(table).getAllByRole('row').length).toBe(6);
    expect(screen.getByText('The latest backup was verified.')).toBeInTheDocument();
  });

  it('offers no create, restore or delete action and shows the commands as copy-only text', async () => {
    await open();
    await screen.findByRole('table', { name: 'Backup history' });
    for (const re of [/^create/i, /restore/i, /delete/i, /overwrite/i])
      expect(screen.queryByRole('button', { name: re })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Copy commands' })).toHaveLength(3);
    // Match the page text, not one element: once Shiki has loaded, each command is split into token <span>s,
    // so an element-level text query passes only while the plain fallback is still shown (a load-time race).
    for (const command of [
      'kaiwen-memory backup <file>',
      'kaiwen-memory backups list',
      'kaiwen-memory restore <file> --to <new-dir> --dir <vault-in-use>',
    ])
      await waitFor(() => expect(document.body.textContent).toContain(command));
  });

  it('verifies a backup through the simulated handler and announces it', async () => {
    const user = userEvent.setup();
    await open();
    const table = await screen.findByRole('table', { name: 'Backup history' });
    const button = within(table).getByRole('button', {
      name: 'Verify backup bak_002 (simulated)',
    });
    await user.click(button);
    await waitFor(() =>
      expect(screen.getAllByText('Backup bak_002 verified (simulated).').length).toBeGreaterThan(0),
    );
    await waitFor(() => expect(within(table).queryAllByText('Not verified')).toHaveLength(0));
  });

  it('shows a restricted state and no backup data when access is restricted', async () => {
    await open('/app/backup?scenario=restricted');
    expect(await screen.findByText('Access restricted')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('Backup and restore run outside this interface')).toBeInTheDocument();
  });

  it('shows an unavailable state, not an empty history, when disconnected', async () => {
    await open('/app/backup?scenario=disconnected');
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
    expect(screen.queryByText('No backups to list.')).not.toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({
      path: '/app/backup',
      adapterOptions: { systemTheme: 'light', systemLocale: 'tr' },
    });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Yedekleme ve dışa aktarma',
      }),
    ).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    await open();
    await screen.findByRole('table', { name: 'Backup history' });
    await expectNoA11yViolations();
  });
});
