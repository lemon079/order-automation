'use client';

import { useState } from 'react';
import { createBrowserClient } from '@repo/shared';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast, PhoneNumberInput } from '@repo/ui';
import { User as UserIcon, Loader2 } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { useAuth } from '@/contexts/auth-context';

interface ProfileContent {
    title: string;
    description: string;
    emailLabel: string;
    emailHint: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    phoneLabel: string;
    saveLabel: string;
}

export function ProfileSettings({ content }: { content: ProfileContent }) {
    const { user } = useAuth();
    return (
        <ProfileSettingsForm
            key={user?.id ?? 'anonymous'}
            user={user}
            content={content}
        />
    );
}

function ProfileSettingsForm({
    user,
    content,
}: {
    user: User | null;
    content: ProfileContent;
}) {
    const supabase = createBrowserClient();

    const [fullName, setFullName] = useState(
        () =>
            (user?.user_metadata?.full_name as string | undefined) ??
            (user?.user_metadata?.name as string | undefined) ??
            user?.email?.split('@')[0] ??
            '',
    );
    const [phone, setPhone] = useState(
        () => (user?.user_metadata?.phone_number as string | undefined) ?? '',
    );
    const [profileSaving, setProfileSaving] = useState(false);

    const handleSaveProfile = async () => {
        setProfileSaving(true);
        try {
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
        } catch {
            toast.error('Failed to save profile. Please try again.');
        } finally {
            setProfileSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <UserIcon className="h-5 w-5" />
                    <CardTitle>{content.title}</CardTitle>
                </div>
                <CardDescription>{content.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="email">{content.emailLabel}</Label>
                        <Input id="email" type="email" value={user?.email || ''} disabled className="bg-muted" />
                        <p className="text-xs text-muted-foreground">{content.emailHint}</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="name">{content.fullNameLabel}</Label>
                        <Input
                            id="name"
                            type="text"
                            placeholder={content.fullNamePlaceholder}
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                        />
                    </div>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="phone">{content.phoneLabel}</Label>
                    <PhoneNumberInput
                        value={phone}
                        onChange={setPhone}
                    />
                </div>
                <Button onClick={handleSaveProfile} disabled={profileSaving}>
                    {profileSaving
                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
                        : content.saveLabel
                    }
                </Button>
            </CardContent>
        </Card>
    );
}
