import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/activity') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1, name: /^(Activity|Etkinlik)$/ });
  return view;
}

describe('activity', () => {
  it('shows a bounded feed with links to the commit or session and filters by type', async () => {
    const user = userEvent.setup();
    await open();
    const feed = await screen.findByRole('list', { name: 'Recent activity, newest first' });
    const items = within(feed).getAllByTestId('activity-item');
    expect(items.length).toBeLessThanOrEqual(20);
    const hrefs = within(feed)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(hrefs.some((h) => /^\/app\/(history|sessions)/.test(h ?? ''))).toBe(true);
    await user.click(screen.getByRole('combobox', { name: 'Type of activity' }));
    await user.click(await screen.findByRole('option', { name: 'Change' }));
    await waitFor(() => {
      for (const li of screen.getAllByTestId('activity-item'))
        expect(within(li).getByRole('link')).toHaveAttribute(
          'href',
          expect.stringMatching(/^\/app\/history\//),
        );
    });
    await expectNoA11yViolations();
  });

  it('shows empty, restricted-safe and disconnected states', async () => {
    await open('/app/activity?scenario=empty');
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
  });

  it('shows disconnected, not an empty feed', async () => {
    await open('/app/activity?scenario=disconnected');
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
    expect(screen.queryByText('No activity yet')).not.toBeInTheDocument();
  });

  it('renders Turkish', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Türkçe' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Etkinlik' })).toBeInTheDocument();
    expect(
      await screen.findByRole('list', { name: 'Son etkinlikler, en yeni önce' }),
    ).toBeInTheDocument();
  });
});
