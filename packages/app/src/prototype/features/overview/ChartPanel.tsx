import { useTranslation } from "@kaiwen-technologies/i18n";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToggleGroup,
  ToggleGroupItem,
} from "@kaiwen-technologies/ui";
import * as React from "react";
import type { ChartDatum } from "./BarChartView";

// Recharts is only fetched when a chart is actually shown (never for the table view).
const BarChartView = React.lazy(() => import("./BarChartView"));

export interface ChartPanelProps {
  id: string;
  title: string;
  description: string;
  seriesLabel: string;
  categoryLabel: string;
  data: ChartDatum[];
  formatValue: (n: number) => string;
  vertical?: boolean;
}

/**
 * A chart with its title, description and a table alternative of the very same data (toggle). The chart is a
 * keyboard-focusable group with a visible focus ring; the table is the textual alternative.
 */
export function ChartPanel({
  id,
  title,
  description,
  seriesLabel,
  categoryLabel,
  data,
  formatValue,
  vertical,
}: ChartPanelProps) {
  const { t } = useTranslation();
  const [view, setView] = React.useState<"chart" | "table">("chart");
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id={titleId}>{title}</h2>
        </CardTitle>
        <CardDescription id={descId}>{description}</CardDescription>
        <CardAction>
          <ToggleGroup
            variant="outline"
            size="sm"
            aria-label={t("product.overview.chart.view")}
            value={[view]}
            onValueChange={(v) => {
              const next = v[0];
              if (next === "chart" || next === "table") setView(next);
            }}
          >
            <ToggleGroupItem value="chart">
              {t("product.overview.chart.asChart")}
            </ToggleGroupItem>
            <ToggleGroupItem value="table">
              {t("product.overview.chart.asTable")}
            </ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        {view === "chart" ? (
          <React.Suspense
            fallback={
              <LoadingState
                label={t("product.overview.chart.loading")}
                rows={2}
              />
            }
          >
            <BarChartView
              data={data}
              seriesLabel={seriesLabel}
              labelledBy={titleId}
              describedBy={descId}
              {...(vertical ? { vertical } : {})}
            />
          </React.Suspense>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableCaption className="sr-only">{title}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{categoryLabel}</TableHead>
                  <TableHead scope="col" className="text-end">
                    {seriesLabel}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((d) => (
                  <TableRow key={d.key}>
                    <TableCell>{d.label}</TableCell>
                    <TableCell className="text-end">
                      {formatValue(d.value)}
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
