'use client';

import { useState, useEffect } from 'react';
import { createBrowserClient } from '@repo/shared';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Input, Button, toast, PhoneNumberInput } from '@repo/ui';
import { User, Loader2 } from 'lucide-react';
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
    const supabase = createBrowserClient();

    const [fullName, setFullName] = useState('');
    const [phone, setPhone] = useState('');
    const [profileSaving, setProfileSaving] = useState(false);


    useEffect(() => {
        if (user) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setFullName(user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email?.split('@')[0] ?? '');
            setPhone(user.user_metadata?.phone_number ?? '');
        }
    }, [user]);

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

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <User className="h-5 w-5" />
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
