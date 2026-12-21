import type { Principal } from '@kaiwen-technologies/api-client';
import { formatNumber, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Badge,
  Button,
  EmptyState,
  FormField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kaiwen-technologies/ui';
import {
  ArchiveIcon,
  CircleDotIcon,
  FlagIcon,
  GitCommitHorizontalIcon,
  PlayIcon,
  SquareIcon,
  WorkflowIcon,
  type LucideIcon,
} from 'lucide-react';
import * as React from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLocale } from '../../../state/appearance';
import type { ProtoActivity } from '../../data';
import { PageHeader, QueryBoundary, useDemo, useProtoQuery, useRedactionText } from '../../shell';
import { TimeText } from '../memories/parts';

const PAGE_SIZE = 20;
/** A type filter is applied to the loaded page, so a filtered view loads a larger (still bounded) page. */
const FILTERED_LIMIT = 100;
const ANY = '__any';
const TYPES: readonly ProtoActivity['kind'][] = [
  'commit',
  'session_start',
  'session_end',
  'checkpoint',
  'context',
  'operation',
  'backup',
];

const ICONS: Record<ProtoActivity['kind'], LucideIcon> = {
  commit: GitCommitHorizontalIcon,
  session_start: PlayIcon,
  session_end: SquareIcon,
  checkpoint: FlagIcon,
  context: WorkflowIcon,
  operation: CircleDotIcon,
  backup: ArchiveIcon,
};

/** The address that shows the subject of an activity item (there is no page of a single checkpoint or receipt). */
function targetOf(a: ProtoActivity): { to: string; kind: 'commit' | 'session' | 'other' } {
  switch (a.kind) {
    case 'commit':
      return { to: `/app/history/${a.subjectId}`, kind: 'commit' };
    case 'session_start':
    case 'session_end':
      return { to: `/app/sessions/${a.subjectId}`, kind: 'session' };
    case 'checkpoint':
      return { to: '/app/sessions', kind: 'session' };
    case 'context':
      return { to: '/app/context', kind: 'other' };
    case 'operation':
      return { to: '/app/operations', kind: 'other' };
    default:
      return { to: '/app/backup', kind: 'other' };
  }
}

interface ActivityPage {
  items: ProtoActivity[];
  next_cursor: string | null;
}

/** Activity: the recent authorised events of the workspace, filtered by type, each linking to what it concerns. */
export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const [params, setParams] = useSearchParams();
  const type = params.get('type') ?? ANY;
  const items = [
    { value: ANY, label: t('product.activity.filter.all') },
    ...TYPES.map((k) => ({ value: k, label: t(`product.activity.types.${k}`) })),
  ];
  return (
    <div className="flex flex-col gap-4" data-screen="activity">
      <PageHeader screen="activity" />
      <div className="flex flex-wrap items-end gap-3">
        <FormField label={t('product.activity.filter.label')}>
          {(control) => (
            <Select
              items={items}
              value={items.some((i) => i.value === type) ? type : ANY}
              onValueChange={(v) => {
                if (typeof v !== 'string') return;
                setParams(v === ANY ? new URLSearchParams() : new URLSearchParams({ type: v }), {
                  replace: true,
                });
              }}
            >
              <SelectTrigger id={control.id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {items.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <p className="pb-2 text-xs text-muted-foreground">{t('product.activity.filter.hint')}</p>
      </div>
      <Feed
        key={`${demo.workspaceId}|${type}`}
        workspaceId={demo.workspaceId}
        type={type === ANY ? null : type}
      />
    </div>
  );
}

function Feed({ workspaceId, type }: { workspaceId: string; type: string | null }) {
  const redact = useRedactionText();
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [cursors, setCursors] = React.useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const query = useProtoQuery<ActivityPage>({
    operationId: 'proto.list_activity',
    path: { workspace_id: workspaceId },
    query: { limit: type ? FILTERED_LIMIT : PAGE_SIZE, ...(cursor ? { cursor } : {}) },
  });
  // names are a convenience; an administrator read that is refused leaves the ids
  const principals = useProtoQuery<{ items: Principal[] }>({
    operationId: 'proto.list_principals',
  });
  const name = (id: string) => principals.data?.items.find((p) => p.id === id)?.name ?? id;
  return (
    <QueryBoundary
      query={query}
      isEmpty={(d) => d.items.length === 0 && cursors.length === 1}
      empty={
        <EmptyState
          title={t('product.activity.empty.title')}
          description={t('product.activity.empty.body')}
        />
      }
    >
      {(data) => {
        const shown = data.items.filter((a) => !type || a.kind === type);
        return (
          <div className="flex flex-col gap-3">
            {shown.length === 0 ? (
              <EmptyState
                title={t('product.activity.empty.filteredTitle')}
                description={t('product.activity.empty.filteredBody')}
              />
            ) : (
              <ol
                aria-label={t('product.activity.feed')}
                className="flex flex-col divide-y rounded-lg border"
              >
                {shown.map((a) => {
                  const Icon = ICONS[a.kind];
                  const target = targetOf(a);
                  return (
                    <li
                      key={a.id}
                      className="flex items-start gap-3 p-3 text-sm"
                      data-testid="activity-item"
                    >
                      <Icon
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-medium wrap-break-word">{redact(a.title)}</span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <Badge variant="outline">{t(`product.activity.types.${a.kind}`)}</Badge>
                          <span>{name(a.actorId)}</span>
                          <TimeText value={a.at} />
                        </span>
                      </div>
                      <Link
                        to={target.to}
                        className="shrink-0 text-xs underline underline-offset-4"
                        aria-label={t(`product.activity.open.${target.kind}`, {
                          title: redact(a.title),
                        })}
                      >
                        {t(`product.activity.view.${target.kind}`)}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
            <nav
              aria-label={t('product.activity.pagination')}
              className="flex items-center justify-between gap-2"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={cursors.length === 1}
                onClick={() => setCursors(cursors.slice(0, -1))}
              >
                {t('product.activity.newer')}
              </Button>
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {t('product.activity.page', { page: formatNumber(locale, cursors.length) })}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={data.next_cursor === null}
                onClick={() => data.next_cursor && setCursors([...cursors, data.next_cursor])}
              >
                {t('product.activity.older')}
              </Button>
            </nav>
          </div>
        );
      }}
    </QueryBoundary>
  );
}
