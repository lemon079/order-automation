'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createBrowserClient, signupSchema, type SignupFormData } from '@repo/shared';
import { Button, Input, toast } from '@repo/ui';
import { Package } from 'lucide-react';
import { ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';
import { friendlyError } from '@/lib/errors';

const c = content.auth.signup;
const app = content.app;

export default function SignUpPage() {
    const [loading, setLoading] = useState(false);
    const [confirmationSent, setConfirmationSent] = useState(false);
    const router = useRouter();
    const supabase = createBrowserClient();

    const { register, handleSubmit, formState: { errors } } = useForm<SignupFormData>({
        resolver: zodResolver(signupSchema)
    });

    const onSubmit = async (data: SignupFormData) => {
        setLoading(true);
        const { data: signUpData, error } = await supabase.auth.signUp({
            email: data.email,
            password: data.password,
            options: { emailRedirectTo: `${window.location.origin}/callback` },
        });

        if (error) {
            if (error.message.includes('User already registered')) {
                toast.error("This email is already in use. Try signing in, or use 'Forgot password' if you previously signed up with a Magic Link or Google.");
            } else {
                toast.error(friendlyError(error.message));
            }
        } else if (signUpData.session) {
            router.push(ROUTES.onboarding);
        } else {
            setConfirmationSent(true);
            toast.success('Check your email to confirm your account before signing in.');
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
                        {confirmationSent ? (
                            <div className="space-y-4 pt-2">
                                <div className="rounded-md bg-green-500/15 p-4 border border-green-200 dark:border-green-800">
                                    <p className="text-sm text-green-700 dark:text-green-400 font-medium">
                                        We sent a confirmation link to your email address. Please verify your email to finish creating your account.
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
                                    <Input type="email" placeholder={c.emailPlaceholder} {...register('email')} disabled={loading} />
                                    {errors.email && <p className="text-[0.8rem] font-medium text-destructive">{errors.email.message}</p>}
                                </div>

                                <div className="space-y-2">
                                    <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{c.passwordLabel}</label>
                                    <Input type="password" placeholder={c.passwordPlaceholder} {...register('password')} disabled={loading} />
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
                        )}

                        <div className="text-center text-sm">
                            <span className="text-muted-foreground">{c.hasAccount} </span>
                            <Link href={ROUTES.signin} className="underline underline-offset-4 font-medium hover:text-primary">
                                {c.signinLink}
                            </Link>
                        </div>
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
