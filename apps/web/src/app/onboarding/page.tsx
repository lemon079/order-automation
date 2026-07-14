'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Package, ArrowRight, ArrowLeft, Loader2, Plus, X, Check } from 'lucide-react';
import { Button, Input, Separator, toast } from '@repo/ui';
import { createBrowserClient } from '@repo/shared';
import { createOrganization } from '@/app/actions/organizations';
import { ROUTES, ONBOARDING_STEPS } from '@/lib/constants';
import { ThemeToggle } from '@/components/theme-toggle';
import { PhoneNumberInput } from '@/components/phone-input';

export default function OnboardingPage() {
    const router = useRouter();
    const supabase = createBrowserClient();

    const [currentStep, setCurrentStep] = useState(1);
    const [loading, setLoading] = useState(false);

    // Form state
    const [phone, setPhone] = useState('');
    const [orgName, setOrgName] = useState('');
    const [inviteEmail, setInviteEmail] = useState('');
    const [invitees, setInvitees] = useState<string[]>([]);
    const [createdOrgId, setCreatedOrgId] = useState<string | null>(null);

    // --- Step 1: Contact Details ---
    const handleStep1 = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        const { error } = await supabase.auth.updateUser({ data: { phone_number: phone } });
        if (error) {
            toast.error('Could not save your details. Please try again.');
            setLoading(false);
            return;
        }
        setLoading(false);
        setCurrentStep(2);
    };

    // --- Step 2: Business Setup ---
    const handleStep2 = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!orgName.trim()) { toast.error('Please enter your business name.'); return; }
        setLoading(true);
        const result = await createOrganization(orgName.trim());
        if (result.status !== 200) {
            toast.error(result.message ?? 'Something went wrong. Please try again.');
            setLoading(false);
            return;
        }
        if (result.data?.orgId) setCreatedOrgId(result.data.orgId);
        setLoading(false);
        setCurrentStep(3);
    };

    // --- Step 3: Invite Team ---
    const addInvitee = () => {
        const email = inviteEmail.trim();
        if (!email.includes('@')) { toast.error('Please enter a valid email address.'); return; }
        if (invitees.includes(email)) { toast.error('That email is already in the list.'); return; }
        setInvitees(prev => [...prev, email]);
        setInviteEmail('');
    };

    const removeInvitee = (email: string) => {
        setInvitees(prev => prev.filter(e => e !== email));
    };

    const handleFinish = async (e?: React.FormEvent) => {
        e?.preventDefault();
        setLoading(true);
        // TODO: Implement actual invite sending via Supabase inviteUserByEmail
        toast.success('Business created! Welcome aboard 🎉');
        // Land on the org-scoped dashboard (the primary UI).
        router.push(createdOrgId ? ROUTES.dashboard(createdOrgId) : ROUTES.signin);
        router.refresh();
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

                    {/* ─── Step 1: Contact Details ─── */}
                    {currentStep === 1 && (
                        <>
                            <div className="space-y-1.5 mb-5">
                                <h1 className="text-xl font-semibold tracking-tight">Tell us about yourself</h1>
                                <p className="text-sm text-muted-foreground">We'll use this for notifications and account recovery.</p>
                            </div>
                            <Separator className="mb-5" />
                            <form onSubmit={handleStep1} className="space-y-5">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Phone Number</label>
                                    <PhoneNumberInput
                                        value={phone}
                                        onChange={setPhone}
                                        disabled={loading}
                                    />
                                </div>
                                <Button type="submit" className="w-full h-11" disabled={loading}>
                                    {loading
                                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                                        : <>Continue <ArrowRight className="ml-2 h-4 w-4" /></>
                                    }
                                </Button>
                                <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={() => setCurrentStep(2)} disabled={loading}>
                                    Skip for now
                                </Button>
                            </form>
                        </>
                    )}

                    {/* ─── Step 2: Business Setup ─── */}
                    {currentStep === 2 && (
                        <>
                            <div className="space-y-1.5 mb-5">
                                <h1 className="text-xl font-semibold tracking-tight">Set up your business</h1>
                                <p className="text-sm text-muted-foreground">Create your business on OrderAuto. Your team will see this name.</p>
                            </div>
                            <Separator className="mb-5" />
                            <form onSubmit={handleStep2} className="space-y-5">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Business Name</label>
                                    <Input
                                        placeholder="e.g. Acme Logistics, Swift Delivery Co."
                                        value={orgName}
                                        onChange={(e) => setOrgName(e.target.value)}
                                        disabled={loading}
                                        className="h-11"
                                        autoFocus
                                    />
                                </div>
                                <div className="flex gap-3">
                                    <Button type="button" variant="outline" className="h-11" onClick={() => setCurrentStep(1)} disabled={loading}>
                                        <ArrowLeft className="mr-2 h-4 w-4" /> Back
                                    </Button>
                                    <Button type="submit" className="flex-1 h-11" disabled={loading || !orgName.trim()}>
                                        {loading
                                            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating…</>
                                            : <>Continue <ArrowRight className="ml-2 h-4 w-4" /></>
                                        }
                                    </Button>
                                </div>
                            </form>
                        </>
                    )}

                    {/* ─── Step 3: Invite Team ─── */}
                    {currentStep === 3 && (
                        <>
                            <div className="space-y-1.5 mb-5">
                                <h1 className="text-xl font-semibold tracking-tight">Invite your team</h1>
                                <p className="text-sm text-muted-foreground">Add colleagues — you can always do this later from Settings.</p>
                            </div>
                            <Separator className="mb-5" />
                            <form onSubmit={handleFinish} className="space-y-5">
                                <div className="space-y-3">
                                    <label className="text-sm font-medium">Invite by Email</label>
                                    <div className="flex gap-2">
                                        <Input
                                            type="email"
                                            placeholder="colleague@company.com"
                                            value={inviteEmail}
                                            onChange={(e) => setInviteEmail(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addInvitee())}
                                            disabled={loading}
                                            className="h-11"
                                            autoFocus
                                        />
                                        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={addInvitee}>
                                            <Plus className="h-4 w-4" />
                                        </Button>
                                    </div>

                                    {invitees.length > 0 && (
                                        <div className="space-y-2 pt-1">
                                            <Separator />
                                            <p className="text-xs text-muted-foreground font-medium pt-1">{invitees.length} member{invitees.length > 1 ? 's' : ''} to invite</p>
                                            <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                                {invitees.map((email) => (
                                                    <div key={email} className="flex items-center justify-between rounded-md border bg-muted/50 px-3 py-2">
                                                        <span className="text-sm font-medium truncate">{email}</span>
                                                        <button type="button" onClick={() => removeInvitee(email)} className="ml-2 text-muted-foreground hover:text-destructive transition-colors shrink-0">
                                                            <X className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="flex gap-3">
                                    <Button type="button" variant="outline" className="h-11" onClick={() => setCurrentStep(2)} disabled={loading}>
                                        <ArrowLeft className="mr-2 h-4 w-4" /> Back
                                    </Button>
                                    <Button type="submit" className="flex-1 h-11" disabled={loading}>
                                        {loading
                                            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Setting up…</>
                                            : invitees.length > 0 ? <>Send Invites & Finish</> : <>Go to Dashboard</>
                                        }
                                    </Button>
                                </div>

                                {invitees.length === 0 && (
                                    <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={handleFinish} disabled={loading}>
                                        Skip and go to Dashboard
                                    </Button>
                                )}
                            </form>
                        </>
                    )}
                </div>

                {/* Footer hint */}
                <p className="mt-6 text-center text-xs text-muted-foreground">
                    As the creator, you'll be assigned the <span className="font-semibold text-foreground">Owner</span> role with full access.
                </p>
            </div>
        </div>
    );
}
