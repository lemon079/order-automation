"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, toast,
} from "@repo/ui";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { getOrdersForExport } from "@/app/actions/analytics";
import { toCsv, downloadCsv } from "@/lib/csv";
import { RANGES, type RangeKey, rangeToDates } from "./range";

/**
 * Range picker, refresh and export.
 *
 * This is a client component because it needs interactivity — but it depends on
 * NO fetched data, so it renders immediately beside the page title while the
 * analytics query is still in flight. That is the point of the split: the parts
 * of the page a user can already act on should not wait for the parts they
 * cannot.
 *
 * Changing the range pushes a new `?range=` and lets the server re-run the
 * query. `useTransition` keeps the current numbers on screen, dimmed, while the
 * new ones stream in, rather than blanking the page on every change.
 */
export default function AnalyticsToolbar({
  businessId,
  range,
}: {
  businessId: string;
  range: RangeKey;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [isNavigating, startNavigation] = useTransition();
  const [isExporting, startExport] = useTransition();

  function setRange(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("range", next);
    startNavigation(() => router.push(`${pathname}?${params}`, { scroll: false }));
  }

  /**
   * The export reads through a server action, so the service-role client and
   * the database URL stay on the server — the browser only ever receives rows
   * it is already authorised to see. The CSV itself is assembled here because
   * the alternative, a second route that exists only to set a
   * Content-Disposition header, is more surface for no gain.
   */
  function handleExport() {
    startExport(async () => {
      try {
        const { from, to } = rangeToDates(range);
        const rows = await getOrdersForExport(businessId, from, to);
        if (rows.length === 0) {
          toast.error("No orders in this range to export");
          return;
        }
        downloadCsv(
          toCsv(rows as unknown as Record<string, unknown>[]),
          `orders-${from.slice(0, 10)}-to-${to.slice(0, 10)}.csv`,
        );
        toast.success(`Exported ${rows.length} order${rows.length === 1 ? "" : "s"}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Export failed");
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <Select value={range} onValueChange={setRange} disabled={isNavigating}>
        <SelectTrigger className="w-[150px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RANGES.map((r) => (
            <SelectItem key={r.key} value={r.key}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* router.refresh() re-runs the server component and streams fresh data
          into the existing boundary — no client-side refetch plumbing. */}
      <Button
        variant="outline"
        size="icon"
        title="Refresh"
        disabled={isNavigating}
        onClick={() => startNavigation(() => router.refresh())}
      >
        <RefreshCw className={`h-4 w-4 ${isNavigating ? "animate-spin" : ""}`} />
      </Button>

      {/* The pending state lives on the button that triggered the work, so the
          rest of the page stays interactive while the export runs. */}
      <Button variant="outline" onClick={handleExport} disabled={isExporting}>
        {isExporting ? (
          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
        ) : (
          <Download className="h-4 w-4 mr-2" />
        )}
        {isExporting ? "Exporting…" : "Export CSV"}
      </Button>
    </div>
  );
}
