import type { Memory } from "@kaiwen-technologies/api-client";
import {
  formatDate,
  formatNumber,
  formatRelativeTime,
  tKey,
  useTranslation,
  type ParseKeys,
} from "@kaiwen-technologies/i18n";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  FilterBar,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@kaiwen-technologies/ui";
import { ArrowLeftIcon } from "lucide-react";
import * as React from "react";
import { Link, useSearchParams } from "react-router";
import { useLocale } from "../../../state/appearance";
import { DEMO_NOW } from "../../data";
import { buildPath } from "../../routes";
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from "../../shell";
import {
  PAGE_LIMIT,
  excerpt,
  isMasked,
  type AgentsAnswer,
  type MemoriesAnswer,
  type ProjectsAnswer,
  type SessionsAnswer,
} from "./shared";
import { Unsupported } from "./Unsupported";

const KINDS = [
  "decision",
  "preference",
  "observation",
  "proposal",
  "verified_result",
  "note",
  "reference",
] as const;
const STEP = 25;
const MAX = 200;

function MemoryTitle({ m }: { m: Memory }) {
  const { t } = useTranslation();
  if (isMasked(m))
    return (
      <span className="text-muted-foreground">
        {t("product.projects.redactedTitle")}
      </span>
    );
  return (
    <Link
      className="underline-offset-4 hover:underline"
      to={buildPath("/app/memories/:memoryId", { memoryId: m.id })}
    >
      {m.title}
    </Link>
  );
}

