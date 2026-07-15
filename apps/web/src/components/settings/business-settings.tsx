'use client';

import { useState, useEffect } from 'react';
import { createBrowserClient } from '@repo/shared';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast } from '@repo/ui';
import { CreditCard, Loader2 } from 'lucide-react';

export function BusinessSettings({ orgId }: { orgId: string }) {
    const supabase = createBrowserClient();
    const [businessId, setBusinessId] = useState<string | null>(null);
    const [jazzcashNumber, setJazzcashNumber] = useState('');
    const [businessLoading, setBusinessLoading] = useState(true);
    const [businessSaving, setBusinessSaving] = useState(false);

    useEffect(() => {
        if (!orgId) return;
        let active = true;
        (async () => {
            setBusinessLoading(true);
            const { data } = await supabase
                .from('businesses')
                .select('id, jazzcash_number')
                .eq('organization_id', orgId)
                .maybeSingle();
            if (active && data) {
                setBusinessId(data.id);
                setJazzcashNumber(data.jazzcash_number ?? '');
            }
            if (active) setBusinessLoading(false);
        })();
        return () => { active = false; };
    }, [orgId, supabase]);

    const handleSaveBusiness = async () => {
        if (!businessId) { toast.error('No business found for this organization.'); return; }
        setBusinessSaving(true);
        const { error } = await supabase
            .from('businesses')
            .update({ jazzcash_number: jazzcashNumber.trim() || null })
            .eq('id', businessId);
        if (error) {
            toast.error('Failed to save the JazzCash number. Please try again.');
        } else {
            toast.success('Payment settings saved.');
        }
        setBusinessSaving(false);
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <CreditCard className="h-5 w-5" />
                    <CardTitle>Business & Payment</CardTitle>
                </div>
                <CardDescription>
                    Your JazzCash number. Drivers see this on their app and read it out to
                    customers who want to pay online. Cash on delivery needs no setup.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="jazzcash">JazzCash Number</Label>
                    <Input
                        id="jazzcash"
                        type="tel"
                        inputMode="numeric"
                        placeholder="e.g. 03001234567"
                        value={jazzcashNumber}
                        onChange={(e) => setJazzcashNumber(e.target.value)}
                        disabled={businessLoading || businessSaving}
                    />
                    <p className="text-xs text-muted-foreground">
                        Leave empty if you only accept cash on delivery.
                    </p>
                </div>
                <Button onClick={handleSaveBusiness} disabled={businessSaving || businessLoading || !businessId}>
                    {businessSaving
                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                        : 'Save Payment Settings'
                    }
                </Button>
            </CardContent>
        </Card>
    );
}
