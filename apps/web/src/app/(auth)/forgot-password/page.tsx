'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createBrowserClient, forgotPasswordSchema, type ForgotPasswordFormData } from '@repo/shared';
import { Button, Input, toast } from '@repo/ui';
import { Package, ArrowLeft } from 'lucide-react';
import { ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';
import { friendlyError } from '@/lib/errors';

const c = content.auth.forgotPassword;
const app = content.app;

export default function ForgotPasswordPage() {
    const [loading, setLoading] = useState(false);
    const [isSubmitted, setIsSubmitted] = useState(false);
    const supabase = createBrowserClient();

    const { register, handleSubmit, formState: { errors } } = useForm<ForgotPasswordFormData>({
        resolver: zodResolver(forgotPasswordSchema)
    });

    const onSubmit = async (data: ForgotPasswordFormData) => {
        setLoading(true);
        const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
            redirectTo: `${window.location.origin}/callback?next=${ROUTES.resetPassword}`,
        });

        if (error) {
            toast.error(friendlyError(error.message));
        } else {
            setIsSubmitted(true);
            toast.success(c.toasts.success);
        }
        setLoading(false);
    };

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

                        {isSubmitted ? (
                            <div className="space-y-4 pt-4">
                                <div className="rounded-md bg-green-500/15 p-4 border border-green-200 dark:border-green-800">
                                    <p className="text-sm text-green-700 dark:text-green-400 font-medium">
                                        We sent a password reset link to your email address. Please check your inbox (and spam folder) to continue.
                                    </p>
                                </div>
                                <Link href={ROUTES.signin} className="flex justify-center w-full">
                                    <Button variant="outline" className="w-full">
                                        Return to Sign In
                                    </Button>
                                </Link>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{c.emailLabel}</label>
                                    <Input type="email" placeholder={c.emailPlaceholder} {...register('email')} disabled={loading} autoFocus />
                                    {errors.email && <p className="text-[0.8rem] font-medium text-destructive">{errors.email.message}</p>}
                                </div>

                                <Button type="submit" className="w-full" disabled={loading}>
                                    {loading ? c.loadingLabel : c.submitLabel}
                                </Button>

                                <div className="text-center text-sm pt-4">
                                    <Link href={ROUTES.signin} className="flex items-center justify-center text-muted-foreground hover:text-primary transition-colors font-medium">
                                        <ArrowLeft className="mr-2 h-4 w-4" />
                                        {c.backLink}
                                    </Link>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            </div>
            <div className="relative hidden bg-muted lg:block">
                <Image
                    src="/auth-image.webp"
                    alt="Warehouse Logistics"
                    fill
                    sizes="50vw"
                    className="object-cover"
                    priority
                />
            </div>
        </div>
    );
}