/** Decisions or preferences of the project: the nearest thing the model has to constraints and decisions. */
function RulesCard({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const decisions = useProtoQuery<MemoriesAnswer>({
    operationId: "list_memories",
    path: { workspace_id: workspaceId },
    query: {
      project_id: projectId,
      kind: "decision",
      status: "active",
      limit: 10,
    },
  });
  const preferences = useProtoQuery<MemoriesAnswer>({
    operationId: "list_memories",
    path: { workspace_id: workspaceId },
    query: {
      project_id: projectId,
      kind: "preference",
      status: "active",
      limit: 10,
    },
  });
  const sections = [
    { kind: "decision" as const, query: decisions },
    { kind: "preference" as const, query: preferences },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.projects.rules.title")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.projects.rules.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        {sections.map(({ kind, query }) => (
          <section
            key={kind}
            aria-labelledby={`rules-${kind}`}
            className="flex flex-col gap-2"
          >
            <h3 id={`rules-${kind}`} className="text-sm font-medium">
              {t(`product.projects.rules.${kind}`)}
            </h3>
            <QueryBoundary
              query={query}
              isEmpty={(d) => d.items.length === 0}
              empty={
                <p className="text-sm text-muted-foreground">
                  {t("product.projects.rules.none")}
                </p>
              }
            >
              {(data) => (
                <ul className="flex flex-col gap-3 text-sm">
                  {data.items.map((m) => (
                    <li key={m.id} className="flex flex-col gap-0.5">
                      <MemoryTitle m={m} />
                      {isMasked(m) ? null : (
                        <span className="text-muted-foreground">
                          {excerpt(m.content)}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {formatDate(locale, m.updated_at, {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </QueryBoundary>
          </section>
        ))}
        <p className="text-xs text-muted-foreground lg:col-span-2">
          {t("product.projects.rules.note")}
        </p>
      </CardContent>
    </Card>
  );
}

function MemoriesCard({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [kind, setKind] = React.useState<string>("all");
  const [status, setStatus] = React.useState<string>("all");
  const [search, setSearch] = React.useState("");
  const [limit, setLimit] = React.useState(STEP);
  const deferred = React.useDeferredValue(search.trim());
  const memories = useProtoQuery<MemoriesAnswer>({
    operationId: "list_memories",
    path: { workspace_id: workspaceId },
    query: {
      project_id: projectId,
      limit,
      ...(kind === "all" ? {} : { kind }),
      ...(status === "all" ? {} : { status }),
      ...(deferred === "" ? {} : { q: deferred }),
    },
  });
  const kindItems = [
    { value: "all", label: t("product.projects.memories.allKinds") },
    ...KINDS.map((k) => ({
      value: k,
      label: t(`product.shell.enums.kind.${k}`),
    })),
  ];
  const statusItems = [
    { value: "all", label: t("product.projects.memories.allStatuses") },
    { value: "active", label: t("product.shell.enums.status.active") },
    { value: "archived", label: t("product.shell.enums.status.archived") },
  ];
  const active =
    (kind === "all" ? 0 : 1) +
    (status === "all" ? 0 : 1) +
    (search.trim() === "" ? 0 : 1);
  const select = (
    label: string,
    items: { value: string; label: string }[],
    value: string,
    set: (v: string) => void,
  ) => (
    <Select
      items={items}
      value={value}
      onValueChange={(v) => typeof v === "string" && (set(v), setLimit(STEP))}
    >
      <SelectTrigger aria-label={label} size="sm">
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
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.projects.memories.title")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.projects.memories.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <FilterBar
          label={t("product.projects.memories.filters")}
          activeCount={active}
          resetLabel={t("product.projects.filters.reset")}
          onReset={() => {
            setKind("all");
            setStatus("all");
            setSearch("");
            setLimit(STEP);
          }}
          activeSummary={t("product.projects.memories.summary", {
            count: memories.data?.items.length ?? 0,
          })}
        >
          <SearchInput
            className="w-full sm:w-64"
            label={t("product.projects.memories.search")}
            clearLabel={t("product.projects.filters.clear")}
            placeholder={t("product.projects.filters.searchPlaceholder")}
            value={search}
            onValueChange={(v) => {
              setSearch(v);
              setLimit(STEP);
            }}
          />
          {select(
            t("product.projects.memories.kind"),
            kindItems,
            kind,
            setKind,
          )}
          {select(
            t("product.projects.memories.status"),
            statusItems,
            status,
            setStatus,
          )}
        </FilterBar>
        <QueryBoundary
          query={memories}
          isEmpty={(d) => d.items.length === 0}
          empty={
            <EmptyState
              title={t("product.projects.memories.emptyTitle")}
              description={t("product.projects.memories.emptyBody")}
            />
          }
        >
          {(data) => (
            <>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableCaption className="sr-only">
                    {t("product.projects.memories.caption")}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">
                        {t("product.projects.memories.col.title")}
                      </TableHead>
                      <TableHead scope="col">
                        {t("product.projects.memories.kind")}
                      </TableHead>
                      <TableHead scope="col">
                        {t("product.projects.memories.status")}
                      </TableHead>
                      <TableHead scope="col">
                        {t("product.projects.memories.col.updated")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.items.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <MemoryTitle m={m} />
                        </TableCell>
                        <TableCell>
                          {tKey(
                            t,
                            `product.shell.enums.kind.${m.kind}` as ParseKeys,
                          )}
                        </TableCell>
                        <TableCell>
                          {tKey(
                            t,
                            `product.shell.enums.status.${m.status}` as ParseKeys,
                          )}
                        </TableCell>
                        <TableCell>
                          {formatRelativeTime(locale, m.updated_at, DEMO_NOW)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {data.next_cursor && limit < MAX ? (
                <div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLimit((l) => Math.min(l + STEP, MAX))}
                  >
                    {t("product.shell.common.loadMore")}
                  </Button>
                </div>
              ) : null}
              {data.next_cursor && limit >= MAX ? (
                <p className="text-sm text-muted-foreground">
                  {t("product.projects.memories.capped", { count: MAX })}
                </p>
              ) : null}
            </>
          )}
        </QueryBoundary>
      </CardContent>
    </Card>
  );
}

function Recent({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const recent = useProtoQuery<MemoriesAnswer>({
    operationId: "list_memories",
    path: { workspace_id: workspaceId },
    query: { project_id: projectId, limit: 5 },
  });
  const sessions = useProtoQuery<SessionsAnswer>({
    operationId: "list_sessions",
    path: { workspace_id: workspaceId },
    query: { limit: 50 },
  });
  const agents = useProtoQuery<AgentsAnswer>({
    operationId: "proto.list_agents",
  });
  const agentName = (principal: string) =>
    agents.data?.items.find((a) => a.principalId === principal)?.name ??
    principal;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.projects.activity.title")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.projects.activity.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="proj-changes" className="flex flex-col gap-2">
          <h3 id="proj-changes" className="text-sm font-medium">
            {t("product.projects.activity.changes")}
          </h3>
          <QueryBoundary
            query={recent}
            isEmpty={(d) => d.items.length === 0}
            empty={
              <p className="text-sm text-muted-foreground">
                {t("product.projects.activity.noChanges")}
              </p>
            }
          >
            {(data) => (
              <ul className="flex flex-col gap-2 text-sm">
                {data.items.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <MemoryTitle m={m} />
                    <span className="text-xs text-muted-foreground">
                      {formatRelativeTime(locale, m.updated_at, DEMO_NOW)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </QueryBoundary>
        </section>
        <section
          aria-labelledby="proj-sessions"
          className="flex flex-col gap-2"
        >
          <h3 id="proj-sessions" className="text-sm font-medium">
            {t("product.projects.activity.sessions")}
          </h3>
          <QueryBoundary
            query={sessions}
            isEmpty={(d) =>
              d.items.filter((s) => s.project_id === projectId).length === 0
            }
            empty={
              <p className="text-sm text-muted-foreground">
                {t("product.projects.activity.noSessions")}
              </p>
            }
          >
            {(data) => {
              const own = data.items.filter((s) => s.project_id === projectId);
              return (
                <ul className="flex flex-col gap-2 text-sm">
                  {own.slice(0, 6).map((s) => (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <Link
                        className="underline-offset-4 hover:underline"
                        to={buildPath("/app/sessions/:sessionId", {
                          sessionId: s.id,
                        })}
                      >
                        {s.id}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {agentName(s.principal_id)}
                        {" · "}
                        {t(
                          `product.shell.enums.sessionState.${s.state === "active" ? "active" : "ended"}`,
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              );
            }}
          </QueryBoundary>
        </section>
        <section
          aria-labelledby="proj-agents"
          className="flex flex-col gap-2 lg:col-span-2"
        >
          <h3 id="proj-agents" className="text-sm font-medium">
            {t("product.projects.activity.agents")}
          </h3>
          <QueryBoundary
            query={sessions}
            isEmpty={(d) =>
              d.items.filter((s) => s.project_id === projectId).length === 0
            }
            empty={
              <p className="text-sm text-muted-foreground">
                {t("product.projects.activity.noAgents")}
              </p>
            }
          >
            {(data) => {
              const principals = [
                ...new Set(
                  data.items
                    .filter((s) => s.project_id === projectId)
                    .map((s) => s.principal_id),
                ),
              ];
              return (
                <ul className="flex flex-wrap gap-2">
                  {principals.map((p) => {
                    const agent = agents.data?.items.find(
                      (a) => a.principalId === p,
                    );
                    return (
                      <li key={p}>
                        {agent ? (
                          <Link
                            className="underline-offset-4 hover:underline"
                            to={buildPath("/app/agents/:agentId", {
                              agentId: agent.id,
                            })}
                          >
                            {agent.name}
                          </Link>
                        ) : (
                          <Badge variant="outline">{agentName(p)}</Badge>
                        )}
                      </li>
                    );
                  })}
                </ul>
              );
            }}
          </QueryBoundary>
        </section>
      </CardContent>
    </Card>
  );
}

export function ProjectDetail({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const {
    workspaceId: activeId,
    projectId: activeProject,
    setProjectId,
  } = useDemo();
  const [params] = useSearchParams();
  const wsId = params.get("workspace") ?? activeId;
  const projects = useProtoQuery<ProjectsAnswer>({
    operationId: "list_projects",
    path: { workspace_id: wsId },
  });
  const project = projects.data?.items.find((p) => p.id === projectId);
  const memoriesHead = useProtoQuery<MemoriesAnswer>(
    {
      operationId: "list_memories",
      path: { workspace_id: wsId },
      query: { project_id: projectId, limit: PAGE_LIMIT },
    },
    { enabled: Boolean(project) },
  );
  return (
    <div className="flex flex-col" data-screen="projects">
      <PageHeader
        screen="projects"
        actions={
          <>
            <Link
              className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
              to="/app/projects"
            >
              <ArrowLeftIcon aria-hidden="true" className="size-4" />
              {t("product.projects.backToList")}
            </Link>
            {project ? (
              <Button
                variant="outline"
                disabled={wsId !== activeId || activeProject === project.id}
                onClick={() => {
                  setProjectId(project.id);
                  toast.add({
                    title: t("product.projects.toast.active", {
                      name: project.name,
                    }),
                  });
                }}
              >
                {t("product.projects.setActive", { name: project.name })}
              </Button>
            ) : null}
          </>
        }
      />
      <QueryBoundary
        query={projects}
        isEmpty={() => !project}
        empty={
          <EmptyState
            title={t("product.shell.states.notFoundTitle")}
            description={t("product.shell.states.notFoundBody")}
          />
        }
      >
        {() =>
          project ? (
            <div className="flex flex-col gap-4">
              <Unsupported />
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2>{project.name}</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.projects.col.workspace")}
                      </dt>
                      <dd>
                        <Link
                          className="underline-offset-4 hover:underline"
                          to={buildPath("/app/workspaces/:workspaceId", {
                            workspaceId: wsId,
                          })}
                        >
                          {wsId}
                        </Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.projects.detail.id")}
                      </dt>
                      <dd className="font-mono text-xs">{project.id}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.projects.col.created")}
                      </dt>
                      <dd>
                        {formatDate(locale, project.created_at, {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        })}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {t("product.projects.col.memories")}
                      </dt>
                      <dd>
                        {memoriesHead.data
                          ? memoriesHead.data.next_cursor
                            ? t("product.projects.detail.many", {
                                count: PAGE_LIMIT,
                              })
                            : formatNumber(
                                locale,
                                memoriesHead.data.items.length,
                              )
                          : t("product.projects.countUnknown")}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
              <RulesCard workspaceId={wsId} projectId={project.id} />
              <MemoriesCard workspaceId={wsId} projectId={project.id} />
              <Recent workspaceId={wsId} projectId={project.id} />
            </div>
          ) : null
        }
      </QueryBoundary>
    </div>
  );
}
