import type { Memory, Project, Workspace } from '@kaiwen-technologies/api-client';
import {
  formatDate,
  formatNumber,
  tKey,
  useTranslation,
  type ParseKeys,
} from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  buttonVariants,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
} from '@kaiwen-technologies/ui';
import { ChevronRightIcon, PlusIcon } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { useLocale } from '../../../state/appearance';
import type { ProtoActivity } from '../../data';
import { PageHeader, QueryBoundary, Stats, useDemo, useProtoQuery } from '../../shell';
import type { ChartDatum } from './BarChartView';
import {
  AgentActivity,
  IndexingCard,
  OperationsCard,
  RecentChanges,
  Section,
  StorageCard,
  SystemCard,
} from './Cards';
import { ChartPanel } from './ChartPanel';

const PAGE_LIMIT = 200;
const DAYS = 14;
type Memories = { items: Memory[]; next_cursor: string | null };
type Activity = { items: ProtoActivity[]; next_cursor: string | null };

const KIND_ORDER = [
  'decision',
  'preference',
  'observation',
  'proposal',
  'verified_result',
  'note',
  'reference',
];

/** `/app`: a synthetic summary of the active workspace. Every number comes from the demo handlers. */
export default function Page() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { workspaceId, projectId, scenario } = useDemo();
  const n = (v: number) => formatNumber(locale, v);
  const workspaces = useProtoQuery<{ items: Workspace[] }>({
    operationId: 'list_workspaces',
  });
  const projects = useProtoQuery<{ items: Project[] }>({
    operationId: 'list_projects',
    path: { workspace_id: workspaceId },
  });
  const memories = useProtoQuery<Memories>({
    operationId: 'list_memories',
    path: { workspace_id: workspaceId },
    query: {
      limit: PAGE_LIMIT,
      ...(projectId ? { project_id: projectId } : {}),
    },
  });
  const activity = useProtoQuery<Activity>({
    operationId: 'proto.list_activity',
    path: { workspace_id: workspaceId },
    query: { limit: 50 },
  });
  const wsName = workspaces.data?.items.find((w) => w.id === workspaceId)?.name ?? workspaceId;
  const projectName = projectId
    ? (projects.data?.items.find((p) => p.id === projectId)?.name ?? projectId)
    : t('product.shell.context.allProjects');

  return (
    <div className="flex flex-col gap-4" data-screen="overview">
      <PageHeader
        screen="overview"
        actions={
          <Link to="/app/memories/new" className={buttonVariants({ variant: 'default' })}>
            <PlusIcon aria-hidden="true" />
            {t('product.memories.new')}
          </Link>
        }
      />
      <div className="flex flex-col gap-4">
        <Alert>
          <AlertDescription>
            {t('product.overview.syntheticNote')}
            {scenario === 'restricted' ? ` ${t('product.overview.storage.restrictedNote')}` : null}
          </AlertDescription>
        </Alert>

        <Section plain id="ov-context" title={t('product.overview.context.title')}>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{t('product.shell.context.workspace')}</dt>
              <dd className="font-medium">
                <Link
                  className="underline-offset-4 hover:underline"
                  to={`/app/workspaces/${encodeURIComponent(workspaceId)}`}
                >
                  {wsName}
                </Link>
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{t('product.shell.context.project')}</dt>
              <dd className="font-medium">
                {projectId ? (
                  <Link
                    className="underline-offset-4 hover:underline"
                    to={`/app/projects/${encodeURIComponent(projectId)}?workspace=${encodeURIComponent(workspaceId)}`}
                  >
                    {projectName}
                  </Link>
                ) : (
                  projectName
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{t('product.overview.context.projects')}</dt>
              <dd className="font-medium">
                {projects.data ? n(projects.data.items.length) : t('product.overview.unknown')}
              </dd>
            </div>
          </dl>
        </Section>

        <QueryBoundary
          query={memories}
          isEmpty={(d) => d.items.length === 0}
          empty={
            <EmptyState
              title={t('product.overview.noMemoriesTitle')}
              description={t('product.overview.noMemoriesBody')}
            />
          }
        >
          {(data) => {
            const items = data.items;
            const partial = data.next_cursor !== null;
            const byKind = new Map<string, number>();
            for (const m of items) byKind.set(m.kind, (byKind.get(m.kind) ?? 0) + 1);
            const kindData: ChartDatum[] = [...byKind.entries()]
              .sort((a, b) => KIND_ORDER.indexOf(a[0]) - KIND_ORDER.indexOf(b[0]))
              .map(([k, v]) => ({
                key: k,
                label: tKey(t, `product.shell.enums.kind.${k}` as ParseKeys),
                value: v,
              }));
            const active = items.filter((m) => m.status === 'active').length;
            return (
              <>
                {partial ? (
                  <Alert>
                    <AlertDescription>
                      {t('product.overview.partial', { count: PAGE_LIMIT })}
                    </AlertDescription>
                  </Alert>
                ) : null}
                <Section
                  plain
                  id="ov-counts"
                  title={t('product.overview.counts.title')}
                  description={t('product.overview.counts.description')}
                >
                  <Stats
                    items={[
                      { label: t('product.overview.counts.total'), value: n(items.length) },
                      { label: t('product.shell.enums.status.active'), value: n(active) },
                      {
                        label: t('product.shell.enums.status.archived'),
                        value: n(items.length - active),
                      },
                      {
                        label: t('product.overview.counts.pinned'),
                        value: n(items.filter((m) => m.pinned).length),
                      },
                    ]}
                  />
                </Section>
                <div className="grid gap-4 lg:grid-cols-2">
                  <ChartPanel
                    id="ov-kind"
                    title={t('product.overview.kindChart.title')}
                    description={t('product.overview.kindChart.description', {
                      workspace: wsName,
                      project: projectName,
                    })}
                    seriesLabel={t('product.overview.kindChart.series')}
                    categoryLabel={t('product.overview.kindChart.category')}
                    data={kindData}
                    formatValue={n}
                    vertical
                  />
                  <Section
                    id="ov-recent"
                    title={t('product.overview.recent.title')}
                    description={t('product.overview.recent.description')}
                  >
                    <RecentChanges memories={items} />
                    <Link className="text-sm underline underline-offset-4" to="/app/memories">
                      {t('product.overview.recent.open')}
                    </Link>
                  </Section>
                </div>
              </>
            );
          }}
        </QueryBoundary>

        <QueryBoundary
          query={activity}
          isEmpty={(d) => d.items.length === 0}
          empty={
            <EmptyState
              title={t('product.overview.noActivityTitle')}
              description={t('product.overview.noActivityBody')}
            />
          }
        >
          {(data) => {
            const perDay = new Map<string, number>();
            for (const a of data.items) {
              const day = a.at.slice(0, 10);
              perDay.set(day, (perDay.get(day) ?? 0) + 1);
            }
            const days: ChartDatum[] = [...perDay.entries()]
              .sort((a, b) => a[0].localeCompare(b[0]))
              .slice(-DAYS)
              .map(([day, v]) => ({
                key: day,
                label: formatDate(locale, `${day}T00:00:00Z`, {
                  month: 'short',
                  day: 'numeric',
                  timeZone: 'UTC',
                }),
                value: v,
              }));
            return (
              <ChartPanel
                id="ov-activity"
                title={t('product.overview.activityChart.title')}
                description={t('product.overview.activityChart.description', {
                  count: data.items.length,
                })}
                seriesLabel={t('product.overview.activityChart.series')}
                categoryLabel={t('product.overview.activityChart.category')}
                data={days}
                formatValue={n}
              />
            );
          }}
        </QueryBoundary>

        <Collapsible className="flex flex-col gap-3">
          <CollapsibleTrigger className="group/details flex w-fit items-center gap-1 rounded-md text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRightIcon
              aria-hidden="true"
              className="size-4 transition-transform group-data-[panel-open]/details:rotate-90"
            />
            {t('product.overview.systemDetails')}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
              <AgentActivity activity={activity.data?.items} />
              <StorageCard />
              <IndexingCard />
              <OperationsCard />
              <SystemCard />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  );
}
