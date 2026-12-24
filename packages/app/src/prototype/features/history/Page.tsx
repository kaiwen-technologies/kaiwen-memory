import type { CommitPage } from '@kaiwen-technologies/api-client';
import { formatNumber, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Badge,
  Button,
  buttonVariants,
  EmptyState,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  useIsMobile,
} from '@kaiwen-technologies/ui';
import { GitCommitHorizontalIcon } from 'lucide-react';
import * as React from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useLocale } from '../../../state/appearance';
import {
  PageHeader,
  QueryBoundary,
  useDemo,
  useProtoQuery,
  useRedactionText,
  useReveal,
} from '../../shell';
import { TimeText, useEnumLabel } from '../memories/parts';
import { CommitDetail } from './Detail';
import { useActorName } from './actors';

const PAGE_SIZE = 12;

/** History: the bounded timeline of commits of the workspace; the change of one commit opens under it. */
export default function Page() {
  const { t } = useTranslation();
  const { commitId } = useParams();
  const [params] = useSearchParams();
  const memory = params.get('memory') ?? undefined;
  const demo = useDemo();
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const closeTo = { pathname: '/app/history', search: location.search };

  const detail =
    commitId && !isMobile ? (
      <section
        aria-labelledby="commit-detail-heading"
        className="min-w-0 bg-card p-4 text-card-foreground"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="commit-detail-heading" className="text-sm font-semibold">
            {t('product.history.detail.heading')}
          </h2>
          <Link to={closeTo} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            {t('product.history.detail.close')}
          </Link>
        </div>
        <CommitDetail key={commitId} commitId={commitId} />
      </section>
    ) : null;

  const list = (
    <Timeline
      key={`${demo.workspaceId}|${memory ?? ''}`}
      workspaceId={demo.workspaceId}
      memoryId={memory}
      selectedId={commitId}
      search={location.search}
      detail={detail}
    />
  );

  return (
    <div className="flex flex-col gap-4" data-screen="history">
      <PageHeader screen="history" />
      {memory ? (
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="history-filter">
          <span>{t('product.history.filteredBy', { memory })}</span>
          <Link to="/app/history" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            {t('product.history.clearFilter')}
          </Link>
        </p>
      ) : null}
      {list}
      {commitId && isMobile ? (
        <Sheet
          open
          onOpenChange={(open) => {
            if (!open) void navigate(closeTo);
          }}
        >
          <SheetContent
            className="data-[side=right]:w-[94%]"
            closeLabel={t('product.history.detail.close')}
          >
            <SheetHeader>
              <SheetTitle>{t('product.history.detail.heading')}</SheetTitle>
              <SheetDescription>{t('product.history.detail.sheetDescription')}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <CommitDetail key={commitId} commitId={commitId} />
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}

function Row({ open, children }: { open: boolean; children: React.ReactNode }) {
  const ref = useReveal<HTMLLIElement>(open);
  return (
    <li ref={ref} className="@container scroll-mt-20">
      {children}
    </li>
  );
}

function Timeline({
  workspaceId,
  memoryId,
  selectedId,
  search,
  detail,
}: {
  workspaceId: string;
  memoryId: string | undefined;
  selectedId: string | undefined;
  search: string;
  /** The open commit; shown under its row, or above the list when it is on another page of it. */
  detail: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const label = useEnumLabel();
  const actor = useActorName();
  const redact = useRedactionText();
  const [cursors, setCursors] = React.useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const query = useProtoQuery<CommitPage>({
    operationId: 'list_commits',
    path: { workspace_id: workspaceId },
    query: {
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
      ...(memoryId ? { memory_id: memoryId } : {}),
    },
  });
  const onPage = query.data?.items.some((c) => c.commit.commit_id === selectedId) ?? false;
  return (
    <div className="flex flex-col gap-4">
      {detail && !(query.isSuccess && onPage) ? (
        <div className="overflow-hidden rounded-lg border">{detail}</div>
      ) : null}
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={t('product.history.empty.title')}
            description={t('product.history.empty.body')}
          />
        }
      >
        {(data) => (
          <div className="flex flex-col gap-3">
            <ol
              aria-label={t('product.history.timeline.label')}
              className="flex flex-col divide-y overflow-hidden rounded-lg border"
            >
              {data.items.map((c) => {
                const selected = c.commit.commit_id === selectedId;
                return (
                  <Row key={c.commit.commit_id} open={selected}>
                    <Link
                      to={{ pathname: `/app/history/${c.commit.commit_id}`, search }}
                      aria-current={selected ? 'true' : undefined}
                      className="flex flex-col gap-1 p-3 text-sm outline-none @xl:flex-row @xl:items-center @xl:justify-between @xl:gap-4 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=true]:bg-muted"
                    >
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="flex items-start gap-2">
                          <GitCommitHorizontalIcon
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          />
                          <span className="min-w-0 font-medium wrap-break-word">
                            {redact(c.commit.message)}
                          </span>
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 ps-6 text-xs text-muted-foreground">
                          {c.commit.seq === null ? null : (
                            <span className="font-mono">#{formatNumber(locale, c.commit.seq)}</span>
                          )}
                          <span>{actor(c.commit.author)}</span>
                          <TimeText value={c.commit.created_at} />
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-1.5 ps-6 @xl:justify-end @xl:ps-0">
                        {c.changes.map((ch) => (
                          <Badge key={`${ch.memory_id}-${ch.after_revision}`} variant="outline">
                            {label('op', ch.op)}
                          </Badge>
                        ))}
                      </span>
                    </Link>
                    {selected && detail ? <div className="border-t">{detail}</div> : null}
                  </Row>
                );
              })}
            </ol>
            <nav
              aria-label={t('product.history.timeline.pagination')}
              className="flex items-center justify-between gap-2"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={cursors.length === 1}
                onClick={() => setCursors(cursors.slice(0, -1))}
              >
                {t('product.history.timeline.newer')}
              </Button>
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {t('product.history.timeline.page', { page: formatNumber(locale, cursors.length) })}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={data.next_cursor === null}
                onClick={() => data.next_cursor && setCursors([...cursors, data.next_cursor])}
              >
                {t('product.history.timeline.older')}
              </Button>
            </nav>
          </div>
        )}
      </QueryBoundary>
    </div>
  );
}
