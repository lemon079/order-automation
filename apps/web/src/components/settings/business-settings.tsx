'use client';

import { useState, useEffect, useRef } from 'react';
import {
    getBusinessSettings,
    updateBusinessSettings,
    updateBusinessLogo,
    removeBusinessLogo,
    setBusinessPhone,
} from '@/app/actions/settings';
import { startBusinessPhoneVerification } from '@/app/actions/verification';
import { normalizePhone } from '@/lib/phone';
import { createBrowserClient } from '@repo/shared';
import { LOGO_BUCKET } from '@/lib/constants';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast, PhoneNumberInput, Switch } from '@repo/ui';
import { CreditCard, Loader2, Upload, Trash2, ShieldCheck, Plus, X } from 'lucide-react';
import { BusinessLogo } from '@/components/business-logo';
import { useOrganization } from '@/contexts/organization-context';
import { toSquareWebp } from '@/lib/image';

const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

type BusinessSettingsData = Awaited<ReturnType<typeof getBusinessSettings>>;

interface SupportPhoneRow {
    id: string;
    value: string;
}

function toSupportRows(phones?: string[] | null): SupportPhoneRow[] {
    const list = phones ?? [];
    if (list.length === 0) {
        return [{ id: 'support-0', value: '' }];
    }
    return list.map((value, idx) => ({ id: `support-${idx}`, value }));
}

