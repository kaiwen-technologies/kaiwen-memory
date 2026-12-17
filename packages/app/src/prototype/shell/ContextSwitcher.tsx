import { useTranslation } from '@kaiwen-technologies/i18n';
import type { Project, Workspace } from '@kaiwen-technologies/api-client';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { useDemo } from './DemoContext';
import { useProtoQuery } from './hooks';

const ALL = '__all__';

/** Workspace selector and project context. Switching workspace discards the previous workspace's cached data. */
export function ContextSwitcher() {
  const { t } = useTranslation();
  const { workspaceId, setWorkspaceId, projectId, setProjectId } = useDemo();
  const workspaces = useProtoQuery<{ items: Workspace[] }>({ operationId: 'list_workspaces' });
  const projects = useProtoQuery<{ items: Project[] }>({
    operationId: 'list_projects',
    path: { workspace_id: workspaceId },
  });
  const wsItems = React.useMemo(
    () => (workspaces.data?.items ?? []).map((w) => ({ value: w.id, label: w.name })),
    [workspaces.data],
  );
  // a scenario may hide the selected workspace: fall back to the first visible one
  const first = wsItems[0]?.value;
  const known = wsItems.some((w) => w.value === workspaceId);
  React.useEffect(() => {
    if (first && !known) setWorkspaceId(first);
  }, [first, known, setWorkspaceId]);
  const projectItems = React.useMemo(
    () => [
      { value: ALL, label: t('product.shell.context.allProjects') },
      ...(projects.data?.items ?? []).map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects.data, t],
  );
  const projectValue =
    projectId && projectItems.some((p) => p.value === projectId) ? projectId : ALL;
  return (
    <div
      role="group"
      aria-label={t('product.shell.context.label')}
      className="flex flex-wrap items-center gap-2"
    >
      <Select
        items={wsItems}
        value={known ? workspaceId : (first ?? null)}
        onValueChange={(v) => {
          if (typeof v === 'string') setWorkspaceId(v);
        }}
        disabled={wsItems.length === 0}
      >
        <SelectTrigger aria-label={t('product.shell.context.workspace')} size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {wsItems.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        items={projectItems}
        value={projectValue}
        onValueChange={(v) => setProjectId(v === ALL || typeof v !== 'string' ? null : v)}
        disabled={projects.isPending || projects.isError}
      >
        <SelectTrigger aria-label={t('product.shell.context.project')} size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {projectItems.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
