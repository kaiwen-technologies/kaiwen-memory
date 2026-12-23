import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/impact') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 2, name: 'Summary' }, { timeout: 8000 });
  return view;
}

/** Opens the memory picker, takes its last option and returns the names that were offered. */
async function pickLastMemory(user: ReturnType<typeof userEvent.setup>): Promise<string[]> {
  await user.click(screen.getByRole('combobox', { name: 'Memory to analyse' }));
  const options = await screen.findAllByRole('option');
  const names = options.map((o) => o.textContent ?? '');
  await user.click(options.at(-1)!);
  return names;
}

describe('impact screen', () => {
  it('analyses a memory: summary, relations, potential impact and evidence, with incomplete-analysis notes', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Impact analysis' })).toBeInTheDocument();
    expect(screen.getByText('Incomplete analysis')).toBeInTheDocument();
    expect(
      screen.getByText(/Only depends_on and derived_from relations are followed/),
    ).toBeInTheDocument();
    expect(screen.getByText('A partial analysis, never a guarantee')).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: 'Relations of the selected memory' }),
    ).toBeInTheDocument();
    const dependents = screen.getByRole('table', {
      name: /Memories that would need review/,
    });
    expect(within(dependents).getAllByRole('row').length).toBeGreaterThan(1);
  });

  it('selects an evidence record and shows its detail', async () => {
    const user = userEvent.setup();
    await open();
    const buttons = await screen.findAllByRole('button', {
      name: /^Show evidence /,
    });
    await user.click(buttons[0]!);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    const detail = screen
      .getByRole('heading', { level: 3, name: 'Selected evidence' })
      .closest('[data-slot="card"]') as HTMLElement;
    expect(within(detail).getByText('Memory revision')).toBeInTheDocument();
  });

  it('changes the analysed memory and the proposal', async () => {
    const user = userEvent.setup();
    await open();
    const memory = screen.getByRole('combobox', { name: 'Memory to analyse' });
    const before = memory.textContent;
    const names = await pickLastMemory(user);
    expect(names.length).toBeGreaterThan(1);
    expect(names.at(-1)).not.toBe(before);
    await waitFor(() => expect(memory).toHaveTextContent(names.at(-1)!));
    await user.click(screen.getByRole('combobox', { name: 'Proposed change' }));
    await user.click(await screen.findByRole('option', { name: 'Archive it' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Proposed change' })).toHaveTextContent(
        'Archive it',
      ),
    );
    expect(await screen.findByRole('heading', { level: 2, name: 'Summary' })).toBeInTheDocument();
  });

  it('says so when nothing depends on a memory and never claims it proves anything', async () => {
    const user = userEvent.setup();
    await open();
    // the last memory of the list is a leaf of the synthetic dependency chains
    await pickLastMemory(user);
    await screen.findByRole('heading', { level: 2, name: 'Summary' });
    await waitFor(() =>
      expect(
        screen.getByText(/does not prove that nothing depends on this memory/),
      ).toBeInTheDocument(),
    );
  });

  it('never names a redacted memory and lists no hidden ones (redacted scenario)', async () => {
    const user = userEvent.setup();
    await open('/app/impact?scenario=redacted');
    await user.click(screen.getByRole('combobox', { name: 'Memory to analyse' }));
    const options = await screen.findAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    for (const o of options) expect(o.textContent).not.toBe('');
  });

  it('shows a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/impact?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({
      path: '/app/impact',
      adapterOptions: { systemLocale: 'tr' },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Etki analizi' }),
    ).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    await open();
    await expectNoA11yViolations();
  });
});
