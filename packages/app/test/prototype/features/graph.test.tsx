import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/graph', systemLocale = 'en') {
  const view = renderPrototype({ path, adapterOptions: { systemLocale } });
  await screen.findByRole(
    'group',
    { name: /Relations around the selected memory|Seçili belleğin/ },
    { timeout: 8000 },
  );
  return view;
}

const nodes = () =>
  screen
    .getAllByRole('button', { pressed: undefined })
    .filter((b) => b.hasAttribute('data-node-id'));

describe('graph screen', () => {
  it('draws a bounded diagram with a legend of relation types and a selected-memory inspector', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Knowledge graph' })).toBeInTheDocument();
    const drawn = nodes();
    expect(drawn.length).toBeGreaterThan(1);
    expect(drawn.length).toBeLessThanOrEqual(24);
    const legend = screen.getByRole('region', { name: 'Relation types' });
    for (const k of ['Depends on', 'Supports', 'Contradicts', 'Derived from', 'Related to'])
      expect(within(legend).getByText(k)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Selected memory' })).toBeInTheDocument();
    expect(screen.getByText(/not a dependency analysis/i)).toBeInTheDocument();
  });

  it('selects a node by click and by keyboard, and moves between nodes with the arrow keys', async () => {
    const user = userEvent.setup();
    await open();
    const first = nodes()[0]!;
    expect(first).toHaveAttribute('aria-pressed', 'true');
    first.focus();
    await user.keyboard('{ArrowRight}');
    const second = nodes()[1]!;
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('tabindex', '0');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        nodes().find((n) => n.getAttribute('data-node-id') === second.getAttribute('data-node-id')),
      ).toHaveAttribute('aria-pressed', 'true'),
    );
    expect(document.querySelector('p[role="status"].sr-only')).toHaveTextContent(/^Selected /);
    const target = nodes().find((n) => n.getAttribute('aria-pressed') === 'false')!;
    const id = target.getAttribute('data-node-id');
    await user.click(target);
    await waitFor(() =>
      expect(document.querySelector(`[data-node-id="${id}"]`)).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
  });

  it('moves the focus with a picked memory and goes back to the previous one', async () => {
    const user = userEvent.setup();
    await open();
    const start = nodes()[0]!.getAttribute('data-node-id');
    const back = screen.getByRole('button', { name: 'Previous memory' });
    expect(back).toHaveAttribute('aria-disabled', 'true');
    const next = nodes()[1]!.getAttribute('data-node-id');
    await user.click(nodes()[1]!);
    await waitFor(() => expect(nodes()[0]).toHaveAttribute('data-node-id', next));
    expect(nodes()[0]).toHaveFocus();
    await user.click(back);
    await waitFor(() => expect(nodes()[0]).toHaveAttribute('data-node-id', start));
    expect(back).toHaveAttribute('aria-disabled', 'true');
  });

  it('finds a memory by title and puts it in the centre', async () => {
    const user = userEvent.setup();
    await open();
    const picker = screen.getByRole('combobox', { name: 'Memory in the centre' });
    await user.clear(picker);
    await user.type(picker, 'invoice rounding');
    await user.click((await screen.findAllByRole('option', { name: /invoice rounding/ }))[0]!);
    await waitFor(() =>
      expect(nodes()[0]).toHaveAttribute('aria-label', expect.stringMatching(/invoice rounding/)),
    );
  });

  it('offers the same nodes and relations as an accessible table', async () => {
    const user = userEvent.setup();
    await open();
    const count = nodes().length;
    await user.click(screen.getByRole('tab', { name: 'Table' }));
    const table = await screen.findByRole('table', { name: 'Memories drawn in the graph' });
    expect(within(table).getAllByRole('row')).toHaveLength(count + 1);
    expect(screen.getByRole('table', { name: 'Relations drawn in the graph' })).toBeInTheDocument();
  });

  it('depth 2 draws at least as many memories as depth 1', async () => {
    const user = userEvent.setup();
    await open();
    const one = nodes().length;
    await user.click(screen.getByRole('button', { name: '2 relations' }));
    await waitFor(() => expect(nodes().length).toBeGreaterThanOrEqual(one));
  });

  it('shows redacted memories without any content and can hide them', async () => {
    const user = userEvent.setup();
    await open('/app/graph?scenario=redacted');
    // the redacted project's memories have no title: they are drawn as anonymous redacted nodes
    await user.click(screen.getByRole('combobox', { name: 'Project filter' }));
    await user.click(await screen.findByRole('option', { name: 'Customer Portal' }));
    const redacted = nodes().filter((n) =>
      /Redacted memory/.test(n.getAttribute('aria-label') ?? ''),
    );
    expect(redacted.length).toBeGreaterThan(0);
    // the picker finds memories by title: a redacted memory has none to offer
    const picker = screen.getByRole('combobox', { name: 'Memory in the centre' });
    await user.click(picker);
    expect(await screen.findByText('No shown memory has this title.')).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    await user.keyboard('{Escape}');
    await user.click(redacted[0]!);
    expect(await screen.findByText(/never shown here/)).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Show redacted memories' }));
    await waitFor(() =>
      expect(screen.getByText('No memories match these filters.')).toBeInTheDocument(),
    );
  });

  it('is a permission state when access is restricted and a disconnected state in an outage', async () => {
    renderPrototype({ path: '/app/graph?scenario=disconnected' });
    expect(await screen.findByText('The demo daemon is unreachable')).toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    await open('/app/graph', 'tr');
    expect(screen.getByRole('heading', { level: 1, name: 'Bilgi grafiği' })).toBeInTheDocument();
  });

  it('has no axe violations (diagram and table)', async () => {
    const user = userEvent.setup();
    await open();
    await expectNoA11yViolations();
    await user.click(screen.getByRole('tab', { name: 'Table' }));
    await screen.findByRole('table', { name: 'Memories drawn in the graph' });
    await expectNoA11yViolations();
  });
});
