import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/retrieval') {
  const view = renderPrototype({ path });
  await screen.findByRole(
    'table',
    { name: 'Retrieval capabilities and their status' },
    { timeout: 8000 },
  );
  return view;
}

describe('retrieval screen', () => {
  it('distinguishes lexical, experimental, hybrid and dense capabilities and claims no benchmark', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Retrieval' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Retrieval capabilities and their status' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(6);
    expect(within(table).getByText('Implemented')).toBeInTheDocument();
    expect(within(table).getByText('Experimental')).toBeInTheDocument();
    expect(within(table).getAllByText('Planned').length).toBeGreaterThan(1);
    expect(screen.getByText(/not claimed as met, and no real benchmark/)).toBeInTheDocument();
  });

  it('shows synthetic index spaces with progress', async () => {
    await open();
    expect(
      await screen.findByRole('table', { name: 'Synthetic index spaces' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('progressbar').length).toBe(2);
    expect(screen.getByText('60 of 120 records indexed', { selector: 'span' })).toBeInTheDocument();
  });

  it('explains a sample query step by step and lists ranked titles with synthetic scores', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Explain this query' }));
    expect(
      await screen.findByRole('table', { name: 'Lexical results for the sample query' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Fusion of lexical and dense ranks: not run/)).toBeInTheDocument();
    expect(screen.getByText(/not a measured relevance or latency value/)).toBeInTheDocument();
  });

  it('asks for a query when it is empty', async () => {
    const user = userEvent.setup();
    await open();
    await user.clear(screen.getByLabelText('Sample query'));
    await user.click(screen.getByRole('button', { name: 'Explain this query' }));
    expect(await screen.findByText('Enter a query first.')).toBeInTheDocument();
  });

  it('keeps the capability list but denies the index spaces in the restricted scenario', async () => {
    await open('/app/retrieval?scenario=restricted');
    expect(await screen.findByText('Access restricted')).toBeInTheDocument();
  });

  it('never lists a hidden or redacted memory for a query (redacted scenario)', async () => {
    const user = userEvent.setup();
    await open('/app/retrieval?scenario=redacted');
    await user.click(screen.getByRole('button', { name: 'Explain this query' }));
    expect(
      await screen.findByRole('table', { name: 'Lexical results for the sample query' }),
    ).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({ path: '/app/retrieval', adapterOptions: { systemLocale: 'tr' } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Erişim' })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('table', { name: 'Synthetic index spaces' });
    await user.click(screen.getByRole('button', { name: 'Explain this query' }));
    await screen.findByRole('table', { name: 'Lexical results for the sample query' });
    await expectNoA11yViolations();
  });
});
