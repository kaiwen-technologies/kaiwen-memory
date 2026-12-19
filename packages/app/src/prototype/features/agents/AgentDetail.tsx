import {
  formatDateTime,
  formatRelativeTime,
  useTranslation,
} from "@kaiwen-technologies/i18n";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
  EmptyState,
  Label,
  StatusIndicator,
  Switch,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
  useHighlightedCode,
} from "@kaiwen-technologies/ui";
import {
  ArrowLeftIcon,
  CheckIcon,
  MinusIcon,
  TerminalIcon,
} from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { useLocale } from "../../../state/appearance";
import { DEMO_NOW, type ProtoAgent } from "../../data";
import { buildPath } from "../../routes";
import {
  PageHeader,
  QueryBoundary,
  asApiError,
  useDemo,
  useIdempotencyKey,
  useProtoMutation,
  useProtoQuery,
} from "../../shell";
import { lastSeen } from "./AgentList";
import {
  CLIENT_ID,
  connectionSteps,
  type ActivityAnswer,
  type AgentsAnswer,
  type SessionsAnswer,
  type WorkspacesAnswer,
} from "./shared";

function Allowed({ allowed }: { allowed: boolean }) {
  const { t } = useTranslation();
  const Icon = allowed ? CheckIcon : MinusIcon;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon aria-hidden="true" className="size-3.5" />
      {allowed ? t("product.agents.allowed") : t("product.agents.notAllowed")}
    </span>
  );
}

