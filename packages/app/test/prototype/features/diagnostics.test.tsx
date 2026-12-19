import { screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

async function open(path = '/app/diagnostics') {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1 });
  return view;
}

describe('diagnostics screen', () => {
  beforeAll(async () => {
    await import('../../../src/prototype/features/diagnostics/Page');
  }, 60_000);

  it('shows demo daemon status, compatibility without any fabricated remote value, SDK and schema', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeInTheDocument();
    expect(await screen.findByText('Healthy (simulated)')).toBeInTheDocument();
    expect(
      screen.getByText('Expected contract version (bundled with this build)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Not available in the demo')).toBeInTheDocument();
    expect(screen.getByText('0.1.0-dev.0')).toBeInTheDocument();
    expect(await screen.findByText('Journal mode')).toBeInTheDocument();
  });

  it('lists the diagnostic checks with statuses and the index spaces with progress', async () => {
    await open();
    const checks = await screen.findByRole('table', { name: 'Diagnostic checks' });
    expect(within(checks).getAllByRole('row')).toHaveLength(11);
    expect(within(checks).getByText('Backup age')).toBeInTheDocument();
    expect(within(checks).getAllByText('Needs attention').length).toBeGreaterThan(0);
    const spaces = await screen.findByRole('table', { name: 'Index spaces' });
    expect(within(spaces).getAllByRole('progressbar')).toHaveLength(2);
  });

  it('lists operations without a confirmed result and troubleshooting guidance', async () => {
    await open();
    const ops = await screen.findByRole('table', { name: 'Operations without a confirmed result' });
    expect(within(ops).getByText('op_003')).toBeInTheDocument();
    expect(screen.getByText('The daemon is unreachable')).toBeInTheDocument();
  });

  it('shows an unavailable state, never an empty vault, when disconnected', async () => {
    await open('/app/diagnostics?scenario=disconnected');
    expect(await screen.findByText('Daemon status is unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Diagnostic checks' })).not.toBeInTheDocument();
    expect(screen.getByText(/Unavailable \(simulated outage\)/)).toBeInTheDocument();
    expect(screen.getByText('Not available in the demo')).toBeInTheDocument();
  });

  it('shows restricted states for admin-only sections without revealing data', async () => {
    await open('/app/diagnostics?scenario=restricted');
    expect((await screen.findAllByText('Access restricted')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('table', { name: 'Diagnostic checks' })).not.toBeInTheDocument();
  });

  it('renders the title in Turkish', async () => {
    renderPrototype({
      path: '/app/diagnostics',
      adapterOptions: { systemTheme: 'light', systemLocale: 'tr' },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tanılama' })).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    await open();
    await screen.findByRole('table', { name: 'Diagnostic checks' });
    await screen.findByRole('table', { name: 'Index spaces' });
    await expectNoA11yViolations();
  });
});
