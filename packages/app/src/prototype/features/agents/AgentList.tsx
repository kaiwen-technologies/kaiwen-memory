import {
  formatRelativeTime,
  useTranslation,
  type Locale,
} from "@kaiwen-technologies/i18n";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  StatusIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@kaiwen-technologies/ui";
import { Link } from "react-router";
import { useLocale } from "../../../state/appearance";
import { DEMO_NOW } from "../../data";
import { buildPath } from "../../routes";
import { PageHeader, QueryBoundary, useProtoQuery } from "../../shell";
import type { AgentsAnswer } from "./shared";

export function lastSeen(
  locale: Locale,
  at: string | null,
  never: string,
): string {
  return at ? formatRelativeTime(locale, at, DEMO_NOW) : never;
}

export function AgentList() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const agents = useProtoQuery<AgentsAnswer>({
    operationId: "proto.list_agents",
  });
  return (
    <div className="flex flex-col" data-screen="agents">
      <PageHeader screen="agents" />
      <div className="flex flex-col gap-4">
        <Alert>
          <AlertTitle>{t("product.agents.notVerifiedTitle")}</AlertTitle>
          <AlertDescription>
            {t("product.agents.notVerifiedBody")}
          </AlertDescription>
        </Alert>
        <QueryBoundary query={agents} isEmpty={(d) => d.items.length === 0}>
          {(data) => (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableCaption className="sr-only">
                  {t("product.agents.listCaption")}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">
                      {t("product.agents.col.name")}
                    </TableHead>
                    <TableHead scope="col">
                      {t("product.agents.col.integration")}
                    </TableHead>
                    <TableHead scope="col">
                      {t("product.agents.col.verified")}
                    </TableHead>
                    <TableHead scope="col">
                      {t("product.agents.col.connection")}
                    </TableHead>
                    <TableHead scope="col">
                      {t("product.agents.col.workspaces")}
                    </TableHead>
                    <TableHead scope="col">
                      {t("product.agents.col.lastSeen")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <Link
                          className="font-medium underline-offset-4 hover:underline"
                          to={buildPath("/app/agents/:agentId", {
                            agentId: a.id,
                          })}
                        >
                          {a.name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <StatusIndicator
                          status={
                            a.integration === "supported" ? "info" : "neutral"
                          }
                          label={t(
                            `product.shell.enums.integration.${a.integration}`,
                          )}
                        />
                      </TableCell>
                      <TableCell>{t("product.agents.notVerified")}</TableCell>
                      <TableCell>
                        {a.integration === "planned"
                          ? t("product.agents.connection.unavailable")
                          : a.connected
                            ? t("product.agents.connection.connected")
                            : t("product.agents.connection.disconnected")}
                      </TableCell>
                      <TableCell>{a.grants.length}</TableCell>
                      <TableCell>
                        {lastSeen(
                          locale,
                          a.lastSeenAt,
                          t("product.agents.never"),
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </QueryBoundary>
        <p className="text-sm text-muted-foreground">
          {t("product.agents.simulatedNote")}
        </p>
      </div>
    </div>
  );
}
