'use client';

import { useState, useEffect } from 'react';
import { getBusinessSettings, updateBusinessSettings } from '@/app/actions/settings';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast } from '@repo/ui';
import { CreditCard, Loader2 } from 'lucide-react';

export function BusinessSettings({ orgId }: { orgId: string }) {
    const [businessId, setBusinessId] = useState<string | null>(null);
    const [jazzcashNumber, setJazzcashNumber] = useState('');
    const [whatsappNumber, setWhatsappNumber] = useState('');
    const [businessLoading, setBusinessLoading] = useState(true);
    const [businessSaving, setBusinessSaving] = useState(false);

    useEffect(() => {
        if (!orgId) return;
        let active = true;
        (async () => {
            setBusinessLoading(true);
            try {
                const data = await getBusinessSettings(orgId);
                if (active && data) {
                    setBusinessId(data.id);
                    setJazzcashNumber(data.jazzcash_number ?? '');
                    // Placeholder values seeded at signup ("whatsapp:+pending-…")
                    // are not real numbers — show the field empty instead.
                    const tw = data.twilio_number ?? '';
                    setWhatsappNumber(tw.includes('pending-') || tw.includes('test-') ? '' : tw);
                }
            } catch (err) {
                console.error(err);
            }
            if (active) setBusinessLoading(false);
        })();
        return () => { active = false; };
    }, [orgId]);

    const handleSaveBusiness = async () => {
        if (!businessId) { toast.error('No business found for this organization.'); return; }
        setBusinessSaving(true);
        try {
            await updateBusinessSettings(orgId, jazzcashNumber, whatsappNumber);
            toast.success('Settings saved.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to save settings. Please try again.'
            );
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
                <div className="space-y-2">
                    <Label htmlFor="whatsapp">WhatsApp Number</Label>
                    <Input
                        id="whatsapp"
                        type="tel"
                        placeholder="e.g. +14155238886"
                        value={whatsappNumber}
                        onChange={(e) => setWhatsappNumber(e.target.value)}
                        disabled={businessLoading || businessSaving}
                    />
                    <p className="text-xs text-muted-foreground">
                        Your Twilio WhatsApp number. Incoming messages to this number are
                        routed to this business — orders will not arrive until it is set.
                    </p>
                </div>
                <Button onClick={handleSaveBusiness} disabled={businessSaving || businessLoading || !businessId}>
                    {businessSaving
                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                        : 'Save Settings'
                    }
                </Button>
            </CardContent>
        </Card>
    );
}
