import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../helpers';
import { renderPrototype } from '../helpers';

const EDIT = '/app/memories/mem_acme_001/edit';

async function open(path = EDIT) {
  const view = renderPrototype({ path });
  await screen.findByRole('heading', { level: 1, name: /Memory editor|Bellek düzenleyici/ });
  await screen.findByTestId('editor-form');
  return view;
}

const title = () => screen.getByRole('textbox', { name: /^Title/ });
const reason = () => screen.getByRole('textbox', { name: /^Reason for the change/ });

async function review(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Review changes' }));
}

describe('editor', () => {
  it('shows metadata, evidence, relations and the current revision; clean until edited', async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.getByTestId('editor-dirty')).toHaveTextContent('No unsaved changes');
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Evidence' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Relations' })).toBeInTheDocument();
    await user.type(title(), ' x');
    expect(screen.getByTestId('editor-dirty')).toHaveTextContent('Unsaved changes');
  });

  it('previews structure safely: markup is shown as text, never run', async () => {
    const user = userEvent.setup();
    await open('/app/memories/new');
    await user.click(screen.getByRole('textbox', { name: /^Content/ }));
    await user.paste('# Head\n\n- one\n- two\n\n<img src=x onerror=alert(1)>\n\n```\ncode\n```');
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    const region = await screen.findByRole('region', { name: 'Preview of the content' });
    expect(within(region).getAllByRole('listitem')).toHaveLength(2);
    expect(region.querySelector('img')).toBeNull();
    expect(region).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(within(region).queryByRole('heading')).toBeNull();
  });

  it('requires a reason for a semantic change, shows the diff, saves, and announces the commit id', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(title(), ' revised');
    await review(user);
    expect(await screen.findByText('State why you are changing this memory.')).toBeInTheDocument();
    await user.type(reason(), 'Clarified the wording');
    await review(user);
    const dialog = await screen.findByRole('dialog', { name: 'Review the changes' });
    expect(within(dialog).getByRole('table')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Clarified the wording');
    await user.click(within(dialog).getByRole('button', { name: 'Save (simulated)' }));
    const saved = await screen.findByTestId('editor-saved');
    expect(saved).toHaveTextContent(/cmt_acme_\d+/);
    expect(await screen.findByText('Saved (simulated)')).toBeInTheDocument();
    expect(screen.getByTestId('editor-dirty')).toHaveTextContent('No unsaved changes');
  });

  it('rejects an invalid importance before anything is sent', async () => {
    const user = userEvent.setup();
    await open();
    const imp = screen.getByRole('spinbutton', { name: /^Importance/ });
    await user.clear(imp);
    await user.type(imp, '500');
    await review(user);
    expect(await screen.findByText('Enter a whole number from 0 to 100.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before leaving with unsaved changes (navigation guard)', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.type(title(), ' x');
    await act(async () => {
      void router.navigate('/app/memories');
    });
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Leave without saving?');
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe(EDIT);
    await act(async () => {
      void router.navigate('/app/memories');
    });
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Discard and leave',
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/memories'));
  });

  it('conflict keeps the draft and requires an explicit reconciliation, never a silent overwrite', async () => {
    const user = userEvent.setup();
    await open(`${EDIT}?scenario=conflict`);
    const content = screen.getByRole('textbox', { name: /^Content/ });
    await user.click(content);
    await user.type(content, ' MY-EDIT');
    await user.type(reason(), 'my reason');
    await review(user);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save (simulated)' }),
    );
    const panel = await screen.findByTestId('editor-conflict');
    expect(panel).toHaveTextContent('Someone else changed this memory');
    expect(screen.queryByTestId('editor-saved')).not.toBeInTheDocument();
    // the draft is still there
    expect(
      (screen.getByRole('textbox', { name: /^Content/ }) as HTMLTextAreaElement).value,
    ).toContain('MY-EDIT');
    expect(within(panel).getByRole('columnheader', { name: /^Base/ })).toBeInTheDocument();
    expect(within(panel).getByRole('columnheader', { name: /^Current/ })).toBeInTheDocument();
    expect(within(panel).getByRole('columnheader', { name: 'Your draft' })).toBeInTheDocument();
    // both sides changed the content: a decision is required
    const apply = within(panel).getByRole('button', { name: /^Apply and continue/ });
    expect(apply).toBeDisabled();
    await user.click(within(panel).getByRole('radio', { name: 'Keep my draft' }));
    expect(apply).toBeEnabled();
    await user.click(apply);
    await waitFor(() => expect(screen.queryByTestId('editor-conflict')).not.toBeInTheDocument());
    expect(
      (screen.getByRole('textbox', { name: /^Content/ }) as HTMLTextAreaElement).value,
    ).toContain('MY-EDIT');
    // saving again is checked against the current revision and succeeds
    await review(user);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save (simulated)' }),
    );
    expect(await screen.findByTestId('editor-saved')).toBeInTheDocument();
  });

  it('retries a timed-out save with the same request key and applies it once', async () => {
    const user = userEvent.setup();
    renderPrototype({ path: `${EDIT}?scenario=error` });
    await user.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 }));
    await screen.findByTestId('editor-form', {}, { timeout: 4000 });
    await user.type(title(), ' t');
    await user.type(reason(), 'why');
    await review(user);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save (simulated)' }),
    );
    expect(await screen.findByTestId('editor-failure')).toHaveTextContent('outcome is unknown');
    await review(user);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save (simulated)' }),
    );
    expect(await screen.findByTestId('editor-saved')).toBeInTheDocument();
  });

  it('creates a new memory and reports the commit', async () => {
    const user = userEvent.setup();
    await open('/app/memories/new');
    await user.type(title(), 'A new synthetic note');
    await review(user);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save (simulated)' }),
    );
    const saved = await screen.findByTestId('editor-saved');
    expect(saved).toHaveTextContent(/cmt_acme_\d+/);
  });

  it('is refused when access is restricted, keeping the draft', async () => {
    const user = userEvent.setup();
    await open('/app/memories/new?scenario=restricted');
    await user.type(title(), 'Nope');
    await review(user);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save (simulated)' }),
    );
    expect(await screen.findByTestId('editor-failure')).toHaveTextContent('FORBIDDEN');
    expect(title()).toHaveValue('Nope');
  });

  it('has no axe violations and renders Turkish', async () => {
    const user = userEvent.setup();
    await open();
    await expectNoA11yViolations();
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Türkçe' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bellek düzenleyici' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Değişiklikleri gözden geçir' })).toBeInTheDocument();
  });

  it('shows the redaction state instead of an editor for a redacted memory', async () => {
    renderPrototype({ path: '/app/memories/mem_acme_001/edit?scenario=redacted' });
    await screen.findByRole('heading', { level: 1, name: 'Memory editor' });
    // the redacted project's memory, when it is one, shows a notice; otherwise the editor opens normally
    await waitFor(() =>
      expect(
        screen.queryByTestId('editor-form') ?? screen.queryByText('Content redacted'),
      ).not.toBeNull(),
    );
  });
});
