'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Card, CardHeader, CardTitle, CardContent, CardDescription,
    Badge, Button, Skeleton, toast,
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@repo/ui';
import {
    ResponsiveContainer, LineChart, Line, BarChart, Bar,
    XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, Cell,
} from 'recharts';
import {
    Download, TrendingUp, Zap, Timer, Route, RefreshCw, AlertTriangle,
} from 'lucide-react';
import { formatDuration, formatDate } from '@repo/shared';
import {
    getAnalytics, getOrdersForExport,
    type AnalyticsPayload, type StageStats,
} from '@/app/actions/analytics';

// ─── Range presets ───────────────────────────────────────────────────────────
// `to` is exclusive and set to tomorrow midnight, so orders placed today count.
const RANGES = [
    { key: '7', label: 'Last 7 days' },
    { key: '30', label: 'Last 30 days' },
    { key: '90', label: 'Last 90 days' },
] as const;
type RangeKey = (typeof RANGES)[number]['key'];

function rangeToDates(key: RangeKey) {
    const to = new Date();
    to.setHours(0, 0, 0, 0);
    to.setDate(to.getDate() + 1);
    const from = new Date(to);
    from.setDate(from.getDate() - Number(key));
    return { from: from.toISOString(), to: to.toISOString() };
}

const pct = (num: number, den: number) => (den === 0 ? 0 : Math.round((num / den) * 100));
const money = (n: number | null | undefined) =>
    n === null || n === undefined ? '—' : `Rs ${Number(n).toLocaleString('en-PK')}`;

// ─── Small presentational pieces ─────────────────────────────────────────────