function Guidance({ agent }: { agent: ProtoAgent }) {
  const { t } = useTranslation();
  const client = CLIENT_ID[agent.id];
  const code = client ? connectionSteps(client) : "";
  const lines = useHighlightedCode(code, "bash");
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.agents.guidance.title")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.agents.guidance.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Alert>
          <AlertTitle>
            {t("product.agents.guidance.instructionsOnly")}
          </AlertTitle>
          <AlertDescription>
            {t("product.agents.guidance.instructionsOnlyBody")}
          </AlertDescription>
        </Alert>
        {client ? (
          <>
            <ol className="list-decimal space-y-1 ps-5 text-sm">
              <li>{t("product.agents.guidance.step1")}</li>
              <li>{t("product.agents.guidance.step2")}</li>
              <li>{t("product.agents.guidance.step3")}</li>
              <li>{t("product.agents.guidance.step4")}</li>
            </ol>
            <CodeBlock>
              <CodeBlockHeader>
                <CodeBlockTitle>
                  <TerminalIcon aria-hidden="true" />
                  {t("product.agents.guidance.codeTitle")}
                </CodeBlockTitle>
                <CodeBlockActions>
                  <CodeBlockCopyButton
                    value={code}
                    label={t("product.agents.guidance.copy")}
                    copiedLabel={t("product.agents.guidance.copied")}
                  />
                </CodeBlockActions>
              </CodeBlockHeader>
              <CodeBlockContent>
                {lines.map((line, i) => (
                  <CodeBlockLine key={i}>{line}</CodeBlockLine>
                ))}
              </CodeBlockContent>
            </CodeBlock>
            <p className="text-sm text-muted-foreground">
              {t("product.agents.guidance.placeholder")}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("product.agents.guidance.planned")}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-medium">
            {t("product.agents.guidance.eventsTitle")}
          </h3>
          <ul
            className="flex flex-wrap gap-1.5"
            aria-label={t("product.agents.guidance.eventsTitle")}
          >
            {agent.documentedEvents.map((e) => (
              <li key={e}>
                <Badge variant="outline">{e}</Badge>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {t("product.agents.guidance.eventsNote")}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function ConnectCard({
  agent,
  refetch,
}: {
  agent: ProtoAgent;
  refetch: () => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const key = useIdempotencyKey();
  const planned = agent.integration === "planned";
  const mutation = useProtoMutation<ProtoAgent, boolean>({
    name: "set-agent-connected",
    invalidate: false,
    buildCall: (connected) => ({
      operationId: "proto.set_agent_connected",
      path: { agent_id: agent.id },
      body: { connected },
      idempotencyKey: key.current(),
    }),
    onSuccess: (data) => {
      key.renew();
      refetch();
      toast.add({
        title: data.connected
          ? t("product.agents.toast.connected", { name: data.name })
          : t("product.agents.toast.disconnected", { name: data.name }),
        description: t("product.agents.toast.simulated"),
      });
    },
  });
  const err = asApiError(mutation.error);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{agent.name}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.agents.status.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">
              {t("product.agents.col.integration")}
            </dt>
            <dd>
              <StatusIndicator
                status={planned ? "neutral" : "info"}
                label={t(
                  `product.shell.enums.integration.${agent.integration}`,
                )}
              />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("product.agents.col.verified")}
            </dt>
            <dd>{t("product.agents.notVerified")}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("product.agents.col.lastSeen")}
            </dt>
            <dd>
              {lastSeen(locale, agent.lastSeenAt, t("product.agents.never"))}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("product.agents.principal")}
            </dt>
            <dd>{agent.principalId ?? t("product.agents.noPrincipal")}</dd>
          </div>
        </dl>
        <div className="flex items-center gap-3">
          <Switch
            id={`connect-${agent.id}`}
            checked={planned ? false : agent.connected}
            disabled={planned || mutation.isPending}
            onCheckedChange={(v) => mutation.mutate(Boolean(v))}
          />
          <Label htmlFor={`connect-${agent.id}`}>
            {t("product.agents.connectSwitch")}
          </Label>
          <Badge variant="outline">{t("product.agents.simulatedBadge")}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {planned
            ? t("product.agents.connectPlanned")
            : t("product.agents.connectNote")}
        </p>
        {err ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("product.agents.toast.failed")}</AlertTitle>
            <AlertDescription>{err.code}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Permissions({ agent }: { agent: ProtoAgent }) {
  const { t } = useTranslation();
  const workspaces = useProtoQuery<WorkspacesAnswer>({
    operationId: "list_workspaces",
  });
  const name = (id: string) =>
    workspaces.data?.items.find((w) => w.id === id)?.name ?? id;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.agents.permissions.title")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.agents.permissions.description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {agent.grants.length === 0 ? (
          <EmptyState
            title={t("product.agents.permissions.noneTitle")}
            description={t("product.agents.permissions.noneBody")}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableCaption className="sr-only">
                {t("product.agents.permissions.caption")}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">
                    {t("product.agents.permissions.workspace")}
                  </TableHead>
                  <TableHead scope="col">
                    {t("product.agents.permissions.read")}
                  </TableHead>
                  <TableHead scope="col">
                    {t("product.agents.permissions.write")}
                  </TableHead>
                  <TableHead scope="col">
                    {t("product.agents.permissions.capture")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {agent.grants.map((g) => (
                  <TableRow key={g.workspaceId}>
                    <TableCell>
                      <Link
                        className="underline-offset-4 hover:underline"
                        to={buildPath("/app/workspaces/:workspaceId", {
                          workspaceId: g.workspaceId,
                        })}
                      >
                        {name(g.workspaceId)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Allowed allowed={g.read} />
                    </TableCell>
                    <TableCell>
                      <Allowed allowed={g.write} />
                    </TableCell>
                    <TableCell>
                      <Allowed allowed={g.capture} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Recent({ agent }: { agent: ProtoAgent }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { workspaceId } = useDemo();
  const sessions = useProtoQuery<SessionsAnswer>({
    operationId: "list_sessions",
    path: { workspace_id: workspaceId },
    query: { limit: 50 },
  });
  const activity = useProtoQuery<ActivityAnswer>({
    operationId: "proto.list_activity",
    path: { workspace_id: workspaceId },
    query: { limit: 50 },
  });
  const own = (principal: string) =>
    agent.principalId !== null && principal === agent.principalId;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("product.agents.recent.title")}</h2>
        </CardTitle>
        <CardDescription>
          {t("product.agents.recent.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby={`sessions-${agent.id}`}
          className="flex flex-col gap-2"
        >
          <h3 id={`sessions-${agent.id}`} className="text-sm font-medium">
            {t("product.agents.recent.sessions")}
          </h3>
          <QueryBoundary
            query={sessions}
            isEmpty={(d) =>
              d.items.filter((s) => own(s.principal_id)).length === 0
            }
            empty={
              <p className="text-sm text-muted-foreground">
                {t("product.agents.recent.noSessions")}
              </p>
            }
          >
            {(data) => (
              <ul className="flex flex-col gap-2 text-sm">
                {data.items
                  .filter((s) => own(s.principal_id))
                  .slice(0, 6)
                  .map((s) => (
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
                      <span className="text-muted-foreground">
                        {t(
                          `product.shell.enums.sessionState.${s.state === "active" ? "active" : "ended"}`,
                        )}
                        {" · "}
                        {formatRelativeTime(
                          locale,
                          s.last_activity_at,
                          DEMO_NOW,
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </QueryBoundary>
        </section>
        <section
          aria-labelledby={`activity-${agent.id}`}
          className="flex flex-col gap-2"
        >
          <h3 id={`activity-${agent.id}`} className="text-sm font-medium">
            {t("product.agents.recent.activity")}
          </h3>
          <QueryBoundary
            query={activity}
            isEmpty={(d) => d.items.filter((a) => own(a.actorId)).length === 0}
            empty={
              <p className="text-sm text-muted-foreground">
                {t("product.agents.recent.noActivity")}
              </p>
            }
          >
            {(data) => (
              <ul className="flex flex-col gap-2 text-sm">
                {data.items
                  .filter((a) => own(a.actorId))
                  .slice(0, 6)
                  .map((a) => (
                    <li key={a.id} className="flex flex-col">
                      <span>{a.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(locale, a.at, "UTC")}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </QueryBoundary>
        </section>
      </CardContent>
    </Card>
  );
}

export function AgentDetail({ agentId }: { agentId: string }) {
  const { t } = useTranslation();
  const agents = useProtoQuery<AgentsAnswer>({
    operationId: "proto.list_agents",
  });
  const agent = agents.data?.items.find((a) => a.id === agentId);
  return (
    <div className="flex flex-col" data-screen="agents">
      <PageHeader
        screen="agents"
        actions={
          <Link
            className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
            to="/app/agents"
          >
            <ArrowLeftIcon aria-hidden="true" className="size-4" />
            {t("product.agents.backToList")}
          </Link>
        }
      />
      <QueryBoundary
        query={agents}
        isEmpty={(d) => !d.items.some((a) => a.id === agentId)}
        empty={
          <EmptyState
            title={t("product.shell.states.notFoundTitle")}
            description={t("product.shell.states.notFoundBody")}
          />
        }
      >
        {(data) => {
          const a = data.items.find((x) => x.id === agentId);
          if (!a) return null;
          return (
            <div className="flex flex-col gap-4">
              <ConnectCard agent={a} refetch={() => void agents.refetch()} />
              <Permissions agent={a} />
              <Recent agent={a} />
              <Guidance agent={a} />
            </div>
          );
        }}
      </QueryBoundary>
    </div>
  );
}
