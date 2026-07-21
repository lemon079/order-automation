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
  const { data: { user } } = await supabase.auth.getUser();

  let destination: string = ROUTES.signin;
  if (user) {
    const { data: orgMember } = await supabase
      .from('organization_members')
      .select(`
          organization_id,
          organizations (
              businesses (
                  id
              )
          )
      `)
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle();

    const businesses = (orgMember?.organizations as unknown as { businesses?: { id: string }[] })?.businesses;
    const businessId = Array.isArray(businesses) && businesses.length > 0 ? businesses[0].id : 'pending';

    destination = orgMember?.organization_id
      ? ROUTES.dashboard(orgMember.organization_id, businessId)
      : ROUTES.onboarding;
  }

  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Navbar */}
      <header className="border-b sticky top-0 z-20 bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
        <div className="container mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-xl">
            <div className="bg-primary text-primary-foreground p-1.5 rounded-lg">
              <Package className="h-5 w-5" />
            </div>
            <span>{content.app.name}</span>
          </div>
          <nav className="hidden md:flex gap-6 text-sm font-medium">
            <Link href={`#${c.features.sectionId}`} className="hover:text-primary transition-colors">{c.nav.features}</Link>
            <Link href="/signin" className="hover:text-primary transition-colors">{c.nav.admin}</Link>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button size="sm" asChild>
              <Link href={destination}>{c.nav.cta}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-linear-to-b from-primary/5 to-background py-24 md:py-32">
          <div className="container mx-auto px-6 relative z-10">
            <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
              <div className="inline-block rounded-lg bg-muted px-3 py-1 text-sm font-medium text-primary">
                {c.hero.badge}
              </div>
              <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl lg:text-7xl bg-linear-to-r from-primary via-blue-600 to-secondary bg-clip-text text-transparent">
                {c.hero.title} <br className="hidden sm:inline" />
                {c.hero.titleHighlight}
              </h1>
              <p className="mt-6 max-w-2xl text-pretty text-muted-foreground md:text-xl">
                {c.hero.subtitle}
              </p>
              <div className="mt-10 flex w-full flex-col items-stretch justify-center gap-4 sm:w-auto sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  className="h-12 px-8 text-lg bg-linear-to-r from-primary to-blue-600 hover:from-primary/90 hover:to-blue-600/90 shadow-lg shadow-primary/25"
                  asChild
                >
                  <Link href={destination}>{c.hero.primaryCta}</Link>
                </Button>
                <Button size="lg" variant="outline" className="h-12 px-8 text-lg hover:bg-primary/5" asChild>
                  <Link href="/signin">{c.hero.secondaryCta}</Link>
                </Button>
              </div>
            </div>
          </div>

          {/* Abstract Background Elements */}
          <div className="absolute top-0 left-0 w-full h-full overflow-hidden -z-10 opacity-30 pointer-events-none">
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-primary/20 blur-[100px]" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-secondary/20 blur-[100px]" />
          </div>
        </section>

        {/* Features Grid */}
        <section id={c.features.sectionId} className="border-y bg-muted/30 py-20">
          <div className="container mx-auto px-6">
            <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-3">
              {FEATURE_ITEMS.map((f) => {
                const item = c.features.items[f.key as keyof typeof c.features.items];
                return (
                  <div
                    key={f.key}
                    className="flex flex-col items-center space-y-3 rounded-2xl border bg-background p-8 text-center shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div className="rounded-full bg-primary/10 p-3 text-primary">
                      <f.icon className="size-6" />
                    </div>
                    <h3 className="text-lg font-semibold">{item.title}</h3>
                    <p className="text-muted-foreground">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t bg-muted/20 py-10">
        <div className="container mx-auto flex flex-col items-center justify-between gap-6 px-6 text-center md:flex-row md:text-left">
          <div className="flex items-center gap-2 font-semibold">
            <Package className="h-5 w-5 text-muted-foreground" />
            <span className="text-muted-foreground">{c.footer.brand}</span>
          </div>
          <p className="order-last text-sm text-muted-foreground md:order-0">
            © {year} {c.footer.copyright}
          </p>
          <div className="flex gap-6 text-sm text-muted-foreground">
            {c.footer.links.map((link) => (
              <Link key={link.label} href={link.href} className="hover:text-foreground">{link.label}</Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
