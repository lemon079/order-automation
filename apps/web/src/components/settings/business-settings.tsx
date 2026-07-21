'use client';

import { useState, useEffect, useRef } from 'react';
import {
    getBusinessSettings,
    updateBusinessSettings,
    updateBusinessLogo,
    removeBusinessLogo,
} from '@/app/actions/settings';
import { createBrowserClient } from '@repo/shared';
import { LOGO_BUCKET } from '@/lib/constants';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast } from '@repo/ui';
import { CreditCard, Loader2, Upload, Trash2 } from 'lucide-react';
import { BusinessLogo } from '@/components/business-logo';
import { toSquareWebp } from '@/lib/image';

const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

export function BusinessSettings({ orgId, businessId }: { orgId: string; businessId: string }) {
    const [businessName, setBusinessName] = useState('');
    const [logoUrl, setLogoUrl] = useState<string | null>(null);
    const [jazzcashNumber, setJazzcashNumber] = useState('');
    const [whatsappNumber, setWhatsappNumber] = useState('');
    const [businessLoading, setBusinessLoading] = useState(true);
    const [businessSaving, setBusinessSaving] = useState(false);
    const [logoBusy, setLogoBusy] = useState(false);
    const [found, setFound] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!orgId || !businessId) return;
        let active = true;
        (async () => {
            setBusinessLoading(true);
            try {
                const data = await getBusinessSettings(orgId, businessId);
                if (active && data) {
                    setFound(true);
                    setBusinessName(data.name);
                    setLogoUrl(data.logo_url);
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
    }, [orgId, businessId]);

    const handleSaveBusiness = async () => {
        if (!found) { toast.error('No business found for this organization.'); return; }
        setBusinessSaving(true);
        try {
            await updateBusinessSettings(orgId, businessId, jazzcashNumber, whatsappNumber);
            toast.success('Settings saved.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to save settings. Please try again.'
            );
        }
        setBusinessSaving(false);
    };

    const handlePickLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        // Clear the input so re-picking the same file fires change again.
        event.target.value = '';
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            toast.error('Please choose an image file.');
            return;
        }
        if (file.size > MAX_SOURCE_BYTES) {
            toast.error('That image is too large. Please choose one under 10 MB.');
            return;
        }

        setLogoBusy(true);
        try {
            const webp = await toSquareWebp(file);
            const supabase = createBrowserClient();
            // Overwritten in place, so every business has exactly one logo object
            // and removing the old one can never orphan the new one.
            const { error } = await supabase.storage
                .from(LOGO_BUCKET)
                .upload(`${businessId}/logo.webp`, webp, {
                    contentType: 'image/webp',
                    upsert: true,
                });
            if (error) throw new Error(error.message);

            setLogoUrl(await updateBusinessLogo(orgId, businessId));
            toast.success('Logo updated.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to upload the logo. Please try again.'
            );
        }
        setLogoBusy(false);
    };

    const handleRemoveLogo = async () => {
        setLogoBusy(true);
        try {
            await removeBusinessLogo(orgId, businessId);
            setLogoUrl(null);
            toast.success('Logo removed.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to remove the logo. Please try again.'
            );
        }
        setLogoBusy(false);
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
                    <Label>Logo</Label>
                    <div className="flex items-center gap-4">
                        <BusinessLogo
                            name={businessName || 'Business'}
                            logoUrl={logoUrl}
                            className="size-16"
                            textClassName="text-lg"
                        />
                        <div className="space-y-2">
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={businessLoading || logoBusy || !found}
                                >
                                    {logoBusy
                                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Working…</>
                                        : <><Upload className="mr-2 h-4 w-4" /> {logoUrl ? 'Replace logo' : 'Upload logo'}</>
                                    }
                                </Button>
                                {logoUrl && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={handleRemoveLogo}
                                        disabled={logoBusy}
                                        className="text-destructive hover:text-destructive"
                                    >
                                        <Trash2 className="mr-2 h-4 w-4" /> Remove
                                    </Button>
                                )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                PNG, JPEG or WebP. Cropped to a square and shrunk to 512px.
                            </p>
                        </div>
                    </div>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handlePickLogo}
                        className="hidden"
                    />
                </div>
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
                <Button onClick={handleSaveBusiness} disabled={businessSaving || businessLoading || !found}>
                    {businessSaving
                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                        : 'Save Settings'
                    }
                </Button>
            </CardContent>
        </Card>
    );
}
