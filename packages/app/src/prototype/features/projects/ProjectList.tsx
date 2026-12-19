import {
  formatDate,
  formatNumber,
  useTranslation,
} from "@kaiwen-technologies/i18n";
import {
  Badge,
  Button,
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
import * as React from "react";
import { Link } from "react-router";
import { useLocale } from "../../../state/appearance";
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from "../../shell";
import {
  PAGE_LIMIT,
  projectLink,
  type MemoriesAnswer,
  type ProjectsAnswer,
  type WorkspacesAnswer,
} from "./shared";
import { Unsupported } from "./Unsupported";

export function ProjectList() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const {
    workspaceId: activeId,
    projectId: activeProject,
    setProjectId,
  } = useDemo();
  const workspaces = useProtoQuery<WorkspacesAnswer>({
    operationId: "list_workspaces",
  });
  const [picked, setPicked] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const items = (workspaces.data?.items ?? []).map((w) => ({
    value: w.id,
    label: w.name,
  }));
  // the filter follows the active workspace until the user picks another one; a hidden workspace falls back
  const wanted = picked ?? activeId;
  const wsId = items.some((i) => i.value === wanted)
    ? wanted
    : (items[0]?.value ?? wanted);
  const projects = useProtoQuery<ProjectsAnswer>(
    { operationId: "list_projects", path: { workspace_id: wsId } },
    { enabled: workspaces.isSuccess },
  );
  const memories = useProtoQuery<MemoriesAnswer>(
    {
      operationId: "list_memories",
      path: { workspace_id: wsId },
      query: { limit: PAGE_LIMIT },
    },
    { enabled: workspaces.isSuccess },
  );
  const q = search.trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const m of memories.data?.items ?? [])
    if (m.project_id)
      counts.set(m.project_id, (counts.get(m.project_id) ?? 0) + 1);
  const wsName = items.find((i) => i.value === wsId)?.label ?? wsId;

  return (
    <div className="flex flex-col" data-screen="projects">
      <PageHeader screen="projects" />
      <div className="flex flex-col gap-4">
        <Unsupported />
        <QueryBoundary query={workspaces} isEmpty={(d) => d.items.length === 0}>
          {() => (
            <FilterBar
              label={t("product.projects.filters.label")}
              activeCount={(q === "" ? 0 : 1) + (picked === null ? 0 : 1)}
              resetLabel={t("product.projects.filters.reset")}
              onReset={() => {
                setSearch("");
                setPicked(null);
              }}
              activeSummary={t("product.projects.filters.summary", {
                name: wsName,
              })}
            >
              <Select
                items={items}
                value={wsId}
                onValueChange={(v) => typeof v === "string" && setPicked(v)}
              >
                <SelectTrigger
                  aria-label={t("product.projects.filters.workspace")}
                  size="sm"
                >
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
              <SearchInput
                className="w-full sm:w-64"
                label={t("product.projects.filters.search")}
                clearLabel={t("product.projects.filters.clear")}
                placeholder={t("product.projects.filters.searchPlaceholder")}
                value={search}
                onValueChange={setSearch}
              />
            </FilterBar>
          )}
        </QueryBoundary>
        {workspaces.isSuccess ? (
          <QueryBoundary query={projects} isEmpty={(d) => d.items.length === 0}>
            {(data) => {
              const visible = data.items.filter(
                (p) =>
                  q === "" || `${p.name} ${p.id}`.toLowerCase().includes(q),
              );
              if (visible.length === 0)
                return (
                  <EmptyState
                    title={t("product.projects.noMatchTitle")}
                    description={t("product.projects.noMatchBody")}
                  />
                );
              return (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableCaption className="sr-only">
                      {t("product.projects.caption", { name: wsName })}
                    </TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">
                          {t("product.projects.col.name")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.projects.col.workspace")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.projects.col.memories")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.projects.col.created")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.projects.col.actions")}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                className="font-medium underline-offset-4 hover:underline"
                                to={projectLink(p.id, wsId)}
                              >
                                {p.name}
                              </Link>
                              {activeProject === p.id ? (
                                <Badge>
                                  {t("product.projects.activeProject")}
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>{wsName}</TableCell>
                          <TableCell>
                            {memories.isSuccess
                              ? formatNumber(locale, counts.get(p.id) ?? 0)
                              : t("product.projects.countUnknown")}
                          </TableCell>
                          <TableCell>
                            {formatDate(locale, p.created_at, {
                              dateStyle: "medium",
                              timeZone: "UTC",
                            })}
                          </TableCell>
                          <TableCell>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={
                                wsId !== activeId || activeProject === p.id
                              }
                              onClick={() => {
                                setProjectId(p.id);
                                toast.add({
                                  title: t("product.projects.toast.active", {
                                    name: p.name,
                                  }),
                                });
                              }}
                            >
                              {t("product.projects.setActive", {
                                name: p.name,
                              })}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              );
            }}
          </QueryBoundary>
        ) : null}
        {memories.data?.next_cursor ? (
          <p className="text-sm text-muted-foreground">
            {t("product.projects.partialCounts", { count: PAGE_LIMIT })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
