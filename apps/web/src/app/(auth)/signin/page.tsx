'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createBrowserClient, signinSchema, type SigninFormData } from '@repo/shared';
import { Button, Input, toast } from '@repo/ui';
import { Package } from 'lucide-react';
import { ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';
import { friendlyError } from '@/lib/errors';

const c = content.auth.signin;
const app = content.app;

function GoogleIcon({ className }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
            <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z" />
        </svg>
    );
}

export default function SignInPage() {
    const [loading, setLoading] = useState(false);
    const router = useRouter();
    const supabase = createBrowserClient();

    const { register, handleSubmit, formState: { errors } } = useForm<SigninFormData>({
        resolver: zodResolver(signinSchema)
    });

    // Google OAuth. Supabase redirects back to /callback, which exchanges the
    // code for a session and forwards the user to onboarding or their dashboard,
    // so there's nothing to await here — the browser navigates away.
    const signInWithGoogle = async () => {
        setLoading(true);
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: `${window.location.origin}/callback` },
        });
        if (error) {
            toast.error(friendlyError(error.message));
            setLoading(false);
        }
    };

    const onSubmit = async (data: SigninFormData) => {
        setLoading(true);
        const { data: signInData, error } = await supabase.auth.signInWithPassword({ email: data.email, password: data.password });

        if (error) {
            if (error.message.includes('Email not confirmed')) {
                toast.error(c.toasts.emailNotConfirmed);
            } else if (error.message.includes('Invalid login credentials')) {
                toast.error("Incorrect email or password. If you originally signed up without a password, please use 'Forgot password'.");
            } else {
                toast.error(friendlyError(error.message));
            }
            setLoading(false);
        } else {
            toast.success(c.toasts.success);

            const { data: orgs } = signInData.user
                ? await supabase
                    .from('organization_members')
                    .select('organization_id')
                    .eq('user_id', signInData.user.id)
                : { data: null };

            // The picker decides which business to open — choosing one here
            // stranded everyone on whichever business was created first.
            let destination: string = ROUTES.onboarding;
            if (orgs && orgs.length > 0) {
                const { data: biz } = await supabase
                    .from('businesses')
                    .select('id')
                    .in('organization_id', orgs.map(o => o.organization_id))
                    .limit(1);
                if (biz && biz.length > 0) destination = ROUTES.businesses;
            }

            router.push(destination);
            router.refresh();
        }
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
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            onClick={signInWithGoogle}
                            disabled={loading}
                        >
                            <GoogleIcon className="mr-2 h-4 w-4" />
                            Continue with Google
                        </Button>

                        <div className="relative">
                            <div className="absolute inset-0 flex items-center">
                                <span className="w-full border-t" />
                            </div>
                            <div className="relative flex justify-center text-xs uppercase">
                                <span className="bg-background px-2 text-muted-foreground">or</span>
                            </div>
                        </div>

                        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{c.emailLabel}</label>
                                <Input type="email" placeholder={c.emailPlaceholder} {...register('email')} disabled={loading} />
                                {errors.email && <p className="text-[0.8rem] font-medium text-destructive">{errors.email.message}</p>}
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center">
                                    <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{c.passwordLabel}</label>
                                    <Link
                                        href={ROUTES.forgotPassword}
                                        className="ml-auto text-sm underline-offset-4 hover:underline text-muted-foreground hover:text-primary transition-colors"
                                    >
                                        Forgot password?
                                    </Link>
                                </div>
                                <Input type="password" placeholder={c.passwordPlaceholder} {...register('password')} disabled={loading} />
                                {errors.password && <p className="text-[0.8rem] font-medium text-destructive">{errors.password.message}</p>}
                            </div>

                            <Button type="submit" className="w-full" disabled={loading}>
                                {loading ? c.loadingLabel : c.submitLabel}
                            </Button>
                        </form>

                        <div className="text-center text-sm">
                            <span className="text-muted-foreground">{c.noAccount} </span>
                            <Link href={ROUTES.signup} className="underline underline-offset-4 font-medium hover:text-primary">
                                {c.signupLink}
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
