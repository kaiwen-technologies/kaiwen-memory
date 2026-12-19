import type {
  Health,
  Memory,
  StorageStatus,
} from "@kaiwen-technologies/api-client";
import {
  formatDate,
  formatNumber,
  formatRelativeTime,
  tKey,
  useTranslation,
  type ParseKeys,
} from "@kaiwen-technologies/i18n";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@kaiwen-technologies/ui";
import * as React from "react";
import { Link } from "react-router";
import { useLocale } from "../../../state/appearance";
import {
  DEMO_NOW,
  type CheckStatus,
  type ProtoActivity,
  type ProtoAgent,
  type ProtoCheck,
  type ProtoIndexSpace,
} from "../../data";
import { buildPath } from "../../routes";
import { QueryBoundary, useDemo, useProtoQuery } from "../../shell";

type Items<T> = { items: T[] };
type OperationRow = {
  operation_id: string;
  state?: string | null;
  tool?: string | null;
  committed_at?: string | null;
};
type Indexing = {
  enabled: boolean;
  pending: number;
  failed: number;
  stored: number;
  model?: string | null;
};

export function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id={id}>{title}</h2>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent aria-labelledby={id} className="flex flex-col gap-3 text-sm">
        {children}
      </CardContent>
    </Card>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
    </div>
  );
}

