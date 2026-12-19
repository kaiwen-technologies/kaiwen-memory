import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@kaiwen-technologies/ui";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  XAxis,
  YAxis,
} from "recharts";

export interface ChartDatum {
  key: string;
  label: string;
  value: number;
}

export interface BarChartViewProps {
  data: ChartDatum[];
  /** Name of the one series (tooltip and accessible name of the bars). */
  seriesLabel: string;
  /** Horizontal bars with the category on the left (long labels). */
  vertical?: boolean;
  labelledBy: string;
  describedBy: string;
}

/**
 * One series of counts. It is told apart by text, not by colour: every bar has its category on an axis and its value
 * printed next to it, and the same numbers are offered as a table next to this chart. The bars use `--primary`
 * (a high-contrast token in both themes). Loaded lazily: Recharts is only fetched when a chart is shown.
 */
export default function BarChartView({
  data,
  seriesLabel,
  vertical = false,
  labelledBy,
  describedBy,
}: BarChartViewProps) {
  const config = {
    value: { label: seriesLabel, color: "var(--primary)" },
  } satisfies ChartConfig;
  return (
    <ChartContainer
      config={config}
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      // the official chart hides the outline of its surface: show the focus ring on the container instead
      className="aspect-auto h-64 w-full rounded-lg has-focus-visible:ring-[3px] has-focus-visible:ring-ring"
    >
      <BarChart
        accessibilityLayer
        data={data}
        layout={vertical ? "vertical" : "horizontal"}
        margin={{ left: 4, right: 28, top: 20 }}
      >
        <CartesianGrid horizontal={!vertical} vertical={vertical} />
        {vertical ? (
          <>
            <YAxis
              dataKey="label"
              type="category"
              tickLine={false}
              axisLine={false}
              width={112}
              interval={0}
            />
            <XAxis type="number" hide />
          </>
        ) : (
          <>
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
            />
            <YAxis hide />
          </>
        )}
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent hideIndicator />}
        />
        <Bar
          dataKey="value"
          name={seriesLabel}
          fill="var(--color-value)"
          radius={4}
        >
          <LabelList
            dataKey="value"
            position={vertical ? "right" : "top"}
            className="fill-foreground"
            fontSize={12}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