export function BusinessSettings({
    orgId,
    businessId,
    initialSettings,
}: {
    orgId: string;
    businessId: string;
    initialSettings?: BusinessSettingsData;
}) {
    const { refreshOrganizations } = useOrganization();
    const hasInitial = initialSettings !== undefined;

    const [businessName, setBusinessName] = useState(initialSettings?.name ?? '');
    const [logoUrl, setLogoUrl] = useState<string | null>(initialSettings?.logo_url ?? null);
    const [jazzcashNumber, setJazzcashNumber] = useState(initialSettings?.jazzcash_number ?? '');
    const [supportPhones, setSupportPhones] = useState<SupportPhoneRow[]>(() =>
        toSupportRows(initialSettings?.support_phones),
    );
    const [supportWhatsappEnabled, setSupportWhatsappEnabled] = useState(
        Boolean(initialSettings?.support_whatsapp_enabled),
    );
    const [businessLoading, setBusinessLoading] = useState(!hasInitial);
    const [businessSaving, setBusinessSaving] = useState(false);
    const [logoBusy, setLogoBusy] = useState(false);
    const [found, setFound] = useState(Boolean(initialSettings));
    const fileInputRef = useRef<HTMLInputElement>(null);
    const nextRowIdRef = useRef(Math.max(1, (initialSettings?.support_phones ?? []).length));

    const [verifiedPhone, setVerifiedPhone] = useState<string | null>(
        initialSettings?.phone_verified && initialSettings?.phone ? initialSettings.phone : null,
    );
    const [phoneInput, setPhoneInput] = useState(initialSettings?.phone ?? '');
    const [otpSent, setOtpSent] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [phoneBusy, setPhoneBusy] = useState(false);

    useEffect(() => {
        if (hasInitial || !orgId || !businessId) return;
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
                    const rows = toSupportRows(data.support_phones);
                    setSupportPhones(rows);
                    nextRowIdRef.current = Math.max(nextRowIdRef.current, rows.length);
                    setSupportWhatsappEnabled(Boolean(data.support_whatsapp_enabled));
                    setVerifiedPhone(data.phone_verified && data.phone ? data.phone : null);
                    setPhoneInput(data.phone ?? '');
                }
            } catch (err) {
                console.error(err);
            } finally {
                if (active) setBusinessLoading(false);
            }
        })();
        return () => { active = false; };
    }, [hasInitial, orgId, businessId]);

    const hasValidSupportNumber = supportPhones.some((r) => Boolean(normalizePhone(r.value)));

    useEffect(() => {
        if (!hasValidSupportNumber && supportWhatsappEnabled) setSupportWhatsappEnabled(false);
    }, [hasValidSupportNumber, supportWhatsappEnabled]);

    const handleSaveBusiness = async () => {
        if (!found) { toast.error('No business found for this organization.'); return; }
        if (!hasValidSupportNumber) {
            toast.error('Add at least one support number — customers need a way to reach a human.');
            return;
        }
        setBusinessSaving(true);
        try {
            await updateBusinessSettings(
                orgId,
                businessId,
                jazzcashNumber,
                supportPhones.map((r) => r.value),
                supportWhatsappEnabled,
            );
            toast.success('Settings saved.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to save settings. Please try again.'
            );
        } finally {
            setBusinessSaving(false);
        }
    };

    const sendPhoneOtp = async () => {
        const e164 = normalizePhone(phoneInput);
        if (!e164) { toast.error('Enter a valid phone number, e.g. +92 300 1234567.'); return; }
        setPhoneBusy(true);
        try {
            const { ok, message } = await startBusinessPhoneVerification(e164);
            if (!ok) {
                toast.error(message ?? 'Could not send the verification code.');
                return;
            }
            setOtpSent(true);
            toast.success(`We sent a 6-digit code to ${e164}.`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not send the verification code.');
        } finally {
            setPhoneBusy(false);
        }
    };

    const verifyBusinessPhone = async () => {
        if (otpCode.length < 6) { toast.error('Enter the 6-digit code.'); return; }
        setPhoneBusy(true);
        try {
            const { phone } = await setBusinessPhone(orgId, businessId, phoneInput, otpCode);
            setVerifiedPhone(phone);
            setOtpSent(false);
            setOtpCode('');
            toast.success('Business phone verified.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to verify the phone.');
        } finally {
            setPhoneBusy(false);
        }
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
            await refreshOrganizations();
            toast.success('Logo updated.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to upload the logo. Please try again.'
            );
        } finally {
            setLogoBusy(false);
        }
    };

    const handleRemoveLogo = async () => {
        setLogoBusy(true);
        try {
            await removeBusinessLogo(orgId, businessId);
            setLogoUrl(null);
            await refreshOrganizations();
            toast.success('Logo removed.');
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Failed to remove the logo. Please try again.'
            );
        } finally {
            setLogoBusy(false);
        }
    };

    // Until the fetch lands, every field would render at its initial empty value —
    // a blank business name, no logo, no JazzCash number — which reads as "you
    // have configured nothing" rather than "still loading". Show the shape of the
    // card instead.
    if (businessLoading) {
        return (
            <Card className="flex min-h-[280px] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </Card>
        );
    }

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <CreditCard className="h-5 w-5" />
                    <CardTitle>Business & Payment</CardTitle>
                </div>
                <CardDescription>
                    Your JazzCash number. The ordering agent shares it with customers in chat,
                    and drivers also see it on their app. Cash on delivery needs no setup.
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
                    <Label htmlFor="business-phone">Business Phone</Label>
                    {verifiedPhone ? (
                        <>
                            <div className="flex items-center gap-2">
                                <Input id="business-phone" value={verifiedPhone} readOnly disabled className="font-medium" />
                                <span className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-emerald-600">
                                    <ShieldCheck className="h-4 w-4" /> Verified
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Verified during onboarding — this number can&apos;t be changed.
                            </p>
                        </>
                    ) : !otpSent ? (
                        <>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <div className="flex-1">
                                    <PhoneNumberInput
                                        value={phoneInput}
                                        onChange={setPhoneInput}
                                        disabled={phoneBusy || businessLoading}
                                    />
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={sendPhoneOtp}
                                    disabled={phoneBusy || businessLoading || !phoneInput}
                                >
                                    {phoneBusy
                                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending…</>
                                        : 'Send code'}
                                </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Not set during onboarding. Add and verify it once — it can&apos;t be changed afterwards.
                            </p>
                        </>
                    ) : (
                        <>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <Input
                                    id="business-phone"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    placeholder="••••••"
                                    maxLength={6}
                                    value={otpCode}
                                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    disabled={phoneBusy}
                                    className="text-center font-semibold tracking-[0.4em] sm:max-w-40"
                                />
                                <Button type="button" onClick={verifyBusinessPhone} disabled={phoneBusy || otpCode.length < 6}>
                                    {phoneBusy
                                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying…</>
                                        : 'Verify'}
                                </Button>
                                <Button type="button" variant="ghost" onClick={() => { setOtpSent(false); setOtpCode(''); }} disabled={phoneBusy}>
                                    Change number
                                </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Enter the code sent to <span className="font-medium text-foreground">{normalizePhone(phoneInput)}</span>.
                            </p>
                        </>
                    )}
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
                    {/* One number is required — the agent has no way to escalate a
                        stuck customer without a human to hand them to. */}
                    <div className="space-y-2">
                        <Label>
                            Support Numbers <span className="text-destructive">*</span>
                        </Label>
                        <p className="text-xs text-muted-foreground">
                            At least one number customers can reach a human on (up to 2). The
                            ordering agent shares it when an order is placed and when someone
                            asks for help.
                        </p>
                        <div className="space-y-2" data-testid="support-numbers">
                            {supportPhones.map((row) => (
                                <div key={row.id} className="flex items-center gap-2">
                                    <div className="flex-1">
                                        <PhoneNumberInput
                                            value={row.value}
                                            onChange={(next) =>
                                                setSupportPhones((prev) =>
                                                    prev.map((item) =>
                                                        item.id === row.id ? { ...item, value: next ?? '' } : item,
                                                    ),
                                                )
                                            }
                                            disabled={businessLoading || businessSaving}
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        onClick={() =>
                                            setSupportPhones((prev) => {
                                                if (prev.length <= 1) {
                                                    return prev.map((item) =>
                                                        item.id === row.id ? { ...item, value: '' } : item,
                                                    );
                                                }
                                                return prev.filter((item) => item.id !== row.id);
                                            })
                                        }
                                        disabled={businessLoading || businessSaving}
                                        className="text-destructive hover:text-destructive"
                                        aria-label="Remove support number"
                                    >
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                        {supportPhones.length < 2 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    const id = `support-${nextRowIdRef.current++}`;
                                    setSupportPhones((prev) => [...prev, { id, value: '' }]);
                                }}
                                disabled={businessLoading || businessSaving}
                            >
                                <Plus className="mr-2 h-4 w-4" /> Add another number
                            </Button>
                        )}

                        {hasValidSupportNumber && (
                            <div className="flex items-center gap-2 pt-2">
                                <Switch
                                    id="support-whatsapp"
                                    checked={supportWhatsappEnabled}
                                    onCheckedChange={setSupportWhatsappEnabled}
                                    disabled={businessLoading || businessSaving}
                                />
                                <Label htmlFor="support-whatsapp">
                                    {supportPhones.filter((r) => normalizePhone(r.value)).length > 1
                                        ? 'These numbers are reachable on WhatsApp too'
                                        : 'This number is reachable on WhatsApp too'}
                                </Label>
                            </div>
                        )}

                        {!hasValidSupportNumber && (
                            <p className="text-xs text-destructive">
                                A support number is required before you can save.
                            </p>
                        )}
                    </div>
                </div>
                <Button
                    onClick={handleSaveBusiness}
                    disabled={businessSaving || businessLoading || !found || !hasValidSupportNumber}
                >
                    {businessSaving
                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                        : 'Save Settings'
                    }
                </Button>
            </CardContent>
        </Card>
    );
}