/** The latest changes of the (filtered) memory list. A redacted record keeps its row but never its title. */
export function RecentChanges({ memories }: { memories: Memory[] }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  return (
    <ul className="flex flex-col gap-2">
      {memories.slice(0, 5).map((m) => (
        <li
          key={m.id}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          {m.title === "" && m.content === "" ? (
            <span className="text-muted-foreground">
              {t("product.overview.redactedTitle")}
            </span>
          ) : (
            <Link
              className="underline-offset-4 hover:underline"
              to={buildPath("/app/memories/:memoryId", { memoryId: m.id })}
            >
              {m.title}
            </Link>
          )}
          <span className="text-xs text-muted-foreground">
            {tKey(t, `product.shell.enums.kind.${m.kind}` as ParseKeys)}
            {" · "}
            {formatRelativeTime(locale, m.updated_at, DEMO_NOW)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AgentActivity({
  activity,
}: {
  activity: ProtoActivity[] | undefined;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const agents = useProtoQuery<Items<ProtoAgent>>({
    operationId: "proto.list_agents",
  });
  return (
    <Section
      id="ov-agents"
      title={t("product.overview.agents.title")}
      description={t("product.overview.agents.description")}
    >
      <QueryBoundary query={agents} isEmpty={(d) => d.items.length === 0}>
        {(data) => (
          <ul className="flex flex-col gap-2">
            {data.items.map((a) => {
              const events = (activity ?? []).filter(
                (e) => a.principalId !== null && e.actorId === a.principalId,
              ).length;
              return (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <Link
                    className="font-medium underline-offset-4 hover:underline"
                    to={buildPath("/app/agents/:agentId", { agentId: a.id })}
                  >
                    {a.name}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {t(`product.shell.enums.integration.${a.integration}`)}
                    {" · "}
                    {a.integration === "planned"
                      ? t("product.overview.agents.noActivity")
                      : t("product.overview.agents.events", { count: events })}
                    {a.lastSeenAt
                      ? ` · ${formatRelativeTime(locale, a.lastSeenAt, DEMO_NOW)}`
                      : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </QueryBoundary>
    </Section>
  );
}

export function StorageCard() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { scenario } = useDemo();
  const status = useProtoQuery<StorageStatus>({ operationId: "status" });
  const mb = (bytes: number) =>
    formatNumber(locale, bytes / 1_048_576, {
      style: "unit",
      unit: "megabyte",
      maximumFractionDigits: 2,
    });
  return (
    <Section
      id="ov-storage"
      title={t("product.overview.storage.title")}
      description={t("product.overview.storage.description")}
    >
      <QueryBoundary query={status}>
        {(s) => (
          <dl className="grid grid-cols-2 gap-3">
            <Stat
              label={t("product.overview.storage.database")}
              value={mb(s.database_bytes)}
            />
            <Stat
              label={t("product.overview.storage.wal")}
              value={mb(s.wal_bytes)}
            />
            <Stat
              label={t("product.overview.storage.integrity")}
              value={
                s.integrity === "ok"
                  ? t("product.overview.storage.integrityOk")
                  : s.integrity
              }
            />
            <Stat
              label={t("product.overview.storage.schema")}
              value={formatNumber(locale, s.schema_version)}
            />
            {scenario === "restricted" ? null : (
              <>
                <Stat
                  label={t("product.overview.storage.memories")}
                  value={formatNumber(locale, s.memories)}
                />
                <Stat
                  label={t("product.overview.storage.commits")}
                  value={formatNumber(locale, s.commits)}
                />
              </>
            )}
          </dl>
        )}
      </QueryBoundary>
      {scenario === "restricted" ? (
        <p className="text-xs text-muted-foreground">
          {t("product.overview.storage.restrictedNote")}
        </p>
      ) : null}
    </Section>
  );
}

export function IndexingCard() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const indexing = useProtoQuery<Indexing>({ operationId: "indexing_status" });
  const spaces = useProtoQuery<Items<ProtoIndexSpace>>({
    operationId: "proto.list_index_spaces",
  });
  return (
    <Section
      id="ov-indexing"
      title={t("product.overview.indexing.title")}
      description={t("product.overview.indexing.description")}
    >
      <QueryBoundary query={indexing}>
        {(i) => (
          <dl className="grid grid-cols-2 gap-3">
            <Stat
              label={t("product.overview.indexing.enabled")}
              value={
                i.enabled ? t("product.overview.yes") : t("product.overview.no")
              }
            />
            <Stat
              label={t("product.overview.indexing.pending")}
              value={formatNumber(locale, i.pending)}
            />
            <Stat
              label={t("product.overview.indexing.failed")}
              value={formatNumber(locale, i.failed)}
            />
            <Stat
              label={t("product.overview.indexing.stored")}
              value={formatNumber(locale, i.stored)}
            />
          </dl>
        )}
      </QueryBoundary>
      <QueryBoundary query={spaces} isEmpty={(d) => d.items.length === 0}>
        {(data) => (
          <ul className="flex flex-col gap-2">
            {data.items.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span>{s.model}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`product.overview.indexing.state.${s.state}`)}
                  {" · "}
                  {formatNumber(
                    locale,
                    s.expected === 0 ? 0 : s.indexed / s.expected,
                    {
                      style: "percent",
                    },
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryBoundary>
    </Section>
  );
}

export function OperationsCard() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { workspaceId } = useDemo();
  const ops = useProtoQuery<Items<OperationRow>>({
    operationId: "proto.list_operations",
    path: { workspace_id: workspaceId },
  });
  return (
    <Section
      id="ov-ops"
      title={t("product.overview.operations.title")}
      description={t("product.overview.operations.description")}
    >
      <QueryBoundary query={ops} isEmpty={(d) => d.items.length === 0}>
        {(data) => (
          <ul className="flex flex-col gap-2">
            {data.items.slice(0, 5).map((o) => (
              <li
                key={o.operation_id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-mono text-xs">{o.operation_id}</span>
                <span className="text-xs text-muted-foreground">
                  {o.state
                    ? tKey(
                        t,
                        `product.shell.enums.operationState.${o.state}` as ParseKeys,
                      )
                    : t("product.overview.operations.unrecorded")}
                  {o.committed_at
                    ? ` · ${formatDate(locale, o.committed_at, { dateStyle: "medium", timeZone: "UTC" })}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryBoundary>
      <Link
        className="text-sm underline underline-offset-4"
        to="/app/operations"
      >
        {t("product.overview.operations.open")}
      </Link>
    </Section>
  );
}

const CHECK_TONE = {
  ok: "success",
  warning: "warning",
  failed: "danger",
  unknown: "neutral",
} as const;

export function SystemCard() {
  const { t } = useTranslation();
  const health = useProtoQuery<Health>({ operationId: "health" });
  const checks = useProtoQuery<Items<ProtoCheck>>({
    operationId: "proto.list_checks",
  });
  return (
    <Section
      id="ov-system"
      title={t("product.overview.system.title")}
      description={t("product.overview.system.description")}
    >
      <QueryBoundary query={health}>
        {(h) => (
          <div className="flex flex-wrap items-center gap-2">
            <StatusIndicator
              status={h.status === "ok" ? "success" : "warning"}
              label={
                h.status === "ok"
                  ? t("product.overview.system.healthy")
                  : t("product.overview.system.degraded")
              }
            />
            <span className="text-xs text-muted-foreground">
              {t("product.overview.system.versions", {
                api: h.api_version,
                schema: h.schema_version,
              })}
            </span>
          </div>
        )}
      </QueryBoundary>
      <QueryBoundary query={checks} isEmpty={(d) => d.items.length === 0}>
        {(data) => {
          const order: CheckStatus[] = ["ok", "warning", "failed", "unknown"];
          return (
            <ul
              className="flex flex-wrap gap-2"
              aria-label={t("product.overview.system.checks")}
            >
              {order.map((s) => {
                const n = data.items.filter((c) => c.status === s).length;
                return n === 0 ? null : (
                  <li key={s}>
                    <StatusIndicator
                      status={CHECK_TONE[s]}
                      label={`${t(`product.shell.enums.check.${s}`)}: ${n}`}
                    />
                  </li>
                );
              })}
            </ul>
          );
        }}
      </QueryBoundary>
      <p className="text-xs text-muted-foreground">
        {t("product.overview.system.demoNote")}
      </p>
    </Section>
  );
}
