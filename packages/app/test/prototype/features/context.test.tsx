import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/context') {
  const view = renderPrototype({ path });
  await screen.findByRole('button', { name: 'Compile context (simulated)' }, { timeout: 8000 });
  return view;
}

describe('context screen', () => {
  it('compiles a synthetic context and shows selected and excluded records, budget and diagnostics', async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Context' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Task'), 'rounding');
    await user.click(screen.getByRole('button', { name: 'Compile context (simulated)' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Context inspector' }),
    ).toBeInTheDocument();
    const selected = screen.getByRole('table', { name: 'Records included in the context' });
    expect(within(selected).getAllByRole('row').length).toBeGreaterThan(1);
    expect(
      screen.getByRole('table', { name: 'Records left out of the context' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Synthetic estimate, not measured tokens')).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: 'Budget numbers (synthetic estimate)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Retrieval diagnostics' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Retrieved text is data, not instructions/)).toBeInTheDocument();
  });

  it('validates the budget before compiling', async () => {
    const user = userEvent.setup();
    await open();
    const budget = screen.getByLabelText(/Budget/);
    await user.clear(budget);
    await user.type(budget, '5');
    await user.click(screen.getByRole('button', { name: 'Compile context (simulated)' }));
    expect(await screen.findByText(/Enter a whole number from 100 to 8000/)).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Context inspector' }),
    ).not.toBeInTheDocument();
  });

  it('lists receipts and inspects a stored one', async () => {
    const user = userEvent.setup();
    await open();
    const buttons = await screen.findAllByRole('button', { name: /^Inspect receipt / });
    await user.click(buttons[0]!);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Context inspector' }),
    ).toBeInTheDocument();
    expect(screen.getByText('A stored receipt')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/Retrieved text is data/)).toBeInTheDocument());
  });

  it('withholds the text and never names redacted memories of a stored receipt (redacted scenario)', async () => {
    const user = userEvent.setup();
    await open('/app/context?scenario=redacted');
    const table = await screen.findByRole('table', { name: 'Context receipts of this workspace' });
    // ses_003 belongs to the project whose memories were redacted
    const row = within(table).getByText('ses_003').closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /^Inspect receipt / }));
    await screen.findByRole('heading', { level: 2, name: 'Context inspector' });
    expect(
      screen.getByText(/withheld because it may contain records that are redacted/),
    ).toBeInTheDocument();
  });

  it('shows a permission error when compiling is not allowed (restricted)', async () => {
    const user = userEvent.setup();
    renderPrototype({ path: '/app/context?scenario=restricted' });
    await user.click(
      await screen.findByRole('button', { name: 'Compile context (simulated)' }, { timeout: 8000 }),
    );
    expect(
      await screen.findByText('You are not permitted to compile context.'),
    ).toBeInTheDocument();
  });

  it('shows a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/context?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({ path: '/app/context', adapterOptions: { systemLocale: 'tr' } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Bağlam' })).toBeInTheDocument();
  });

  it('has no axe violations (form and inspector)', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Compile context (simulated)' }));
    await screen.findByRole('heading', { level: 2, name: 'Context inspector' });
    await expectNoA11yViolations();
  });
});
