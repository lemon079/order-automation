'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Package, ArrowRight, ArrowLeft, Loader2, Plus, X, Check, Store, Pill, MoreHorizontal, ShieldCheck } from 'lucide-react';
import { Button, Input, Separator, toast, PhoneNumberInput } from '@repo/ui';
import { createOrganization } from '@/app/actions/organizations';
import { createDriversBulkAction } from '@/app/actions/drivers';
import { startBusinessPhoneVerification } from '@/app/actions/verification';
import { normalizePhone } from '@/lib/phone';
import { ROUTES, ONBOARDING_STEPS, LAST_ACTIVE_BUSINESS_COOKIE } from '@/lib/constants';
import { ThemeToggle } from '@/components/theme-toggle';

const OTP_RESEND_SECONDS = 30;

export default function OnboardingPage() {
    const router = useRouter();

    const [currentStep, setCurrentStep] = useState(1);
    const [loading, setLoading] = useState(false);

    // Form state
    const [orgName, setOrgName] = useState('');
    const [businessPhone, setBusinessPhone] = useState('');
    const [businessAddress, setBusinessAddress] = useState('');
    const [businessType, setBusinessType] = useState<'restaurant' | 'pharmacy' | 'other'>('restaurant');
    const [customBusinessType, setCustomBusinessType] = useState('');
    const [createdOrgId, setCreatedOrgId] = useState<string | null>(null);
    const [createdBusinessId, setCreatedBusinessId] = useState<string | null>(null);

    // Phone-verification (OTP) state. The business phone is confirmed via a
    // one-time SMS code before the org is created, so we never store a number
    // the owner can't actually receive messages on.
    const [otpSent, setOtpSent] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [resendIn, setResendIn] = useState(0);

    useEffect(() => {
        if (resendIn <= 0) return;
        const t = setTimeout(() => setResendIn((v) => v - 1), 1000);
        return () => clearTimeout(t);
    }, [resendIn]);

    // Drivers setup state
    const [driversList, setDriversList] = useState<Array<{ name: string; phone: string; pin: string }>>([]);
    const [driverName, setDriverName] = useState('');
    const [driverPhone, setDriverPhone] = useState('');
    const [driverPin, setDriverPin] = useState('');

    // --- Step 1: Business Setup → text a verification code to the phone ---
    // The business phone is verified per-business with Twilio Verify (not tied
    // to the owner's auth identity), because one owner can run several
    // businesses, each with its own number. The matching check runs inside
    // createOrganization so the single-use code is consumed exactly once.
    const sendOtp = async (): Promise<boolean> => {
        const e164 = normalizePhone(businessPhone);
        if (!e164) return false;

        const { ok, message } = await startBusinessPhoneVerification(e164);
        if (!ok) {
            toast.error(message ?? 'Could not send the verification code.');
            return false;
        }
        setResendIn(OTP_RESEND_SECONDS);
        return true;
    };

    const handleStep1 = async (e: React.FormEvent) => {
        e.preventDefault();
        const e164 = normalizePhone(businessPhone);
        if (!e164) { toast.error('Enter a valid phone number, e.g. +92 300 1234567.'); return; }

        setLoading(true);
        try {
            const sent = await sendOtp();
            if (sent) {
                setOtpSent(true);
                toast.success(`We sent a 6-digit code to ${e164}.`);
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not send the verification code.');
        } finally {
            setLoading(false);
        }
    };

    const handleResendOtp = async () => {
        if (resendIn > 0 || loading) return;
        setLoading(true);
        try {
            const sent = await sendOtp();
            if (sent) toast.success('Code resent.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not resend the verification code.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        const e164 = normalizePhone(businessPhone);
        if (!e164) { setOtpSent(false); return; }
        if (otpCode.length < 6) { toast.error('Enter the 6-digit code.'); return; }

        setLoading(true);
        try {
            const finalOrgName = orgName.trim() || 'New Business';
            const finalBusinessType = businessType === 'other' ? (customBusinessType.trim() || 'other') : businessType;
            const result = await createOrganization(finalOrgName, e164, businessAddress, finalBusinessType, otpCode);
            if (result.status !== 200) {
                toast.error(result.message ?? 'Something went wrong. Please try again.');
                return;
            }
            if (result.data?.orgId) {
                setCreatedOrgId(result.data.orgId);
                if (result.data.businessId) setCreatedBusinessId(result.data.businessId);
            }
            setCurrentStep(2);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const addDriverToList = () => {
        if (!driverName.trim()) { toast.error('Please enter a driver name.'); return; }
        if (!driverPhone) { toast.error('Please enter a phone number.'); return; }
        const normalizedDriverPhone = normalizePhone(driverPhone);
        if (!normalizedDriverPhone) { toast.error('Enter a valid driver phone number.'); return; }
        if (driverPin.length < 4) { toast.error('PIN must be 4 digits.'); return; }

        if (driversList.some((d) => normalizePhone(d.phone) === normalizedDriverPhone)) {
            toast.error('A driver with this phone number is already added.');
            return;
        }

        setDriversList((prev) => [
            ...prev,
            { name: driverName.trim(), phone: normalizedDriverPhone, pin: driverPin },
        ]);
        setDriverName('');
        setDriverPhone('');
        setDriverPin('');
        toast.success('Driver added to list.');
    };

    const removeDriverFromList = (index: number) => {
        setDriversList(prev => prev.filter((_, i) => i !== index));
    };

    const handleFinish = async (e?: React.FormEvent, options?: { skipDrivers?: boolean }) => {
        e?.preventDefault();
        if (!createdOrgId) {
            toast.error('Business was not created successfully. Please try again.');
            return;
        }
        setLoading(true);

        try {
            if (!options?.skipDrivers && driversList.length > 0) {
                const res = await createDriversBulkAction(
                    createdOrgId,
                    driversList,
                    createdBusinessId ?? undefined,
                );
                if (res.status !== 200) {
                    toast.error(`Error saving drivers: ${res.message}`);
                    setLoading(false);
                    return;
                }
            }

            toast.success('Welcome aboard 🎉');
            if (createdBusinessId) {
                document.cookie = `${LAST_ACTIVE_BUSINESS_COOKIE}=${createdBusinessId}; path=/; max-age=31536000; SameSite=Lax`;
                router.push(ROUTES.dashboard(createdOrgId, createdBusinessId));
            } else {
                router.push(ROUTES.businesses);
            }
            router.refresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'An error occurred finishing setup');
            setLoading(false);
        }
    };

    return (
        <div className="min-h-svh bg-background text-foreground relative">
            {/* Theme toggle */}
            <div className="absolute top-4 right-4 z-50">
                <ThemeToggle />
            </div>
            <div className="mx-auto flex min-h-svh w-full max-w-lg flex-col items-center justify-center px-6 py-12">

                {/* Logo */}
                <div className="mb-8 flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <Package className="h-5 w-5" />
                    </div>
                    <span className="text-xl font-bold tracking-tight">OrderAuto</span>
                </div>

                {/* ─── Horizontal Step Indicator ─── */}
                <div className="mb-8 flex w-full items-center justify-center gap-0">
                    {ONBOARDING_STEPS.map((step, i) => (
                        <div key={step.id} className="flex items-center">
                            {/* Step circle + label */}
                            <div className="flex flex-col items-center gap-1.5">
                                <div className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold transition-all duration-300 ${currentStep > step.id
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : currentStep === step.id
                                        ? 'border-primary bg-background text-primary'
                                        : 'border-muted-foreground/30 bg-background text-muted-foreground/50'
                                    }`}>
                                    {currentStep > step.id ? <Check className="h-4 w-4" /> : step.id}
                                </div>
                                <span className={`text-xs font-medium transition-colors ${currentStep >= step.id ? 'text-foreground' : 'text-muted-foreground/50'
                                    }`}>
                                    {step.label}
                                </span>
                            </div>
                            {/* Connector line */}
                            {i < ONBOARDING_STEPS.length - 1 && (
                                <div className={`mx-4 mb-5 h-0.5 w-16 rounded-full transition-colors duration-300 ${currentStep > step.id ? 'bg-primary' : 'bg-muted-foreground/20'
                                    }`} />
                            )}
                        </div>
                    ))}
                </div>

                {/* ─── Card Area ─── */}
                <div className="w-full rounded-xl border bg-card p-6 shadow-sm">

                    {/* ─── Step 1: Business Setup ─── */}
                    {currentStep === 1 && !otpSent && (
                        <>
                            <div className="space-y-1.5 mb-5">
                                <h1 className="text-xl font-semibold tracking-tight">Tell us about your business</h1>
                                <p className="text-sm text-muted-foreground">Create your business on OrderAuto. Your team will see this name.</p>
                            </div>
                            <Separator className="mb-5" />
                            <form onSubmit={handleStep1} className="space-y-5">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Business Phone Number</label>
                                    <PhoneNumberInput
                                        value={businessPhone}
                                        onChange={setBusinessPhone}
                                        disabled={loading}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Business Name <span className="text-muted-foreground text-xs">(can be changed later)</span></label>
                                    <Input
                                        placeholder="e.g. Acme Logistics, Swift Delivery Co."
                                        value={orgName}
                                        onChange={(e) => setOrgName(e.target.value)}
                                        disabled={loading}
                                        className="h-11"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Business Address <span className="text-muted-foreground text-xs">(can be changed later)</span></label>
                                    <Input
                                        placeholder="e.g. 123 Logistics St, New York, NY"
                                        value={businessAddress}
                                        onChange={(e) => setBusinessAddress(e.target.value)}
                                        disabled={loading}
                                        className="h-11"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Business Type</label>
                                    <div className="grid grid-cols-3 gap-3">
                                        {[
                                            { value: 'restaurant' as const, label: 'Restaurant', icon: Store },
                                            { value: 'pharmacy' as const, label: 'Pharmacy', icon: Pill },
                                            { value: 'other' as const, label: 'Other', icon: MoreHorizontal },
                                        ].map(({ value, label, icon: Icon }) => (
                                            <button
                                                key={value}
                                                type="button"
                                                onClick={() => setBusinessType(value)}
                                                disabled={loading}
                                                className={`flex flex-col items-center gap-1.5 rounded-lg border-2 p-3 text-sm font-medium transition-all ${businessType === value
                                                        ? 'border-primary bg-primary/5 text-primary'
                                                        : 'border-muted hover:border-muted-foreground/30 text-muted-foreground'
                                                    }`}
                                            >
                                                <Icon className="h-5 w-5" />
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    {businessType === 'other' && (
                                        <Input
                                            placeholder="Enter your business type (e.g. Grocery, Bakery)"
                                            value={customBusinessType}
                                            onChange={(e) => setCustomBusinessType(e.target.value)}
                                            disabled={loading}
                                            className="h-11 mt-2"
                                        />
                                    )}
                                </div>
                                <Button type="submit" className="w-full h-11" disabled={loading || !businessPhone}>
                                    {loading
                                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending code…</>
                                        : <>Continue <ArrowRight className="ml-2 h-4 w-4" /></>
                                    }
                                </Button>
                            </form>
                        </>
                    )}

                    {/* ─── Step 1b: Verify Phone (OTP) ─── */}
                    {currentStep === 1 && otpSent && (
                        <>
                            <div className="space-y-1.5 mb-5">
                                <div className="flex items-center gap-2">
                                    <ShieldCheck className="h-5 w-5 text-primary" />
                                    <h1 className="text-xl font-semibold tracking-tight">Verify your phone</h1>
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    Enter the 6-digit code we sent to{' '}
                                    <span className="font-medium text-foreground">{normalizePhone(businessPhone)}</span>.
                                </p>
                            </div>
                            <Separator className="mb-5" />
                            <form onSubmit={handleVerifyOtp} className="space-y-5">
                                <Input
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    placeholder="••••••"
                                    maxLength={6}
                                    value={otpCode}
                                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    disabled={loading}
                                    autoFocus
                                    className="h-12 text-center text-lg font-semibold tracking-[0.5em]"
                                />
                                <Button type="submit" className="w-full h-11" disabled={loading || otpCode.length < 6}>
                                    {loading
                                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying…</>
                                        : <>Verify &amp; Continue <ArrowRight className="ml-2 h-4 w-4" /></>
                                    }
                                </Button>
                                <div className="flex items-center justify-between text-sm">
                                    <button
                                        type="button"
                                        onClick={() => { setOtpSent(false); setOtpCode(''); }}
                                        disabled={loading}
                                        className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                                    >
                                        <ArrowLeft className="mr-1 inline h-3.5 w-3.5" /> Change number
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleResendOtp}
                                        disabled={loading || resendIn > 0}
                                        className="text-primary transition-colors disabled:cursor-not-allowed disabled:text-muted-foreground/50"
                                    >
                                        {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                                    </button>
                                </div>
                            </form>
                        </>
                    )}

                    {/* ─── Step 2: Add Drivers ─── */}
                    {currentStep === 2 && (
                        <>
                            <div className="space-y-1.5 mb-5">
                                <h1 className="text-xl font-semibold tracking-tight">Add your drivers</h1>
                                <p className="text-sm text-muted-foreground">Add your delivery drivers now so they can log into the driver app immediately.</p>
                            </div>
                            <Separator className="mb-5" />
                            <div className="space-y-4">
                                <div className="space-y-3 p-4 border rounded-lg bg-muted/20">
                                    <h3 className="text-sm font-medium">New Driver Details</h3>
                                    <div className="space-y-2">
                                        <Input
                                            placeholder="Driver Full Name"
                                            value={driverName}
                                            onChange={(e) => setDriverName(e.target.value)}
                                            disabled={loading}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <PhoneNumberInput
                                            value={driverPhone}
                                            onChange={setDriverPhone}
                                            disabled={loading}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Input
                                            type="password"
                                            placeholder="4-Digit PIN (e.g. 1234)"
                                            maxLength={4}
                                            value={driverPin}
                                            onChange={(e) => setDriverPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                            disabled={loading}
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        className="w-full mt-2"
                                        variant="outline"
                                        onClick={addDriverToList}
                                        disabled={loading || !driverName || !driverPhone || driverPin.length < 4}
                                    >
                                        <Plus className="h-4 w-4 mr-1.5" /> Add Driver
                                    </Button>
                                </div>

                                {driversList.length > 0 && (
                                    <div className="space-y-2 pt-1">
                                        <Separator />
                                        <p className="text-xs text-muted-foreground font-medium pt-1">
                                            {driversList.length} driver{driversList.length > 1 ? 's' : ''} to create
                                        </p>
                                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                            {driversList.map((drv, idx) => (
                                                <div key={idx} className="flex items-center justify-between rounded-md border bg-muted/50 px-3 py-2">
                                                    <div className="flex flex-col min-w-0">
                                                        <span className="text-sm font-semibold truncate">{drv.name}</span>
                                                        <span className="text-xs text-muted-foreground">{drv.phone}</span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeDriverFromList(idx)}
                                                        aria-label={`Remove ${drv.name}`}
                                                        className="ml-2 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                                                        disabled={loading}
                                                    >
                                                        <X className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <form onSubmit={handleFinish} className="pt-3">
                                    <div className="flex gap-3">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="h-11"
                                            onClick={() => void handleFinish(undefined, { skipDrivers: true })}
                                            disabled={loading}
                                        >
                                            Skip for now
                                        </Button>
                                        <Button type="submit" className="flex-1 h-11" disabled={loading}>
                                            {loading
                                                ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Setting up…</>
                                                : <>Finish Setup</>
                                            }
                                        </Button>
                                    </div>
                                </form>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer hint */}
                <p className="mt-6 text-center text-xs text-muted-foreground">
                    As the creator, you&apos;ll be assigned the <span className="font-semibold text-foreground">Owner</span> role with full access.
                </p>
            </div>
        </div>
    );
}
