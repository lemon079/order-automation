'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
    Card, CardHeader, CardTitle, CardContent, CardDescription,
    Badge, Button, toast,
} from '@repo/ui';
import { LifeBuoy, Phone, Clock, CheckCircle2, Loader2 } from 'lucide-react';
import { PhoneNumber, createBrowserClient, formatRelativeTime, formatDateTime } from '@repo/shared';
import { resolveSupportRequest, type SupportRequest } from '@/app/actions/support';

interface SupportClientProps {
    initialRequests: SupportRequest[];
    orgId: string;
    businessId: string;
}

const emptySubscribe = () => () => {};

export default function SupportClient({ initialRequests, orgId, businessId }: SupportClientProps) {
    const router = useRouter();
    const requests = initialRequests;
    const [resolvingId, setResolvingId] = useState<string | null>(null);
    const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

    useEffect(() => {
        if (!businessId) return;
        const supabase = createBrowserClient();
        const channel = supabase
            .channel(`support-page-${businessId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'support_requests',
                    filter: `business_id=eq.${businessId}`,
                },
                () => {
                    router.refresh();
                },
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [businessId, router]);

    const openRequests = requests.filter(r => r.status !== 'resolved');
    const resolvedRequests = requests.filter(r => r.status === 'resolved');

    const handleResolve = async (requestId: string) => {
        setResolvingId(requestId);
        try {
            const res = await resolveSupportRequest(orgId, businessId, requestId);
            if (res.ok) {
                toast.success('Marked as resolved');
                router.refresh();
            } else {
                toast.error(res.message || 'Failed to resolve request');
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'An error occurred');
        } finally {
            setResolvingId(null);
        }
    };

    const renderRow = (req: SupportRequest) => {
        const isOpen = req.status !== 'resolved';
        return (
            <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border rounded-lg"
            >
                <div className="flex items-start gap-4 min-w-0">
                    <div className="h-11 w-11 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Phone className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                        {/* The callback number is what staff actually ring — show it
                            first. The WhatsApp number is only the conversation's
                            origin and is often a different phone. */}
                        <div className="font-semibold">
                            <PhoneNumber value={req.callback_phone || req.customer_phone} fallback="Unknown number" link />
                            {req.callback_phone && (
                                <span className="ml-2 text-xs font-normal text-muted-foreground">call back</span>
                            )}
                        </div>
                        {req.callback_phone && req.customer_phone && req.callback_phone !== req.customer_phone && (
                            <div className="text-xs text-muted-foreground">
                                messaged from <PhoneNumber value={req.customer_phone} />
                            </div>
                        )}
                        {req.customer_name && (
                            <div className="text-sm text-muted-foreground">{req.customer_name}</div>
                        )}
                        <div className="text-sm text-muted-foreground break-words">
                            {req.reason || 'No reason provided'}
                        </div>
                        <div
                            className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1"
                            title={formatDateTime(req.created_at)}
                            suppressHydrationWarning
                        >
                            <Clock className="h-3.5 w-3.5" />
                            {mounted ? formatRelativeTime(req.created_at) : formatDateTime(req.created_at)}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    {isOpen ? (
                        <Badge variant="outline" className="bg-orange-500/10 text-orange-600 border-orange-500/20">
                            Open
                        </Badge>
                    ) : (
                        <Badge variant="outline" className="bg-green-500/10 text-green-600 border-green-500/20">
                            Resolved
                        </Badge>
                    )}
                    {isOpen && (
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleResolve(req.id)}
                            disabled={resolvingId === req.id}
                        >
                            {resolvingId === req.id ? (
                                <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Resolving...</>
                            ) : (
                                <><CheckCircle2 className="h-4 w-4 mr-1.5" /> Mark resolved</>
                            )}
                        </Button>
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold">Support Requests</h1>
                <p className="text-muted-foreground">
                    Customers the ordering agent escalated. Call them back, then mark the request resolved.
                </p>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Open Requests</CardTitle>
                    <CardDescription>Customers still waiting to hear back from you.</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        {openRequests.length === 0 ? (
                            <div className="text-center py-8 text-muted-foreground space-y-2">
                                <LifeBuoy className="h-8 w-8 mx-auto text-muted-foreground/60" />
                                <p className="text-sm">All caught up — no open support requests right now.</p>
                            </div>
                        ) : (
                            openRequests.map(renderRow)
                        )}
                    </div>
                </CardContent>
            </Card>

            {resolvedRequests.length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>Resolved</CardTitle>
                        <CardDescription>Requests you have already handled.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {resolvedRequests.map(renderRow)}
                        </div>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
