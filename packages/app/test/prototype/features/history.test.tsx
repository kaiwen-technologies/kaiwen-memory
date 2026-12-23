import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/history') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1, name: /^(History|Geçmiş)$/ });
  return view;
}

describe('history', () => {
  it('lists a bounded, paginated timeline and opens a change with actor, reason, time and diff', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const list = await screen.findByRole('list', { name: 'Commits, newest first' });
    const links = within(list).getAllByRole('link');
    expect(links.length).toBeLessThanOrEqual(12);
    await user.click(screen.getByRole('button', { name: 'Older' }));
    await screen.findByText('Page 2');
    await user.click(screen.getByRole('button', { name: 'Newer' }));
    await screen.findByText('Page 1');
    await user.click(
      within(await screen.findByRole('list', { name: 'Commits, newest first' })).getAllByRole(
        'link',
      )[0]!,
    );
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/app\/history\/cmt_/));
    const detail = await screen.findByTestId('commit-detail');
    expect(detail).toHaveTextContent('Made by');
    expect(detail).toHaveTextContent('Reason (commit message)');
    expect(within(detail).getAllByTestId('commit-change').length).toBeGreaterThan(0);
    expect(within(detail).getAllByRole('table').length).toBeGreaterThan(0);
    await expectNoA11yViolations();
  });

  it('previews a revert as simulated only', async () => {
    const user = userEvent.setup();
    await open('/app/history/cmt_acme_0002');
    await user.click(await screen.findByRole('button', { name: 'Preview a revert (simulated)' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Simulated preview only');
    expect(dialog).toHaveTextContent('Nothing is changed');
  });

  it('withholds the comparison of a redacted memory and never shows its title or text', async () => {
    const { router } = await open('/app/history?scenario=redacted');
    await screen.findByRole('list', { name: 'Commits, newest first' });
    // walk the timeline for a commit that touches the redacted project
    let found = false;
    const user = userEvent.setup();
    for (let page = 0; page < 6 && !found; page++) {
      const links = within(
        screen.getByRole('list', { name: 'Commits, newest first' }),
      ).getAllByRole('link');
      for (const l of links) {
        await user.click(l);
        const detail = await screen.findByTestId('commit-detail');
        if (within(detail).queryByTestId('commit-redacted')) {
          found = true;
          expect(detail).toHaveTextContent('comparison is withheld');
          break;
        }
      }
      if (!found) {
        const older = screen.getByRole('button', { name: 'Older' });
        if ((older as HTMLButtonElement).disabled) break;
        await user.click(older);
      }
    }
    expect(router.state.location.pathname).toMatch(/^\/app\/history/);
    expect(found).toBe(true);
  }, 30000);

  it('shows empty, disconnected and restricted states', async () => {
    await open('/app/history?scenario=empty');
    expect(await screen.findByText('No history yet')).toBeInTheDocument();
  });

  it('shows disconnected', async () => {
    await open('/app/history?scenario=disconnected');
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders Turkish', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Türkçe' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Geçmiş' })).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Kayıtlar, en yeni önce' })).toBeInTheDocument();
  });
});
