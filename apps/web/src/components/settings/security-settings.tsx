'use client';

import { useState } from 'react';
import { createBrowserClient } from '@repo/shared';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast } from '@repo/ui';
import { Shield, Eye, EyeOff, Loader2 } from 'lucide-react';

interface SecurityContent {
    title: string;
    description: string;
    currentPasswordLabel: string;
    newPasswordLabel: string;
    confirmPasswordLabel: string;
    updatePasswordLabel: string;
    passwordPlaceholder: string;
}

export function SecuritySettings({ content }: { content: SecurityContent }) {
    const supabase = createBrowserClient();
    
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    
    const [passwordSaving, setPasswordSaving] = useState(false);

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

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <Shield className="h-5 w-5" />
                    <CardTitle>{content.title}</CardTitle>
                </div>
                <CardDescription>{content.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="current-password">{content.currentPasswordLabel}</Label>
                    <div className="relative">
                        <Input
                            id="current-password"
                            type={showCurrentPassword ? 'text' : 'password'}
                            placeholder={content.passwordPlaceholder}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            disabled={passwordSaving}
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
                        <Label htmlFor="new-password">{content.newPasswordLabel}</Label>
                        <div className="relative">
                            <Input
                                id="new-password"
                                type={showNewPassword ? 'text' : 'password'}
                                placeholder={content.passwordPlaceholder}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                disabled={passwordSaving}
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
                        <Label htmlFor="confirm-password">{content.confirmPasswordLabel}</Label>
                        <div className="relative">
                            <Input
                                id="confirm-password"
                                type={showConfirmPassword ? 'text' : 'password'}
                                placeholder={content.passwordPlaceholder}
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                disabled={passwordSaving}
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
                        : content.updatePasswordLabel
                    }
                </Button>
            </CardContent>
        </Card>
    );
}
