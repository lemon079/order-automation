'use client';

import { useState } from 'react';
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

export default function SignInPage() {
    const [loading, setLoading] = useState(false);
    const router = useRouter();
    const supabase = createBrowserClient();

    const { register, handleSubmit, formState: { errors } } = useForm<SigninFormData>({
        resolver: zodResolver(signinSchema)
    });

    const onSubmit = async (data: SigninFormData) => {
        setLoading(true);
        const { error } = await supabase.auth.signInWithPassword({ email: data.email, password: data.password });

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

            // Fetch user's organization members
            const { data: orgs } = await supabase
                .from('organization_members')
                .select('organization_id')
                .limit(1);

            // Dashboard routes are business-scoped, so resolve the business too —
            // a bare /org/{id}/dashboard does not exist and would 404.
            let destination: string = ROUTES.onboarding;
            if (orgs && orgs.length > 0) {
                const orgId = orgs[0].organization_id;
                const { data: biz } = await supabase
                    .from('businesses')
                    .select('id')
                    .eq('organization_id', orgId)
                    .limit(1)
                    .maybeSingle();
                if (biz?.id) destination = ROUTES.dashboard(orgId, biz.id);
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
                <img
                    src="/auth-image.webp"
                    alt="Warehouse Logistics"
                    className="absolute inset-0 h-full w-full object-cover"
                />
            </div>
        </div>
    );
}