function Metric({
    label, value, sub, icon: Icon, tone = 'default',
}: {
    label: string; value: string; sub?: string;
    icon?: React.ElementType; tone?: 'default' | 'good' | 'warn';
}) {
    const toneClass =
        tone === 'good' ? 'text-green-600'
            : tone === 'warn' ? 'text-orange-600'
                : '';
    return (
        <Card>
            <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{label}</p>
                        <p className={`text-2xl font-bold mt-1 ${toneClass}`}>{value}</p>
                        {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
                    </div>
                    {Icon && <Icon className={`h-5 w-5 shrink-0 ${toneClass || 'text-muted-foreground'}`} />}
                </div>
            </CardContent>
        </Card>
    );
}

/**
 * A stage row shows median AND p90 together on purpose. The median alone hides
 * the tail, and the tail is where a dispatch problem shows up first.
 */
function StageRow({ label, stats }: { label: string; stats: StageStats }) {
    // Below ~5 samples a percentile is noise, not a measurement. Say so rather
    // than printing a confident-looking number.
    const thin = stats.n > 0 && stats.n < 5;
    return (
        <div className="flex items-center justify-between gap-4 py-3 border-b last:border-0">
            <div className="min-w-0">
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">
                    {stats.n === 0 ? 'no data yet' : `${stats.n} order${stats.n === 1 ? '' : 's'}`}
                    {thin && ' · too few to be reliable'}
                </p>
            </div>
            <div className="flex items-center gap-6 shrink-0 text-right">
                <div>
                    <p className="text-xs text-muted-foreground">median</p>
                    <p className={`font-semibold tabular-nums ${thin ? 'text-muted-foreground' : ''}`}>
                        {formatDuration(stats.median)}
                    </p>
                </div>
                <div>
                    <p className="text-xs text-muted-foreground">p90</p>
                    <p className={`font-semibold tabular-nums ${thin ? 'text-muted-foreground' : ''}`}>
                        {formatDuration(stats.p90)}
                    </p>
                </div>
            </div>
        </div>
    );
}

function FunnelBar({ label, value, total, tone }: {
    label: string; value: number; total: number; tone: string;
}) {
    const width = total === 0 ? 0 : (value / total) * 100;
    return (
        <div>
            <div className="flex justify-between text-sm mb-1.5">
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground tabular-nums">
                    {value}
                    {total > 0 && <span className="ml-2 text-xs">{pct(value, total)}%</span>}
                </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${width}%` }} />
            </div>
        </div>
    );
}

function EmptyChart({ message }: { message: string }) {
    return (
        <div className="h-[240px] flex items-center justify-center text-sm text-muted-foreground">
            {message}
        </div>
    );
}

function LoadingGrid() {
    return (
        <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[110px] rounded-xl" />)}
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
                <Skeleton className="h-[320px] rounded-xl" />
                <Skeleton className="h-[320px] rounded-xl" />
            </div>
            <Skeleton className="h-[320px] rounded-xl" />
        </div>
    );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function AnalyticsClient({ businessId }: { businessId: string }) {
    const [range, setRange] = useState<RangeKey>('30');
    const [data, setData] = useState<AnalyticsPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    const dates = useMemo(() => rangeToDates(range), [range]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await getAnalytics(businessId, dates.from, dates.to));
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to load analytics');
        } finally {
            setLoading(false);
        }
    }, [businessId, dates.from, dates.to]);

    useEffect(() => { void load(); }, [load]);

    /**
     * Built in the browser rather than served from a route: the rows are already
     * authorised by the server action, and this avoids a second endpoint whose
     * only job is to set a Content-Disposition header.
     */
    const handleExport = async () => {
        setExporting(true);
        try {
            const rows = await getOrdersForExport(businessId, dates.from, dates.to);
            if (rows.length === 0) {
                toast.error('No orders in this range to export');
                return;
            }
            const headers = Object.keys(rows[0]);
            // Quote every field and double embedded quotes — addresses contain
            // commas, and a raw join would silently shift every later column.
            const esc = (v: unknown) =>
                v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`;
            const csv = [
                headers.join(','),
                ...rows.map(r => headers.map(h => esc(r[h as keyof typeof r])).join(',')),
            ].join('\r\n');

            const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `orders-${dates.from.slice(0, 10)}-to-${dates.to.slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            toast.success(`Exported ${rows.length} order${rows.length === 1 ? '' : 's'}`);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Export failed');
        } finally {
            setExporting(false);
        }
    };

    const header = (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
                <h1 className="text-3xl font-bold">Analytics</h1>
                <p className="text-muted-foreground">
                    How much of the ordering flow runs without you.
                </p>
            </div>
            <div className="flex items-center gap-2">
                <Select value={range} onValueChange={v => setRange(v as RangeKey)}>
                    <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {RANGES.map(r => <SelectItem key={r.key} value={r.key}>{r.label}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Button variant="outline" size="icon" onClick={() => void load()} disabled={loading}
                    title="Refresh">
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </Button>
                <Button variant="outline" onClick={handleExport} disabled={exporting || loading}>
                    <Download className="h-4 w-4 mr-2" />
                    {exporting ? 'Exporting…' : 'Export CSV'}
                </Button>
            </div>
        </div>
    );

    if (loading || !data) {
        return <div className="space-y-6">{header}<LoadingGrid /></div>;
    }

    const { funnel, timings, dispatch, volume } = data;
    const hasOrders = funnel.placed > 0;

    if (!hasOrders) {
        return (
            <div className="space-y-6">
                {header}
                <Card>
                    <CardContent className="py-16 text-center space-y-3">
                        <TrendingUp className="h-10 w-10 mx-auto text-muted-foreground/50" />
                        <p className="font-medium">No orders in this range</p>
                        <p className="text-sm text-muted-foreground">
                            Once customers start ordering, this page shows how many of those
                            orders complete without anyone stepping in.
                        </p>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const straightThroughPct = pct(funnel.straight_through, funnel.placed);

    return (
        <div className="space-y-6">
            {header}

            {/* ── Headline metrics ────────────────────────────────────────── */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Metric
                    label="Straight-through rate"
                    value={`${straightThroughPct}%`}
                    sub={`${funnel.straight_through} of ${funnel.placed} needed no intervention`}
                    icon={Zap}
                    tone={straightThroughPct >= 70 ? 'good' : 'warn'}
                />
                <Metric
                    label="Orders placed"
                    value={String(funnel.placed)}
                    sub={`${funnel.delivered} delivered · ${funnel.cancelled} cancelled`}
                    icon={TrendingUp}
                />
                <Metric
                    label="Median delivery time"
                    value={formatDuration(timings.end_to_end.median)}
                    sub={timings.end_to_end.n > 0
                        ? `p90 ${formatDuration(timings.end_to_end.p90)} · ${timings.end_to_end.n} delivered`
                        : 'no completed deliveries yet'}
                    icon={Timer}
                />
                <Metric
                    label="Revenue"
                    value={money(volume.revenue)}
                    sub={volume.avg_order_value ? `${money(volume.avg_order_value)} average order` : 'from delivered orders'}
                    icon={Route}
                />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                {/* ── ① Automation funnel ─────────────────────────────────── */}
                <Card>
                    <CardHeader>
                        <CardTitle>Automation funnel</CardTitle>
                        <CardDescription>
                            Where orders end up. Straight-through means delivered, never
                            escalated, and taken by the first driver offered.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <FunnelBar label="Placed" value={funnel.placed} total={funnel.placed} tone="bg-primary" />
                        <FunnelBar label="Auto-dispatched" value={funnel.auto_dispatched} total={funnel.placed} tone="bg-primary/80" />
                        <FunnelBar label="Accepted by a driver" value={funnel.accepted} total={funnel.placed} tone="bg-primary/60" />
                        <FunnelBar label="Delivered" value={funnel.delivered} total={funnel.placed} tone="bg-green-500" />

                        {(funnel.escalated > 0 || funnel.needs_attention > 0) && (
                            <div className="pt-4 border-t space-y-2">
                                <div className="flex items-center gap-2 text-sm font-medium">
                                    <AlertTriangle className="h-4 w-4 text-orange-500" />
                                    Needed a human ({funnel.escalated})
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {funnel.escalation_reasons.map(r => (
                                        <Badge key={r.reason} variant="outline"
                                            className="bg-orange-500/10 text-orange-600 border-orange-500/20">
                                            {r.reason.replace(/_/g, ' ')} · {r.count}
                                        </Badge>
                                    ))}
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* ── ② Time to each stage ────────────────────────────────── */}
                <Card>
                    <CardHeader>
                        <CardTitle>Time to each stage</CardTitle>
                        <CardDescription>
                            Median is the typical case; p90 is how bad the slow tail gets.
                            Averages are not shown — one stalled order distorts them.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2">
                        <StageRow label="Placed → offered to a driver" stats={timings.placed_to_offered} />
                        <StageRow label="Offered → accepted" stats={timings.offered_to_accepted} />
                        <StageRow label="Accepted → picked up" stats={timings.accepted_to_pickup} />
                        <StageRow label="Picked up → delivered" stats={timings.pickup_to_delivered} />
                        <StageRow label="End to end" stats={timings.end_to_end} />
                    </CardContent>
                </Card>
            </div>

            {/* ── ③ Dispatch health ───────────────────────────────────────── */}
            <Card>
                <CardHeader>
                    <CardTitle>Dispatch health</CardTitle>
                    <CardDescription>
                        Whether the ranked-offer cascade picks the right driver first.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-6 lg:grid-cols-2">
                        <div className="grid grid-cols-2 gap-4 content-start">
                            <div>
                                <p className="text-sm text-muted-foreground">Acceptance rate</p>
                                <p className="text-2xl font-bold">
                                    {dispatch.acceptance_rate === null ? '—' : `${dispatch.acceptance_rate}%`}
                                </p>
                                <p className="text-xs text-muted-foreground">of answered offers</p>
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Response rate</p>
                                <p className="text-2xl font-bold">
                                    {dispatch.response_rate === null ? '—' : `${dispatch.response_rate}%`}
                                </p>
                                <p className="text-xs text-muted-foreground">answered before expiry</p>
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Median response</p>
                                <p className="text-2xl font-bold">
                                    {formatDuration(dispatch.median_response_seconds)}
                                </p>
                                <p className="text-xs text-muted-foreground">of a 90s window</p>
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Offers sent</p>
                                <p className="text-2xl font-bold">{dispatch.offers_sent}</p>
                                <p className="text-xs text-muted-foreground">
                                    {dispatch.timed_out} timed out · {dispatch.declined} declined
                                </p>
                            </div>
                        </div>

                        <div>
                            <p className="text-sm font-medium mb-1">Cascade depth</p>
                            <p className="text-xs text-muted-foreground mb-3">
                                Which ranked driver accepted. Mostly rank 1 means the ranking
                                is asking the right driver first.
                            </p>
                            {dispatch.depth_histogram.length === 0 ? (
                                <EmptyChart message="No offers accepted in this range yet." />
                            ) : (
                                <ResponsiveContainer width="100%" height={200}>
                                    <BarChart data={dispatch.depth_histogram}>
                                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                                        <XAxis dataKey="rank" tickFormatter={v => `#${v}`}
                                            className="text-xs" tickLine={false} axisLine={false} />
                                        <YAxis allowDecimals={false} className="text-xs"
                                            tickLine={false} axisLine={false} width={28} />
                                        <RTooltip
                                            cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                                            contentStyle={{
                                                background: 'hsl(var(--popover))',
                                                border: '1px solid hsl(var(--border))',
                                                borderRadius: '0.5rem', fontSize: '0.8rem',
                                            }}
                                            formatter={(v: number) => [`${v} order${v === 1 ? '' : 's'}`, 'Accepted']}
                                            labelFormatter={l => `Driver rank #${l}`}
                                        />
                                        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                                            {dispatch.depth_histogram.map((d, i) => (
                                                <Cell key={i}
                                                    className={d.rank === 1 ? 'fill-green-500' : 'fill-orange-400'} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* ── ④ Volume + revenue ──────────────────────────────────────── */}
            <Card>
                <CardHeader>
                    <CardTitle>Orders over time</CardTitle>
                    <CardDescription>Placed against delivered, by day.</CardDescription>
                </CardHeader>
                <CardContent>
                    <ResponsiveContainer width="100%" height={260}>
                        <LineChart data={volume.daily}>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                            <XAxis dataKey="date" className="text-xs" tickLine={false} axisLine={false}
                                minTickGap={28} tickFormatter={d => formatDate(d).slice(0, 6)} />
                            <YAxis allowDecimals={false} className="text-xs"
                                tickLine={false} axisLine={false} width={28} />
                            <RTooltip
                                contentStyle={{
                                    background: 'hsl(var(--popover))',
                                    border: '1px solid hsl(var(--border))',
                                    borderRadius: '0.5rem', fontSize: '0.8rem',
                                }}
                                labelFormatter={d => formatDate(d as string)}
                            />
                            <Line type="monotone" dataKey="orders" name="Placed"
                                strokeWidth={2} dot={false} className="stroke-primary"
                                stroke="currentColor" />
                            <Line type="monotone" dataKey="delivered" name="Delivered"
                                strokeWidth={2} dot={false} stroke="#22c55e" />
                        </LineChart>
                    </ResponsiveContainer>
                </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                    <CardHeader>
                        <CardTitle>Payment method</CardTitle>
                        <CardDescription>How customers chose to pay.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {volume.payment_split.length === 0
                            ? <EmptyChart message="No payments recorded yet." />
                            : volume.payment_split.map(p => (
                                <FunnelBar
                                    key={p.method}
                                    label={p.method === 'cod' ? 'Cash on delivery' : 'JazzCash'}
                                    value={p.count}
                                    total={volume.orders}
                                    tone={p.method === 'cod' ? 'bg-primary' : 'bg-orange-500'}
                                />
                            ))}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Top products</CardTitle>
                        <CardDescription>By quantity ordered in this range.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {volume.top_products.length === 0 ? (
                            <EmptyChart message="No product lines recorded yet." />
                        ) : (
                            <div className="space-y-3">
                                {volume.top_products.map((p, i) => (
                                    <div key={p.name} className="flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span className="text-xs text-muted-foreground w-4 shrink-0">{i + 1}</span>
                                            <span className="text-sm truncate">{p.name}</span>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <span className="text-sm font-semibold tabular-nums">{p.quantity}</span>
                                            <span className="text-xs text-muted-foreground ml-2">{money(p.revenue)}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
