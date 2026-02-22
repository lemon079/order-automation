'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createBrowserClient, resetPasswordSchema, type ResetPasswordFormData } from '@repo/shared';
import { Button, Input, toast } from '@repo/ui';
import { Package } from 'lucide-react';
import { ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';
import { friendlyError } from '@/lib/errors';

const c = content.auth.resetPassword;
const app = content.app;

export default function ResetPasswordPage() {
    const [loading, setLoading] = useState(false);
    // Track if the recovery code has been verified and session is active
    const [verifying, setVerifying] = useState(true);
    const router = useRouter();
    const supabase = createBrowserClient();

    const { register, handleSubmit, formState: { errors } } = useForm<ResetPasswordFormData>({
        resolver: zodResolver(resetPasswordSchema)
    });

    // Check if the user successfully clicked the link and has a session
    useEffect(() => {
        const checkSession = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) {
                // If they don't have a session, the link is invalid or expired
                toast.error("Invalid or expired password reset link. Please try again.");
                router.push(ROUTES.forgotPassword);
            } else {
                setVerifying(false);
            }
        };

        // Slight delay to allow Supabase to process the URL fragment on mount
        const timer = setTimeout(() => {
            checkSession();
        }, 500);

        return () => clearTimeout(timer);
    }, [router, supabase]);

    const onSubmit = async (data: ResetPasswordFormData) => {
        setLoading(true);
        // Because the user clicked a recovery link, they are now "logged in"
        // We can confidently update their user record password
        const { error } = await supabase.auth.updateUser({
            password: data.password
        });

        if (error) {
            toast.error(friendlyError(error.message));
            setLoading(false);
        } else {
            toast.success(c.toasts.success);
            // Sign them out so they can log back in with their new password cleanly
            // Or push them straight to the dashboard since they are theoretically auth'd
            router.push(ROUTES.dashboard);
            router.refresh();
        }
    };

    if (verifying) {
        return (
            <div className="light grid min-h-svh lg:grid-cols-2 bg-background text-foreground">
                <div className="flex flex-col gap-4 p-6 md:p-10 relative items-center justify-center">
                    <p className="text-muted-foreground animate-pulse">Verifying secure link...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="light grid min-h-svh lg:grid-cols-2 bg-background text-foreground">
            <div className="flex flex-col gap-4 p-6 md:p-10 relative">
                <div className="flex justify-center gap-2 md:justify-start">
                    <Link href="/" className="flex items-center gap-2 font-bold text-xl">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                            <Package className="h-5 w-5" />
                        </div>
                        {app.name}
                    </Link>
                </div>
                <div className="flex flex-1 items-center justify-center">
                    <div className="w-full max-w-sm space-y-6">
                        <div className="flex flex-col space-y-2 text-center md:text-left">
                            <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
                            <p className="text-sm text-muted-foreground">{c.subtitle}</p>
                        </div>
                        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{c.passwordLabel}</label>
                                <Input type="password" placeholder={c.passwordPlaceholder} {...register('password')} disabled={loading} autoFocus />
                                {errors.password && <p className="text-[0.8rem] font-medium text-destructive">{errors.password.message}</p>}
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{c.confirmPasswordLabel}</label>
                                <Input type="password" placeholder={c.passwordPlaceholder} {...register('confirmPassword')} disabled={loading} />
                                {errors.confirmPassword && <p className="text-[0.8rem] font-medium text-destructive">{errors.confirmPassword.message}</p>}
                            </div>

                            <Button type="submit" className="w-full" disabled={loading}>
                                {loading ? c.loadingLabel : c.submitLabel}
                            </Button>
                        </form>
                    </div>
                </div>
            </div>
            <div className="relative hidden bg-muted lg:block">
                <img
                    src="/auth-image.webp"
                    alt="Warehouse Logistics"
                    className="absolute inset-0 h-full w-full object-cover"
                />
            </div>
        </div>
    );
}
