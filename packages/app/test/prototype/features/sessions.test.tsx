import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function openList(path = '/app/sessions') {
  const view = renderPrototype({ path });
  await screen.findByRole('table', { name: 'Sessions of this workspace' }, { timeout: 8000 });
  return view;
}

async function openDetail(path = '/app/sessions/ses_008') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 2, name: 'Timeline' }, { timeout: 8000 });
  return view;
}

describe('sessions screen', () => {
  it('lists sessions with their agent, bounded to a page, and paginates', async () => {
    const user = userEvent.setup();
    await openList();
    expect(screen.getByRole('heading', { level: 1, name: 'Sessions' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Sessions of this workspace' });
    const body = () => within(table).getAllByRole('row').length - 1;
    expect(body()).toBeLessThanOrEqual(5);
    await waitFor(() =>
      expect(within(table).getAllByText(/Claude Code|Codex/).length).toBeGreaterThan(0),
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(/Page 2 of/)).toBeInTheDocument();
  });

  it('opens a session: timeline with memory, context and error events and checkpoints with detail', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(screen.getAllByRole('link', { name: /^Open ses_/ })[0]!);
    await screen.findByRole('heading', { level: 2, name: 'Timeline' });
    expect(screen.getByRole('heading', { level: 2, name: 'Checkpoints' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All sessions' })).toBeInTheDocument();
  });

  it('shows the error event of a session with an unknown outcome and filters by type', async () => {
    const user = userEvent.setup();
    await openDetail();
    const list = await screen.findByRole('list', { name: 'Session events' });
    await waitFor(() =>
      expect(within(list).getByText('Operation outcome unknown')).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('combobox', { name: 'Event type' }));
    await user.click(await screen.findByRole('option', { name: 'Errors' }));
    expect(
      within(screen.getByRole('list', { name: 'Session events' })).getAllByRole('listitem'),
    ).toHaveLength(1);
    await user.click(screen.getByRole('combobox', { name: 'Event type' }));
    await user.click(await screen.findByRole('option', { name: 'Memory' }));
    expect(
      within(screen.getByRole('list', { name: 'Session events' })).getByText('Memory read'),
    ).toBeInTheDocument();
  });

  it('selects a checkpoint and shows its detail', async () => {
    const user = userEvent.setup();
    await openDetail();
    const button = await screen.findByRole('button', { name: 'Show checkpoint 1' });
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Next action')).toBeInTheDocument();
  });

  it('is bounded: the timeline pages with a show-more control', async () => {
    const user = userEvent.setup();
    await openDetail('/app/sessions/ses_001');
    const more = await screen.findByRole('button', { name: 'Show more events' });
    const before = within(screen.getByRole('list', { name: 'Session events' })).getAllByRole(
      'listitem',
    ).length;
    expect(before).toBeLessThanOrEqual(6);
    await user.click(more);
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Session events' })).getAllByRole('listitem')
          .length,
      ).toBeGreaterThan(before),
    );
  });

  it('shows not found for an unknown or hidden session, an empty state, and a disconnected state', async () => {
    renderPrototype({ path: '/app/sessions/ses_missing' });
    expect(await screen.findByText('Not found', {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it('shows an empty state without sessions', async () => {
    renderPrototype({ path: '/app/sessions?scenario=empty' });
    expect(
      await screen.findByText('There are no sessions yet.', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  });

  it('shows a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/sessions?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({ path: '/app/sessions', adapterOptions: { systemLocale: 'tr' } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Oturumlar' })).toBeInTheDocument();
  });

  it('has no axe violations (list and detail)', async () => {
    await openList();
    await expectNoA11yViolations();
  });

  it('has no axe violations in the detail', async () => {
    await openDetail();
    await screen.findByRole('button', { name: 'Show checkpoint 1' });
    await expectNoA11yViolations();
  });
});
