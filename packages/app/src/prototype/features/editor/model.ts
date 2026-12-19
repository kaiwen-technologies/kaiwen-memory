import type { Memory } from '@kaiwen-technologies/api-client';
import type { FieldChange } from '../history/diff';

/** The editable fields of a memory as the form holds them (importance is text until it is validated). */
export interface Draft {
  title: string;
  content: string;
  kind: string;
  importance: string;
  pinned: boolean;
}

export const NEW_DRAFT: Draft = {
  title: '',
  content: '',
  kind: 'note',
  importance: '50',
  pinned: false,
};

export const MAX_TITLE = 200;
export const MAX_CONTENT = 20_000;

export const DRAFT_FIELDS = ['title', 'content', 'kind', 'importance', 'pinned'] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];

/** Fields whose change alters what the memory says: they need a stated reason. */
export const SEMANTIC_FIELDS: readonly DraftField[] = ['title', 'content', 'kind'];

export function draftOf(memory: Memory | null): Draft {
  if (!memory) return NEW_DRAFT;
  return {
    title: memory.title,
    content: memory.content,
    kind: memory.kind,
    importance: String(memory.importance),
    pinned: memory.pinned,
  };
}

export function changedFields(base: Draft, draft: Draft): DraftField[] {
  return DRAFT_FIELDS.filter((f) => base[f] !== draft[f]);
}

export function isSemantic(changed: readonly DraftField[]): boolean {
  return changed.some((f) => SEMANTIC_FIELDS.includes(f));
}

export type DraftErrors = Partial<Record<'title' | 'content' | 'importance' | 'reason', string>>;
export const ERROR_KEYS = {
  titleRequired: 'titleRequired',
  titleLong: 'titleLong',
  contentLong: 'contentLong',
  importanceRange: 'importanceRange',
  reasonRequired: 'reasonRequired',
} as const;

/** Validation of the draft; values are keys of `product.editor.errors`. */
export function validate(
  draft: Draft,
  reason: string,
  reasonRequired: boolean,
): Partial<Record<keyof DraftErrors, keyof typeof ERROR_KEYS>> {
  const errors: Partial<Record<keyof DraftErrors, keyof typeof ERROR_KEYS>> = {};
  if (draft.title.trim() === '') errors.title = 'titleRequired';
  else if (draft.title.length > MAX_TITLE) errors.title = 'titleLong';
  if (draft.content.length > MAX_CONTENT) errors.content = 'contentLong';
  const n = Number(draft.importance);
  if (draft.importance.trim() === '' || !Number.isInteger(n) || n < 0 || n > 100)
    errors.importance = 'importanceRange';
  if (reasonRequired && reason.trim() === '') errors.reason = 'reasonRequired';
  return errors;
}

/** The values of the changed fields as the field diff shows them. */
export function fieldChanges(base: Draft, draft: Draft): FieldChange[] {
  return changedFields(base, draft).map((f) => ({
    field: f,
    before: f === 'importance' ? Number(base[f]) : base[f],
    after: f === 'importance' ? Number(draft[f]) : draft[f],
  }));
}

/** Reads the memory again; resolves to undefined when it cannot be read. */
export type Reload = () => Promise<Memory | undefined>;
