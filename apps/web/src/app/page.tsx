import Link from 'next/link';
import { Button } from '@repo/ui';
import { Package } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { FEATURE_ITEMS, ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';
import { createClient } from '@repo/shared/supabase/server';

const c = content.landing;

export default async function LandingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let destination: string = ROUTES.signin;
  if (user) {
    const { data: orgMembers } = await supabase
      .from('organization_members')
      .select('organization_id')
      .eq('user_id', user.id);

    destination = ROUTES.onboarding;
    if (orgMembers && orgMembers.length > 0) {
      const { data: businesses } = await supabase
        .from('businesses')
        .select('id')
        .in(
          'organization_id',
          orgMembers.map((m) => m.organization_id),
        )
        .limit(1);
      if (businesses && businesses.length > 0) destination = ROUTES.businesses;
    }
  }

  const year = new Date().getFullYear();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href={ROUTES.home} className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Package className="size-4" aria-hidden />
            </span>
            <span>{content.app.name}</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href={`#${c.features.sectionId}`}
              className="hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline"
            >
              {c.nav.features}
            </Link>
            <ThemeToggle />
            <Button size="sm" asChild>
              <Link href={destination}>{user ? 'Open workspace' : c.nav.cta}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b py-20 md:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl md:text-6xl">
                {c.hero.title} {c.hero.titleHighlight}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                {c.hero.subtitle}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button size="lg" className="h-11 px-6 text-base" asChild>
                  <Link href={destination}>{user ? 'Open workspace' : c.hero.primaryCta}</Link>
                </Button>
                <Button size="lg" variant="outline" className="h-11 px-6 text-base" asChild>
                  <Link href={`#${c.features.sectionId}`}>{c.hero.secondaryCta}</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section id={c.features.sectionId} className="py-16 md:py-20">
          <div className="mx-auto max-w-6xl px-6">
            <div className="grid gap-10 border-t pt-10 md:grid-cols-3 md:gap-8">
              {FEATURE_ITEMS.map((f) => {
                const item = c.features.items[f.key as keyof typeof c.features.items];
                return (
                  <div key={f.key} className="space-y-2.5">
                    <div className="inline-flex size-9 items-center justify-center rounded-md border bg-card text-primary">
                      <f.icon className="size-4" aria-hidden />
                    </div>
                    <h2 className="text-base font-semibold text-foreground">{item.title}</h2>
                    <p className="text-sm leading-relaxed text-muted-foreground">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Package className="size-4" aria-hidden />
            <span>{c.footer.brand}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            © {year} {c.footer.copyright}
          </p>
          <div className="flex gap-5 text-sm text-muted-foreground">
            <Link href={`#${c.features.sectionId}`} className="hover:text-foreground">
              {c.nav.features}
            </Link>
            <Link href={destination} className="hover:text-foreground">
              {user ? 'Open workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
