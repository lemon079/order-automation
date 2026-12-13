"use client";

import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, Cell,
} from "recharts";
import { APP_TIME_ZONE, formatDate } from "@repo/shared";
import type { AnalyticsPayload } from "@/app/actions/analytics";

const shortDayFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: APP_TIME_ZONE,
});

function formatShortDay(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : shortDayFormatter.format(d);
}

/**
 * The only genuinely client-side pieces of the analytics page.
 *
 * Recharts measures the DOM, so these cannot render on the server. Everything
 * else — the tiles, the funnel bars, the stage timings, the product table — is
 * plain markup and now renders server-side.
 *
 * The split matters: these components receive their data as props from an
 * async *server* component. They do no fetching, hold no loading state, and
 * ship only the chart library to the browser rather than the whole page.
 */

const TOOLTIP_STYLE = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "0.5rem",
  fontSize: "0.8rem",
} as const;

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-[240px] flex items-center justify-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}

const ordinal = (n: number) =>
  n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;

/** How deep the offer cascade went before a driver accepted. */
export function CascadeDepthChart({
  data,
}: {
  data: AnalyticsPayload["dispatch"]["depth_histogram"];
}) {
  if (data.length === 0) {
    return <EmptyChart message="No offers accepted in this range yet." />;
  }

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
        <XAxis
          dataKey="rank"
          tickFormatter={ordinal}
          className="text-xs"
          tickLine={false}
          axisLine={false}
        />
        <YAxis allowDecimals={false} className="text-xs" tickLine={false} axisLine={false} width={28} />
        <RTooltip
          cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }}
          contentStyle={TOOLTIP_STYLE}
          formatter={(v: number) => [`${v} order${v === 1 ? "" : "s"}`, "Taken"]}
          labelFormatter={(l) =>
            l === 1 ? "Taken by the 1st driver asked" : `Taken by driver #${l} asked`
          }
        />
        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
          {data.map((d, i) => (
            <Cell key={i} className={d.rank === 1 ? "fill-green-500" : "fill-orange-400"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Orders received per day against orders that reached the customer. */
export function DailyOrdersChart({
  data,
}: {
  data: AnalyticsPayload["volume"]["daily"];
}) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
        <XAxis
          dataKey="date"
          className="text-xs"
          tickLine={false}
          axisLine={false}
          minTickGap={28}
          tickFormatter={formatShortDay}
        />
        <YAxis allowDecimals={false} className="text-xs" tickLine={false} axisLine={false} width={28} />
        <RTooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(d) => formatDate(d as string)} />
        <Line
          type="monotone"
          dataKey="orders"
          name="Received"
          strokeWidth={2}
          dot={false}
          className="stroke-primary"
          stroke="currentColor"
        />
        <Line type="monotone" dataKey="delivered" name="Delivered" strokeWidth={2} dot={false} stroke="#22c55e" />
      </LineChart>
    </ResponsiveContainer>
  );
}
