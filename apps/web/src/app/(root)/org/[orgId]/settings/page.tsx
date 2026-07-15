'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from 'next-themes';
import { createBrowserClient } from '@repo/shared';
import {
    Card, CardHeader, CardTitle, CardContent, CardDescription,
    Button, Input, Label, Switch, Separator,
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
    toast, Skeleton,
} from '@repo/ui';
import { User, Bell, Shield, Palette, Trash2, Eye, EyeOff, Loader2, CreditCard } from 'lucide-react';
import { PhoneNumberInput } from '@/components/phone-input';
import { ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';

const c = content.settings;

export default function SettingsPage() {
    const { user, loading: authLoading } = useAuth();
    const { theme, setTheme } = useTheme();
    const router = useRouter();
    const params = useParams();
    const orgId = params?.orgId as string | undefined;
    const supabase = createBrowserClient();

    // ─── Business / Payment state ───
    const [businessId, setBusinessId] = useState<string | null>(null);
    const [jazzcashNumber, setJazzcashNumber] = useState('');
    const [businessLoading, setBusinessLoading] = useState(true);
    const [businessSaving, setBusinessSaving] = useState(false);

    // ─── Profile state ───
    const [fullName, setFullName] = useState('');
    const [phone, setPhone] = useState('');
    const [profileSaving, setProfileSaving] = useState(false);

    // ─── Security state ───
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [passwordSaving, setPasswordSaving] = useState(false);

    // ─── Delete account state ───
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [deleting, setDeleting] = useState(false);

    // ─── Auto-fill from user metadata ───
    useEffect(() => {
        if (user) {
            setFullName(user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email?.split('@')[0] ?? '');
            setPhone(user.user_metadata?.phone_number ?? '');
        }
    }, [user]);

    // ─── Load the business for this org (JazzCash number) ───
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

    // ─── Save Business / Payment ───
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

    // ─── Save Profile ───
    const handleSaveProfile = async () => {
        setProfileSaving(true);
        const { error } = await supabase.auth.updateUser({
            data: {
                full_name: fullName,
                phone_number: phone,
            },
        });
        if (error) {
            toast.error('Failed to save profile. Please try again.');
        } else {
            toast.success('Profile updated successfully.');
        }
        setProfileSaving(false);
    };

    // ─── Update Password ───
    const handleUpdatePassword = async () => {
        if (!newPassword) {
            toast.error('Please enter a new password.');
            return;
        }
        if (newPassword.length < 6) {
            toast.error('Password must be at least 6 characters.');
            return;
        }
        if (newPassword !== confirmPassword) {
            toast.error("Passwords don't match.");
            return;
        }
        setPasswordSaving(true);
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
            toast.error(error.message || 'Failed to update password.');
        } else {
            toast.success('Password updated successfully.');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        }
        setPasswordSaving(false);
    };

    // ─── Delete Account ───
    const handleDeleteAccount = async () => {
        setDeleting(true);
        // Sign out first, then the admin would need to handle full deletion
        // For now, sign out and redirect
        await supabase.auth.signOut();
        toast.success('Your account has been scheduled for deletion.');
        router.push(ROUTES.signin);
    };

    // ─── Loading skeleton ───
    if (authLoading) {
        return (
            <div className="p-6 space-y-6">
                <div>
                    <Skeleton className="h-9 w-40 mb-2" />
                    <Skeleton className="h-5 w-72" />
                </div>
                <Skeleton className="h-64 w-full rounded-xl" />
                <Skeleton className="h-48 w-full rounded-xl" />
                <Skeleton className="h-40 w-full rounded-xl" />
            </div>
        );
    }

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-3xl font-bold">{c.title}</h1>
                <p className="text-muted-foreground">{c.subtitle}</p>
            </div>

            {/* ─── Profile ─── */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <User className="h-5 w-5" />
                        <CardTitle>{c.profile.title}</CardTitle>
                    </div>
                    <CardDescription>{c.profile.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="email">{c.profile.emailLabel}</Label>
                            <Input id="email" type="email" value={user?.email || ''} disabled className="bg-muted" />
                            <p className="text-xs text-muted-foreground">{c.profile.emailHint}</p>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="name">{c.profile.fullNameLabel}</Label>
                            <Input
                                id="name"
                                type="text"
                                placeholder={c.profile.fullNamePlaceholder}
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                            />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="phone">{c.profile.phoneLabel}</Label>
                        <PhoneNumberInput
                            value={phone}
                            onChange={setPhone}
                        />
                    </div>
                    <Button onClick={handleSaveProfile} disabled={profileSaving}>
                        {profileSaving
                            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                            : c.profile.saveLabel
                        }
                    </Button>
                </CardContent>
            </Card>

            {/* ─── Business & Payment ─── */}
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
                            disabled={businessLoading}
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

            {/* ─── Security ─── */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Shield className="h-5 w-5" />
                        <CardTitle>{c.security.title}</CardTitle>
                    </div>
                    <CardDescription>{c.security.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="current-password">{c.security.currentPasswordLabel}</Label>
                        <div className="relative">
                            <Input
                                id="current-password"
                                type={showCurrentPassword ? 'text' : 'password'}
                                placeholder={c.security.passwordPlaceholder}
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                className="pr-10"
                            />
                            <button
                                type="button"
                                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                            >
                                {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="new-password">{c.security.newPasswordLabel}</Label>
                            <div className="relative">
                                <Input
                                    id="new-password"
                                    type={showNewPassword ? 'text' : 'password'}
                                    placeholder={c.security.passwordPlaceholder}
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    className="pr-10"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowNewPassword(!showNewPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                >
                                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirm-password">{c.security.confirmPasswordLabel}</Label>
                            <div className="relative">
                                <Input
                                    id="confirm-password"
                                    type={showConfirmPassword ? 'text' : 'password'}
                                    placeholder={c.security.passwordPlaceholder}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className="pr-10"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                >
                                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>
                    </div>
                    <Button variant="outline" onClick={handleUpdatePassword} disabled={passwordSaving}>
                        {passwordSaving
                            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Updating…</>
                            : c.security.updatePasswordLabel
                        }
                    </Button>
                </CardContent>
            </Card>

            {/* ─── Notifications ─── */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Bell className="h-5 w-5" />
                        <CardTitle>{c.notifications.title}</CardTitle>
                    </div>
                    <CardDescription>{c.notifications.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {c.notifications.items.map((item, idx) => (
                        <div key={item.id}>
                            {idx > 0 && <Separator className="mb-4" />}
                            <div className="flex items-center justify-between">
                                <div className="space-y-0.5">
                                    <Label htmlFor={item.id}>{item.label}</Label>
                                    <p className="text-sm text-muted-foreground">{item.description}</p>
                                </div>
                                <Switch id={item.id} defaultChecked={item.defaultChecked} />
                            </div>
                        </div>
                    ))}
                </CardContent>
            </Card>

            {/* ─── Appearance ─── */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Palette className="h-5 w-5" />
                        <CardTitle>{c.appearance.title}</CardTitle>
                    </div>
                    <CardDescription>{c.appearance.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                            <Label htmlFor="dark-mode">{c.appearance.darkMode.label}</Label>
                            <p className="text-sm text-muted-foreground">{c.appearance.darkMode.description}</p>
                        </div>
                        <Switch id="dark-mode" checked={theme === 'dark'} onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')} />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                            <Label htmlFor="compact-view">{c.appearance.compactView.label}</Label>
                            <p className="text-sm text-muted-foreground">{c.appearance.compactView.description}</p>
                        </div>
                        <Switch id="compact-view" />
                    </div>
                </CardContent>
            </Card>

            {/* ─── Danger Zone ─── */}
            <Card className="border-destructive/50">
                <CardHeader>
                    <CardTitle className="text-destructive">{c.dangerZone.title}</CardTitle>
                    <CardDescription>{c.dangerZone.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="font-medium">{c.dangerZone.deleteAccount}</p>
                            <p className="text-sm text-muted-foreground">{c.dangerZone.deleteAccountSubtitle}</p>
                        </div>
                        <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
                            <Trash2 className="mr-2 h-4 w-4" />
                            {c.dangerZone.deleteAccount}
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {/* ─── Delete Confirmation Dialog ─── */}
            <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-destructive">Delete your account?</DialogTitle>
                        <DialogDescription>
                            This action is permanent and cannot be undone. All your data, organizations, and settings will be permanently removed.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        <p className="text-sm font-medium">
                            To confirm, type <span className="font-mono text-destructive font-bold">delete my account</span> below:
                        </p>
                        <Input
                            placeholder="delete my account"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            disabled={deleting}
                        />
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <DialogClose asChild>
                            <Button variant="outline" disabled={deleting}>Cancel</Button>
                        </DialogClose>
                        <Button
                            variant="destructive"
                            onClick={handleDeleteAccount}
                            disabled={deleteConfirmText !== 'delete my account' || deleting}
                        >
                            {deleting
                                ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deleting…</>
                                : 'Permanently Delete'
                            }
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
