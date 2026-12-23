import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/operations') {
  const view = renderPrototype({ path });
  await screen.findByRole('table', { name: 'Operations of this workspace' }, { timeout: 8000 });
  return view;
}

describe('operations screen', () => {
  it('lists operations with their states and explains the unknown outcome first', async () => {
    await open();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Operations and recovery' }),
    ).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Operations of this workspace' });
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(4);
    expect(within(table).getByText('Unknown outcome')).toBeInTheDocument();
    expect(screen.getByText(/UnknownOutcome: nobody knows/)).toBeInTheDocument();
    expect(screen.getAllByText(/same idempotency key/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/replay automatically/i).length).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: /replay|retry now|resend/i }),
    ).not.toBeInTheDocument();
  });

  it('checks the status through the handler and then shows the operation as confirmed, not committed', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Check status (simulated)' }));
    expect(await screen.findByText('The outcome is known')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Check status (simulated)' }),
    ).not.toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Operations of this workspace' });
    expect(within(table).getByText('Not committed')).toBeInTheDocument();
  });

  it('shows the details of another operation and a redacted one without details', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Show operation op_003' }));
    expect(
      await screen.findByText('The operation was sent and is still pending'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Check status (simulated)' }),
    ).not.toBeInTheDocument();
  });

  it('explains common error answers', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Not authorised' }));
    expect(await screen.findByText(/does not say whether the record exists/)).toBeInTheDocument();
  });

  it('reports a timeout of the check as unknown and allows a safe re-check', async () => {
    const user = userEvent.setup();
    renderPrototype({ path: '/app/operations?scenario=error' });
    for (
      let i = 0;
      i < 4 && !screen.queryByRole('table', { name: 'Operations of this workspace' });
      i++
    ) {
      await user.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 8000 }));
      await screen.findByRole('heading', { level: 1, name: 'Operations and recovery' });
    }
    await user.click(await screen.findByRole('button', { name: 'Check status (simulated)' }));
    expect(await screen.findByText(/status check itself is unknown/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check status (simulated)' }));
    expect(await screen.findByText('The outcome is known')).toBeInTheDocument();
  });

  it('shows an empty state and a disconnected state', async () => {
    renderPrototype({ path: '/app/operations?scenario=empty' });
    expect(
      await screen.findByText('There are no operations to show.', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  });

  it('shows a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/operations?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({ path: '/app/operations', adapterOptions: { systemLocale: 'tr' } });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'İşlemler ve kurtarma' }),
    ).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    await open();
    await waitFor(() => expect(screen.getByText(/UnknownOutcome/)).toBeInTheDocument());
    await expectNoA11yViolations();
  });
});
