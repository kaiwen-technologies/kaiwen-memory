import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdaptiveTable } from '../../src/prototype/shell';

function Sample({ rows }: { rows: string[] }) {
  return (
    <AdaptiveTable data-testid="frame">
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Kind</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <td>{r}</td>
              <td>note</td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdaptiveTable>
  );
}

/** The test DOM has no layout: the needed width of the table is given, the frame is 0 px wide. */
const tableNeeds = (px: number) =>
  vi.spyOn(HTMLTableElement.prototype, 'scrollWidth', 'get').mockReturnValue(px);

afterEach(() => vi.restoreAllMocks());

describe('adaptive table', () => {
  it('leaves a table that fits alone', () => {
    tableNeeds(0);
    render(<Sample rows={['a']} />);
    expect(screen.getByTestId('frame')).not.toHaveAttribute('data-stacked');
    expect(screen.getByRole('table')).not.toHaveAttribute('role');
  });

  it('stacks a table that does not fit, labels every cell and keeps the table roles', async () => {
    tableNeeds(500);
    const view = render(<Sample rows={['a']} />);
    expect(screen.getByTestId('frame')).toHaveAttribute('data-stacked');
    const table = screen.getByRole('table');
    expect(table).toHaveAttribute('role', 'table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(2);
    expect(within(table).getByRole('cell', { name: 'note' })).toHaveAttribute('data-label', 'Kind');
    // rows that arrive later (paging, filters) are labelled too
    view.rerender(<Sample rows={['a', 'b']} />);
    await waitFor(() =>
      expect(screen.getByRole('cell', { name: 'b' })).toHaveAttribute('data-label', 'Name'),
    );
  });

  it('becomes a table again when it fits', async () => {
    const width = tableNeeds(500);
    const view = render(<Sample rows={['a']} />);
    expect(screen.getByTestId('frame')).toHaveAttribute('data-stacked');
    width.mockReturnValue(0);
    view.rerender(<Sample rows={['a', 'b']} />);
    await waitFor(() => expect(screen.getByTestId('frame')).not.toHaveAttribute('data-stacked'));
    expect(screen.getByRole('table')).not.toHaveAttribute('role');
  });

  it('labels a cell that spans columns with all of their names', () => {
    tableNeeds(500);
    render(
      <AdaptiveTable>
        <table>
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>content</td>
              <td colSpan={2}>see below</td>
            </tr>
          </tbody>
        </table>
      </AdaptiveTable>,
    );
    expect(screen.getByRole('cell', { name: 'see below' })).toHaveAttribute(
      'data-label',
      'Before / After',
    );
  });

  it('stacks when a long text would be squeezed into a strip', () => {
    tableNeeds(0);
    vi.spyOn(HTMLTableCellElement.prototype, 'clientWidth', 'get').mockReturnValue(80);
    render(<Sample rows={['a text that is much longer than one narrow column can show']} />);
    expect(screen.getByTestId('frame')).toHaveAttribute('data-stacked');
  });
});
