import { formatDate, useTranslation } from "@kaiwen-technologies/i18n";
import {
  Badge,
  Button,
  FilterBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SearchInput,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  EmptyState,
  toast,
} from "@kaiwen-technologies/ui";
import { PencilIcon, PlusIcon } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { useLocale } from "../../../state/appearance";
import { buildPath } from "../../routes";
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from "../../shell";
import {
  mergeRows,
  type PrincipalsAnswer,
  type WorkspaceRow,
  type WorkspacesAnswer,
} from "./rows";
import { isSimulatedId, useSimWorkspaces } from "./sim";
import { WorkspaceDialog } from "./WorkspaceDialog";

type Scope = "all" | "active" | "others" | "simulated";
const SCOPES: readonly Scope[] = ["all", "active", "others", "simulated"];

export function WorkspaceList() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { workspaceId, setWorkspaceId } = useDemo();
  const sim = useSimWorkspaces();
  const workspaces = useProtoQuery<WorkspacesAnswer>({
    operationId: "list_workspaces",
  });
  const principals = useProtoQuery<PrincipalsAnswer>({
    operationId: "proto.list_principals",
  });
  const [search, setSearch] = React.useState("");
  const [scope, setScope] = React.useState<Scope>("all");
  const [dlg, setDlg] = React.useState<{
    mode: "create" | "edit";
    row?: WorkspaceRow;
    open: boolean;
  }>({ mode: "create", open: false });

  const rows = React.useMemo(
    () => mergeRows(workspaces.data?.items ?? [], sim),
    [workspaces.data, sim],
  );
  const scopeItems = SCOPES.map((s) => ({
    value: s,
    label: t(`product.workspaces.scope.${s}`),
  }));
  const q = search.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (q === "" ||
        `${r.name} ${r.id} ${r.description}`.toLowerCase().includes(q)) &&
      (scope === "all" ||
        (scope === "active" && r.id === workspaceId) ||
        (scope === "others" && r.id !== workspaceId) ||
        (scope === "simulated" && r.simulated)),
  );
  const activeFilters = (q === "" ? 0 : 1) + (scope === "all" ? 0 : 1);
  const creator = (id: string | null) =>
    id === null
      ? t("product.workspaces.simulatedCreator")
      : (principals.data?.items.find((p) => p.id === id)?.name ?? id);

  function activate(row: WorkspaceRow) {
    setWorkspaceId(row.id);
    toast.add({
      title: t("product.workspaces.toast.activated", { name: row.name }),
      description: t("product.workspaces.toast.activatedBody"),
    });
  }

  return (
    <div className="flex flex-col" data-screen="workspaces">
      <PageHeader
        screen="workspaces"
        actions={
          <Button onClick={() => setDlg({ mode: "create", open: true })}>
            <PlusIcon aria-hidden="true" />
            {t("product.workspaces.new")}
          </Button>
        }
      />
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          {t("product.workspaces.simulatedNote")}
        </p>
        <QueryBoundary query={workspaces} isEmpty={() => false}>
          {() => (
            <>
              <FilterBar
                label={t("product.workspaces.filters.label")}
                activeCount={activeFilters}
                resetLabel={t("product.workspaces.filters.reset")}
                onReset={() => {
                  setSearch("");
                  setScope("all");
                }}
                activeSummary={t("product.workspaces.filters.summary", {
                  count: visible.length,
                })}
              >
                <SearchInput
                  className="w-full sm:w-64"
                  label={t("product.workspaces.filters.search")}
                  clearLabel={t("product.workspaces.filters.clear")}
                  placeholder={t(
                    "product.workspaces.filters.searchPlaceholder",
                  )}
                  value={search}
                  onValueChange={setSearch}
                />
                <Select
                  items={scopeItems}
                  value={scope}
                  onValueChange={(v) => {
                    if (SCOPES.includes(v as Scope)) setScope(v as Scope);
                  }}
                >
                  <SelectTrigger
                    aria-label={t("product.workspaces.filters.scope")}
                    size="sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {scopeItems.map((i) => (
                      <SelectItem key={i.value} value={i.value}>
                        {i.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterBar>
              {visible.length === 0 ? (
                <EmptyState
                  title={t("product.workspaces.noMatchTitle")}
                  description={t("product.workspaces.noMatchBody")}
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableCaption className="sr-only">
                      {t("product.workspaces.caption")}
                    </TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">
                          {t("product.workspaces.col.name")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.workspaces.col.id")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.workspaces.col.created")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.workspaces.col.createdBy")}
                        </TableHead>
                        <TableHead scope="col">
                          {t("product.workspaces.col.actions")}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                className="font-medium underline-offset-4 hover:underline"
                                to={buildPath("/app/workspaces/:workspaceId", {
                                  workspaceId: r.id,
                                })}
                              >
                                {r.name}
                              </Link>
                              {r.id === workspaceId ? (
                                <Badge>{t("product.workspaces.active")}</Badge>
                              ) : null}
                              {r.simulated ? (
                                <Badge variant="outline">
                                  {t("product.workspaces.simulatedBadge")}
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {r.id}
                          </TableCell>
                          <TableCell>
                            {formatDate(locale, r.createdAt, {
                              dateStyle: "medium",
                              timeZone: "UTC",
                            })}
                          </TableCell>
                          <TableCell>{creator(r.createdBy)}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={
                                  r.id === workspaceId || isSimulatedId(r.id)
                                }
                                onClick={() => activate(r)}
                              >
                                {t("product.workspaces.select", {
                                  name: r.name,
                                })}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setDlg({ mode: "edit", row: r, open: true })
                                }
                              >
                                <PencilIcon aria-hidden="true" />
                                {t("product.workspaces.edit", { name: r.name })}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </QueryBoundary>
      </div>
      <WorkspaceDialog
        mode={dlg.mode}
        open={dlg.open}
        onOpenChange={(o) => setDlg((d) => ({ ...d, open: o }))}
        {...(dlg.row
          ? {
              initial: { name: dlg.row.name, description: dlg.row.description },
            }
          : {})}
        otherNames={rows.filter((r) => r.id !== dlg.row?.id).map((r) => r.name)}
        onSubmit={(v) => {
          if (dlg.mode === "edit" && dlg.row) {
            sim.edit(dlg.row.id, v);
            toast.add({
              title: t("product.workspaces.toast.edited", { name: v.name }),
              description: t("product.workspaces.toast.simulated"),
            });
          } else {
            sim.create(v);
            toast.add({
              title: t("product.workspaces.toast.created", { name: v.name }),
              description: t("product.workspaces.toast.simulated"),
            });
          }
        }}
      />
    </div>
  );
}
