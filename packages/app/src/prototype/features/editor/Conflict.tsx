import type { Memory } from '@kaiwen-technologies/api-client';
import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  ConfirmationDialog,
  Label,
  RadioGroup,
  RadioGroupItem,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kaiwen-technologies/ui';
import { TriangleAlertIcon } from 'lucide-react';
import * as React from 'react';
import { useEnumLabel } from '../memories/parts';
import { DRAFT_FIELDS, draftOf, type Draft, type DraftField } from './model';

type Choice = 'mine' | 'theirs';

/** Default only where one side did not touch the field; when both sides changed it differently the user must decide. */
function defaultChoice(
  base: string | boolean,
  mine: string | boolean,
  theirs: string | boolean,
): Choice | undefined {
  if (mine === base) return 'theirs';
  if (theirs === base) return 'mine';
  return undefined;
}

export interface ConflictProps {
  /** The memory as the draft started from it. */
  base: Memory;
  /** The memory as it is now (a newer revision). */
  current: Memory;
  /** The draft the user is holding; it is never discarded by this panel unless the user says so. */
  mine: Draft;
  onApply: (resolved: Draft, current: Memory) => void;
  onDiscardMine: (current: Memory) => void;
  onClose: () => void;
}

/**
 * Base / current / incoming comparison after a revision conflict, with an explicit choice per field. Nothing is
 * saved here: applying a resolution only rebuilds the draft on top of the current revision, which the user then
 * reviews and saves like any other change.
 */
export function ConflictPanel({
  base,
  current,
  mine,
  onApply,
  onDiscardMine,
  onClose,
}: ConflictProps) {
  const { t } = useTranslation();
  const enumLabel = useEnumLabel();
  const baseDraft = draftOf(base);
  const theirs = draftOf(current);
  const rows = DRAFT_FIELDS.filter((f) => mine[f] !== theirs[f]);
  const [choices, setChoices] = React.useState<Partial<Record<DraftField, Choice>>>(() => {
    const out: Partial<Record<DraftField, Choice>> = {};
    for (const f of rows) {
      const c = defaultChoice(baseDraft[f], mine[f], theirs[f]);
      if (c) out[f] = c;
    }
    return out;
  });
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const undecided = rows.filter((f) => !choices[f]);

  const show = (field: DraftField, value: string | boolean): React.ReactNode => {
    if (typeof value === 'boolean')
      return value ? t('product.history.diff.yes') : t('product.history.diff.no');
    if (field === 'kind') return enumLabel('kind', value);
    if (field === 'content')
      return (
        <pre className="max-h-32 overflow-auto font-sans text-xs whitespace-pre-wrap">{value}</pre>
      );
    return value;
  };

  return (
    <section
      aria-labelledby="editor-conflict-heading"
      data-testid="editor-conflict"
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <Alert variant="destructive">
        <TriangleAlertIcon aria-hidden="true" />
        <AlertTitle id="editor-conflict-heading">{t('product.editor.conflict.title')}</AlertTitle>
        <AlertDescription>
          {t('product.editor.conflict.body', { base: base.revision, current: current.revision })}
        </AlertDescription>
      </Alert>

      {rows.length === 0 ? (
        <p className="text-sm">{t('product.editor.conflict.sameAsCurrent')}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableCaption className="sr-only">{t('product.editor.conflict.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('product.editor.conflict.field')}</TableHead>
                <TableHead scope="col">
                  {t('product.editor.conflict.base', { revision: base.revision })}
                </TableHead>
                <TableHead scope="col">
                  {t('product.editor.conflict.current', { revision: current.revision })}
                </TableHead>
                <TableHead scope="col">{t('product.editor.conflict.incoming')}</TableHead>
                <TableHead scope="col">{t('product.editor.conflict.resolution')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((f) => (
                <TableRow key={f}>
                  <TableCell className="font-medium whitespace-normal">
                    {t(`product.history.fields.${f}`)}
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    {show(f, baseDraft[f])}
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    {show(f, theirs[f])}
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">{show(f, mine[f])}</TableCell>
                  <TableCell className="align-top whitespace-normal">
                    <RadioGroup
                      aria-label={t('product.editor.conflict.choiceFor', {
                        field: t(`product.history.fields.${f}`),
                      })}
                      value={choices[f] ?? ''}
                      onValueChange={(v) => setChoices((c) => ({ ...c, [f]: v as Choice }))}
                    >
                      {(['mine', 'theirs'] as const).map((c) => (
                        <div key={c} className="flex items-center gap-2">
                          <RadioGroupItem value={c} id={`conflict-${f}-${c}`} />
                          <Label htmlFor={`conflict-${f}-${c}`}>
                            {c === 'mine'
                              ? t('product.editor.conflict.keepMine')
                              : t('product.editor.conflict.useCurrent')}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {undecided.length > 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t('product.editor.conflict.undecided', { count: undecided.length })}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">{t('product.editor.conflict.note')}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={undecided.length > 0}
          onClick={() => {
            const resolved: Draft = { ...mine };
            for (const f of rows) {
              if (choices[f] === 'theirs') {
                // each field has its own type; the assignment is by name and the values come from the same field
                (resolved as unknown as Record<string, string | boolean>)[f] = theirs[f];
              }
            }
            onApply(resolved, current);
          }}
        >
          {t('product.editor.conflict.apply', { revision: current.revision })}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {t('product.editor.conflict.keepEditing')}
        </Button>
        <Button variant="destructive" onClick={() => setConfirmDiscard(true)}>
          {t('product.editor.conflict.discardMine')}
        </Button>
      </div>
      <ConfirmationDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title={t('product.editor.conflict.discardTitle')}
        description={t('product.editor.conflict.discardBody', { revision: current.revision })}
        confirmLabel={t('product.editor.conflict.discardConfirm')}
        cancelLabel={t('product.editor.conflict.discardCancel')}
        destructive
        onConfirm={() => onDiscardMine(current)}
      />
    </section>
  );
}
