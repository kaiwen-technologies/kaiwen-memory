import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/search') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1, name: /^(Search|Arama)$/ });
  return view;
}

describe('search', () => {
  it('labels the retrieval as lexical and dense/hybrid as experimental, and starts empty', async () => {
    await open();
    expect(screen.getByTestId('search-experimental')).toHaveTextContent(/experimental/i);
    expect(screen.getByText('Search the memories')).toBeInTheDocument();
  });

  it('returns bounded results with a snippet, evidence, a synthetic relative score and a detail', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(screen.getByRole('searchbox', { name: 'Search for' }), 'rounding');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const hits = await screen.findAllByTestId('search-hit');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(8);
    expect(hits[0]).toHaveTextContent(/Synthetic relative score: 100%/);
    expect(hits[0]!.querySelector('mark')).not.toBeNull();
    expect(hits[0]).toHaveTextContent(/Evidence|No evidence/);
    await user.click(within(hits[0]!).getByRole('button', { name: /^Details of/ }));
    const detail = await screen.findByTestId('search-detail');
    expect(within(detail).getByRole('link', { name: 'Open the memory' })).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('shows a no-results state', async () => {
    await open('/app/search?q=zzzznomatch');
    expect(await screen.findByText('No results')).toBeInTheDocument();
  });

  it('can be cancelled while loading', async () => {
    const user = userEvent.setup();
    await open('/app/search?q=rounding&scenario=loading');
    await user.click(await screen.findByRole('button', { name: 'Cancel the search' }));
    expect(await screen.findByTestId('search-cancelled')).toHaveTextContent(
      'The search was cancelled.',
    );
    await user.click(screen.getByRole('button', { name: 'Search again' }));
    await waitFor(() => expect(screen.queryByTestId('search-cancelled')).not.toBeInTheDocument());
  });

  it('shows disconnected and restricted states without leaking results', async () => {
    await open('/app/search?q=rounding&scenario=disconnected');
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
    expect(screen.queryByTestId('search-hit')).not.toBeInTheDocument();
  });

  it('never returns redacted memories in the redacted scenario', async () => {
    await open('/app/search?q=login&scenario=redacted');
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull());
    await screen.findAllByText(/./, { selector: 'h1' });
    await waitFor(() => {
      const hits = screen.queryAllByTestId('search-hit');
      for (const h of hits) expect(h).not.toHaveTextContent(/error messages never reveal/i);
    });
  });

  it('renders Turkish', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Türkçe' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Arama' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ara' })).toBeInTheDocument();
  });
});
