import type { Memory } from "@kaiwen-technologies/api-client";
import {
  formatDate,
  formatNumber,
  tKey,
  useTranslation,
  type Locale,
  type ParseKeys,
} from "@kaiwen-technologies/i18n";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@kaiwen-technologies/ui";
import { ArrowLeftIcon, PencilIcon } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { useLocale } from "../../../state/appearance";
import type { ProtoAgent } from "../../data";
import { buildPath } from "../../routes";
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from "../../shell";
import {
  mergeRows,
  type PrincipalsAnswer,
  type ProjectsAnswer,
  type WorkspaceRow,
  type WorkspacesAnswer,
} from "./rows";
import { isSimulatedId, useSimWorkspaces } from "./sim";
import { WorkspaceDialog } from "./WorkspaceDialog";

const PAGE_LIMIT = 200;
type MemoriesAnswer = { items: Memory[]; next_cursor: string | null };
type AgentsAnswer = { items: ProtoAgent[] };

function count(
  items: readonly Memory[],
  pick: (m: Memory) => string,
): [string, number][] {
  const map = new Map<string, number>();
  for (const m of items) map.set(pick(m), (map.get(pick(m)) ?? 0) + 1);
  return [...map.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
}

function Counts({
  workspaceId,
  locale,
}: {
  workspaceId: string;
  locale: Locale;
}) {
  const { t } = useTranslation();
  const memories = useProtoQuery<MemoriesAnswer>({
    operationId: "list_memories",
    path: { workspace_id: workspaceId },
    query: { limit: PAGE_LIMIT },
  });
  const projects = useProtoQuery<ProjectsAnswer>({
    operationId: "list_projects",
    path: { workspace_id: workspaceId },
  });
  const n = (v: number) => formatNumber(locale, v);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.workspaces.detail.associations")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.workspaces.detail.associationsBody")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <QueryBoundary query={memories} isEmpty={(d) => d.items.length === 0}>
          {(data) => {
            const projectName = (id: string) =>
              projects.data?.items.find((p) => p.id === id)?.name ?? id;
            const byProject = count(data.items, (m) => m.project_id ?? "");
            return (
              <>
                {data.next_cursor ? (
                  <Alert>
                    <AlertDescription>
                      {t("product.workspaces.detail.truncated", {
                        count: PAGE_LIMIT,
                      })}
                    </AlertDescription>
                  </Alert>
                ) : null}
                <dl className="grid gap-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">
                      {t("product.workspaces.detail.total")}
                    </dt>
                    <dd className="text-lg font-semibold">
                      {n(data.items.length)}
                    </dd>
                  </div>
                  {(["active", "archived"] as const).map((s) => (
                    <div key={s}>
                      <dt className="text-muted-foreground">
                        {t(`product.shell.enums.status.${s}`)}
                      </dt>
                      <dd className="text-lg font-semibold">
                        {n(data.items.filter((m) => m.status === s).length)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="grid gap-4 md:grid-cols-2">
                  <section
                    aria-labelledby="ws-by-kind"
                    className="overflow-x-auto rounded-lg border"
                  >
                    <Table>
                      <TableCaption id="ws-by-kind" className="sr-only">
                        {t("product.workspaces.detail.byKind")}
                      </TableCaption>
                      <TableHeader>
                        <TableRow>
                          <TableHead scope="col">
                            {t("product.workspaces.detail.kind")}
                          </TableHead>
                          <TableHead scope="col">
                            {t("product.workspaces.detail.memories")}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {count(data.items, (m) => m.kind).map(([k, c]) => (
                          <TableRow key={k}>
                            <TableCell>
                              {tKey(
                                t,
                                `product.shell.enums.kind.${k}` as ParseKeys,
                              )}
                            </TableCell>
                            <TableCell>{n(c)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </section>
                  <section
                    aria-labelledby="ws-by-project"
                    className="overflow-x-auto rounded-lg border"
                  >
                    <Table>
                      <TableCaption id="ws-by-project" className="sr-only">
                        {t("product.workspaces.detail.byProject")}
                      </TableCaption>
                      <TableHeader>
                        <TableRow>
                          <TableHead scope="col">
                            {t("product.workspaces.detail.project")}
                          </TableHead>
                          <TableHead scope="col">
                            {t("product.workspaces.detail.memories")}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byProject.map(([p, c]) => (
                          <TableRow key={p}>
                            <TableCell>
                              {p === "" ? (
                                t("product.workspaces.detail.noProject")
                              ) : (
                                <Link
                                  className="underline-offset-4 hover:underline"
                                  to={`${buildPath("/app/projects/:projectId", { projectId: p })}?workspace=${encodeURIComponent(workspaceId)}`}
                                >
                                  {projectName(p)}
                                </Link>
                              )}
                            </TableCell>
                            <TableCell>{n(c)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </section>
                </div>
                <Link
                  className="text-sm underline underline-offset-4"
                  to="/app/memories"
                >
                  {t("product.workspaces.detail.openMemories")}
                </Link>
              </>
            );
          }}
        </QueryBoundary>
      </CardContent>
    </Card>
  );
}

function ProjectsCard({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const projects = useProtoQuery<ProjectsAnswer>({
    operationId: "list_projects",
    path: { workspace_id: workspaceId },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.workspaces.detail.projects")}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <QueryBoundary query={projects} isEmpty={(d) => d.items.length === 0}>
          {(data) => (
            <ul className="flex flex-col gap-1.5 text-sm">
              {data.items.map((p) => (
                <li key={p.id}>
                  <Link
                    className="underline-offset-4 hover:underline"
                    to={`${buildPath("/app/projects/:projectId", { projectId: p.id })}?workspace=${encodeURIComponent(workspaceId)}`}
                  >
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </QueryBoundary>
      </CardContent>
    </Card>
  );
}

function Principals({
  workspaceId,
  createdBy,
}: {
  workspaceId: string;
  createdBy: string | null;
}) {
  const { t } = useTranslation();
  const principals = useProtoQuery<PrincipalsAnswer>({
    operationId: "proto.list_principals",
  });
  const agents = useProtoQuery<AgentsAnswer>({
    operationId: "proto.list_agents",
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.workspaces.detail.members")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.workspaces.detail.membersBody")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <QueryBoundary query={principals} isEmpty={(d) => d.items.length === 0}>
          {(data) => {
            const granted = new Set(
              (agents.data?.items ?? [])
                .filter((a) =>
                  a.grants.some((g) => g.workspaceId === workspaceId),
                )
                .map((a) => a.principalId),
            );
            const shown = data.items.filter(
              (p) => p.id === createdBy || granted.has(p.id),
            );
            if (shown.length === 0)
              return (
                <p className="text-sm text-muted-foreground">
                  {t("product.workspaces.detail.noMembers")}
                </p>
              );
            return (
              <ul className="flex flex-col gap-1.5 text-sm">
                {shown.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{p.name}</span>
                    <Badge variant="outline">
                      {p.kind === "agent"
                        ? t("product.shell.enums.authorKind.agent")
                        : t("product.shell.enums.authorKind.user")}
                    </Badge>
                    {p.id === createdBy ? (
                      <Badge variant="secondary">
                        {t("product.workspaces.detail.owner")}
                      </Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            );
          }}
        </QueryBoundary>
      </CardContent>
    </Card>
  );
}

export function WorkspaceDetail({ workspaceId: id }: { workspaceId: string }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { workspaceId: activeId, setWorkspaceId } = useDemo();
  const sim = useSimWorkspaces();
  const workspaces = useProtoQuery<WorkspacesAnswer>({
    operationId: "list_workspaces",
  });
  const principals = useProtoQuery<PrincipalsAnswer>({
    operationId: "proto.list_principals",
  });
  const [editing, setEditing] = React.useState(false);
  const rows = React.useMemo(
    () => mergeRows(workspaces.data?.items ?? [], sim),
    [workspaces.data, sim],
  );
  const row: WorkspaceRow | undefined = rows.find((r) => r.id === id);
  const creator =
    row?.createdBy == null
      ? t("product.workspaces.simulatedCreator")
      : (principals.data?.items.find((p) => p.id === row.createdBy)?.name ??
        row.createdBy);

  return (
    <div className="flex flex-col" data-screen="workspaces">
      <PageHeader
        screen="workspaces"
        actions={
          <>
            <Link
              className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
              to="/app/workspaces"
            >
              <ArrowLeftIcon aria-hidden="true" className="size-4" />
              {t("product.workspaces.backToList")}
            </Link>
            {row ? (
              <>
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <PencilIcon aria-hidden="true" />
                  {t("product.workspaces.edit", { name: row.name })}
                </Button>
                <Button
                  disabled={row.id === activeId || isSimulatedId(row.id)}
                  onClick={() => {
                    setWorkspaceId(row.id);
                    toast.add({
                      title: t("product.workspaces.toast.activated", {
                        name: row.name,
                      }),
                      description: t("product.workspaces.toast.activatedBody"),
                    });
                  }}
                >
                  {row.id === activeId
                    ? t("product.workspaces.isActive")
                    : t("product.workspaces.select", { name: row.name })}
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <QueryBoundary
        query={workspaces}
        isEmpty={() => !row}
        empty={
          <EmptyState
            title={t("product.shell.states.notFoundTitle")}
            description={t("product.shell.states.notFoundBody")}
          />
        }
      >
        {() =>
          row ? (
            <div className="flex flex-col gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2>{row.name}</h2>
                  </CardTitle>
                  <CardDescription>
                    {row.simulated
                      ? t("product.workspaces.detail.simulatedBody")
                      : row.description}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.workspaces.col.id")}
                      </dt>
                      <dd className="font-mono text-xs">{row.id}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.workspaces.col.created")}
                      </dt>
                      <dd>
                        {formatDate(locale, row.createdAt, {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        })}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.workspaces.col.createdBy")}
                      </dt>
                      <dd>{creator}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.workspaces.detail.status")}
                      </dt>
                      <dd className="flex flex-wrap gap-1.5">
                        {row.id === activeId ? (
                          <Badge>{t("product.workspaces.active")}</Badge>
                        ) : null}
                        {row.simulated ? (
                          <Badge variant="outline">
                            {t("product.workspaces.simulatedBadge")}
                          </Badge>
                        ) : null}
                        {row.edited ? (
                          <Badge variant="outline">
                            {t("product.workspaces.editedBadge")}
                          </Badge>
                        ) : null}
                        {row.id !== activeId &&
                        !row.simulated &&
                        !row.edited ? (
                          <span>{t("product.workspaces.notActive")}</span>
                        ) : null}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
              {row.simulated ? null : (
                <>
                  <ProjectsCard workspaceId={row.id} />
                  <Counts workspaceId={row.id} locale={locale} />
                  <Principals workspaceId={row.id} createdBy={row.createdBy} />
                </>
              )}
            </div>
          ) : null
        }
      </QueryBoundary>
      <WorkspaceDialog
        mode="edit"
        open={editing}
        onOpenChange={setEditing}
        {...(row
          ? { initial: { name: row.name, description: row.description } }
          : {})}
        otherNames={rows.filter((r) => r.id !== id).map((r) => r.name)}
        onSubmit={(v) => {
          sim.edit(id, v);
          toast.add({
            title: t("product.workspaces.toast.edited", { name: v.name }),
            description: t("product.workspaces.toast.simulated"),
          });
        }}
      />
    </div>
  );
}
