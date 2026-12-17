import type {
  Consent,
  Principal,
  Workspace,
} from "@kaiwen-technologies/api-client";
import {
  formatDateTime,
  useTranslation,
  type Locale,
} from "@kaiwen-technologies/i18n";
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Alert,
  AlertDescription,
  AlertTitle,
  StatusIndicator,
} from "@kaiwen-technologies/ui";
import * as React from "react";
import type { ProtoAgent } from "../../data";
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from "../../shell";
import { Section } from "./parts";

const LABELS = ["local_only", "trusted_agents", "shareable"] as const;

function Term({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1 text-sm">
      <h3 className="font-medium">{title}</h3>
      <p className="text-muted-foreground">{children}</p>
    </div>
  );
}

function AccessTab() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4">
      <Section
        title={t("product.privacy.visibility.title")}
        description={t("product.privacy.visibility.description")}
      >
        <h3 className="text-sm font-medium">
          {t("product.privacy.visibility.labels")}
        </h3>
        <ul className="grid gap-3">
          {LABELS.map((id) => (
            <li key={id} className="grid gap-1 text-sm">
              <span className="font-medium">
                {t(`product.privacy.visibility.${id}`)}
              </span>
              <span className="text-muted-foreground">
                {t(`product.privacy.visibility.${id}_body`)}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          {t("product.privacy.visibility.who")}
        </p>
      </Section>
      <Section
        title={t("product.privacy.sharing.title")}
        description={t("product.privacy.sharing.description")}
      >
        <Term title={t("product.privacy.sharing.local")}>
          {t("product.privacy.sharing.localBody")}
        </Term>
        <Term title={t("product.privacy.sharing.providers")}>
          {t("product.privacy.sharing.providersBody")}
        </Term>
        <Term title={t("product.privacy.sharing.unknownTitle")}>
          {t("product.privacy.sharing.unknownBody")}
        </Term>
        <Term title={t("product.privacy.sharing.forbiddenTitle")}>
          {t("product.privacy.sharing.forbiddenBody")}
        </Term>
        <p className="text-sm text-muted-foreground">
          {t("product.privacy.sharing.ledger")}
        </p>
      </Section>
    </div>
  );
}

function rightsText(
  t: ReturnType<typeof useTranslation>["t"],
  g: { read: boolean; write: boolean; capture: boolean },
): string {
  const parts = [
    ...(g.read ? [t("product.privacy.permissions.read")] : []),
    ...(g.write ? [t("product.privacy.permissions.write")] : []),
    ...(g.capture ? [t("product.privacy.permissions.capture")] : []),
  ];
  return parts.length > 0
    ? parts.join(t("product.privacy.permissions.separator"))
    : t("product.privacy.permissions.noRights");
}

function PermissionsTab() {
  const { t } = useTranslation();
  const principals = useProtoQuery<{ items: Principal[] }>({
    operationId: "proto.list_principals",
  });
  const agents = useProtoQuery<{ items: ProtoAgent[] }>({
    operationId: "proto.list_agents",
  });
  const workspaces = useProtoQuery<{ items: Workspace[] }>({
    operationId: "list_workspaces",
  });
  const wsName = (id: string) =>
    workspaces.data?.items.find((w) => w.id === id)?.name ?? id;
  return (
    <Section
      title={t("product.privacy.permissions.title")}
      description={t("product.privacy.permissions.description")}
    >
      <QueryBoundary query={principals} isEmpty={(d) => d.items.length === 0}>
        {(p) => (
          <QueryBoundary query={agents}>
            {(a) => (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableCaption className="sr-only">
                    {t("product.privacy.permissions.table")}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">
                        {t("product.privacy.permissions.principal")}
                      </TableHead>
                      <TableHead scope="col">
                        {t("product.privacy.permissions.kind")}
                      </TableHead>
                      <TableHead scope="col">
                        {t("product.privacy.permissions.summary")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.items.map((pr) => {
                      const agent = a.items.find(
                        (x) => x.principalId === pr.id,
                      );
                      return (
                        <TableRow key={pr.id}>
                          <TableCell className="font-medium">
                            {pr.name}
                          </TableCell>
                          <TableCell>
                            {t(`product.shell.enums.authorKind.${pr.kind}`)}
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            {pr.kind === "agent" ? (
                              agent && agent.grants.length > 0 ? (
                                <ul className="grid gap-1">
                                  {agent.grants.map((g) => (
                                    <li key={g.workspaceId}>
                                      {t("product.privacy.permissions.grant", {
                                        workspace: wsName(g.workspaceId),
                                        rights: rightsText(t, g),
                                      })}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                t("product.privacy.permissions.noGrants")
                              )
                            ) : pr.is_admin ? (
                              t("product.privacy.permissions.admin")
                            ) : (
                              t("product.privacy.permissions.standard")
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </QueryBoundary>
        )}
      </QueryBoundary>
      <p className="text-sm text-muted-foreground">
        {t("product.privacy.permissions.notAgent")}
      </p>
    </Section>
  );
}

function ConsentsTab({ locale }: { locale: Locale }) {
  const { t } = useTranslation();
  const { workspaceId } = useDemo();
  const consents = useProtoQuery<{ items: Consent[] }>({
    operationId: "list_consents",
    path: { workspace_id: workspaceId },
  });
  const principals = useProtoQuery<{ items: Principal[] }>({
    operationId: "proto.list_principals",
  });
  const name = (id: string) =>
    principals.data?.items.find((p) => p.id === id)?.name ??
    (principals.isSuccess
      ? t("product.privacy.consents.unknownPrincipal")
      : id);
  const allow = (v: boolean) => (
    <StatusIndicator
      status={v ? "success" : "neutral"}
      label={
        v ? t("product.privacy.consents.yes") : t("product.privacy.consents.no")
      }
    />
  );
  return (
    <Section
      title={t("product.privacy.consents.title")}
      description={t("product.privacy.consents.description")}
    >
      <Alert>
        <AlertTitle>{t("product.privacy.consents.disabledTitle")}</AlertTitle>
        <AlertDescription>
          {t("product.privacy.consents.disabledBody")}
        </AlertDescription>
      </Alert>
      <QueryBoundary
        query={consents}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Alert>
            <AlertTitle>{t("product.privacy.consents.empty")}</AlertTitle>
            <AlertDescription>
              {t("product.privacy.consents.emptyBody")}
            </AlertDescription>
          </Alert>
        }
      >
        {(data) => (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableCaption className="sr-only">
                {t("product.privacy.consents.table")}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  {(
                    [
                      "principal",
                      "client",
                      "conversation",
                      "generation",
                      "read",
                      "capture",
                      "granted",
                      "grantedBy",
                      "action",
                    ] as const
                  ).map((c) => (
                    <TableHead key={c} scope="col">
                      {t(`product.privacy.consents.${c}`)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((c) => (
                  <TableRow key={`${c.principal_id}-${c.conversation}`}>
                    <TableCell className="font-medium">
                      {name(c.principal_id)}
                    </TableCell>
                    <TableCell>{c.client}</TableCell>
                    <TableCell>{c.conversation}</TableCell>
                    <TableCell>{c.generation}</TableCell>
                    <TableCell>{allow(c.read)}</TableCell>
                    <TableCell>{allow(c.capture)}</TableCell>
                    <TableCell>
                      {formatDateTime(locale, c.granted_at)}
                    </TableCell>
                    <TableCell>{name(c.granted_by)}</TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" disabled>
                        {t("product.privacy.consents.revoke")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryBoundary>
    </Section>
  );
}

function RedactionTab() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4">
      <Section
        title={t("product.privacy.redaction.title")}
        description={t("product.privacy.redaction.description")}
      >
        <Term title={t("product.privacy.redaction.does")}>
          {t("product.privacy.redaction.doesBody")}
        </Term>
        <Term title={t("product.privacy.redaction.doesNot")}>
          {t("product.privacy.redaction.doesNotBody")}
        </Term>
        <Term title={t("product.privacy.redaction.discard")}>
          {t("product.privacy.redaction.discardBody")}
        </Term>
        <p className="text-sm text-muted-foreground">
          {t("product.privacy.redaction.owner")}
        </p>
      </Section>
      <Section
        title={t("product.privacy.handling.title")}
        description={t("product.privacy.handling.description")}
      >
        <ul className="grid list-disc gap-2 ps-5 text-sm text-muted-foreground">
          {(
            [
              "local",
              "secrets",
              "untrusted",
              "capture",
              "backups",
              "os",
              "demo",
            ] as const
          ).map((k) => (
            <li key={k}>{t(`product.privacy.handling.${k}`)}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

export default function Page() {
  const { t, i18n } = useTranslation();
  const locale: Locale = i18n.language === "tr" ? "tr" : "en";
  return (
    <div className="flex flex-col gap-4" data-screen="privacy">
      <PageHeader screen="privacy" />
      <p className="max-w-prose text-sm text-muted-foreground">
        {t("product.privacy.ownerOnly")}
      </p>
      <Tabs defaultValue="access" className="gap-4">
        <TabsList
          aria-label={t("product.privacy.tabs.label")}
          className="h-auto flex-wrap"
        >
          {(["access", "permissions", "consents", "redaction"] as const).map(
            (id) => (
              <TabsTrigger key={id} value={id}>
                {t(`product.privacy.tabs.${id}`)}
              </TabsTrigger>
            ),
          )}
        </TabsList>
        <TabsContent value="access">
          <AccessTab />
        </TabsContent>
        <TabsContent value="permissions">
          <PermissionsTab />
        </TabsContent>
        <TabsContent value="consents">
          <ConsentsTab locale={locale} />
        </TabsContent>
        <TabsContent value="redaction">
          <RedactionTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
