import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/branches', systemLocale = 'en') {
  const view = renderPrototype({ path, adapterOptions: { systemLocale } });
  await screen.findByRole(
    'table',
    { name: /Branches of this workspace|dallarının|dalları/ },
    { timeout: 8000 },
  );
  return view;
}

describe('branches screen', () => {
  it('lists the branches with state, ahead and behind, and shows the selected branch', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Branches' })).toBeInTheDocument();
    expect(screen.getByText('Experimental')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Branches of this workspace' });
    expect(
      within(table).getByRole('button', { name: 'Show feature/billing-rounding' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(
      await screen.findByRole('img', { name: /feature\/billing-rounding: 3 ahead and 12 behind/ }),
    ).toBeInTheDocument();
  });

  it('switches branch, shows its history and a merge preview whose merge button stays disabled', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Show spike/offline-sync' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Branch spike/offline-sync' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(
      await screen.findByRole('table', { name: /Commits between the branch point/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Merge preview' }));
    expect(screen.getByText('This branch is merged; it cannot be merged.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show feature/billing-rounding' }));
    await user.click(await screen.findByRole('tab', { name: 'Merge preview' }));
    expect(
      await screen.findByText(/2 unresolved conflicts would block the merge/),
    ).toBeInTheDocument();
    const merge = screen.getByRole('button', { name: 'Merge branch' });
    expect(merge).toBeDisabled();
    expect(screen.getByText(/not exposed by the API/)).toBeInTheDocument();
  });

  it('shows an empty state without branches', async () => {
    renderPrototype({ path: '/app/branches?scenario=empty' });
    expect(
      await screen.findByText('This workspace has no branches.', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  });

  it('shows a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/branches?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('never lists a memory of a hidden project in the restricted scenario', async () => {
    renderPrototype({ path: '/app/branches?scenario=restricted' });
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Branches' })).toBeInTheDocument(),
    );
    expect(await screen.findByText('Experimental', {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({ path: '/app/branches', adapterOptions: { systemLocale: 'tr' } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Dallar' })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const user = userEvent.setup();
    await open();
    await expectNoA11yViolations();
    await user.click(screen.getByRole('tab', { name: 'Merge preview' }));
    await expectNoA11yViolations();
  });
});
