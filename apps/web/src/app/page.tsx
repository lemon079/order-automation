import Link from 'next/link';
import { Button } from '@repo/ui';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@repo/ui';
import { ArrowRight, Package } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { PORTAL_ITEMS, FEATURE_ITEMS, ROUTES } from '@/lib/constants';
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
            <Link href={`#${c.portals.sectionId}`} className="hover:text-primary transition-colors">{c.nav.portals}</Link>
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
        <section className="relative py-20 md:py-32 overflow-hidden bg-linear-to-b from-primary/5 to-background">
          <div className="container px-4 md:px-6 relative z-10">
            <div className="flex flex-col items-center space-y-6 text-center">
              <div className="inline-block rounded-lg bg-muted px-3 py-1 text-sm text-primary font-medium">
                {c.hero.badge}
              </div>
              <h1 className="text-4xl font-extrabold tracking-tighter sm:text-5xl md:text-6xl lg:text-7xl bg-linear-to-r from-primary via-blue-600 to-secondary bg-clip-text text-transparent">
                {c.hero.title} <br className="hidden sm:inline" />
                {c.hero.titleHighlight}
              </h1>
              <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl">
                {c.hero.subtitle}
              </p>
              <div className="flex gap-4 pt-4">
                <Button size="lg" className="h-12 px-8 text-lg bg-linear-to-r from-primary to-blue-600 hover:from-primary/90 hover:to-blue-600/90 shadow-lg shadow-primary/25" asChild>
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
        <section id={c.features.sectionId} className="py-16 bg-muted/30 border-y">
          <div className="container mx-auto px-6">
            <div className="grid md:grid-cols-3 gap-8">
              {FEATURE_ITEMS.map((f) => {
                const item = c.features.items[f.key as keyof typeof c.features.items];
                return (
                  <div key={f.key} className="flex flex-col items-center text-center space-y-3 p-6 rounded-2xl bg-background border shadow-sm hover:shadow-md transition-shadow">
                    <div className="p-3 rounded-full bg-primary/10 text-primary">
                      <f.icon className="size-6" />
                    </div>
                    <h3 className="font-semibold text-lg">{item.title}</h3>
                    <p className="text-muted-foreground">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Roles Section - Bento Grid */}
        <section id={c.portals.sectionId} className="py-20 container mx-auto px-6">
          <div className="text-center mb-12 space-y-2">
            <h2 className="text-3xl font-bold tracking-tight">{c.portals.title}</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">{c.portals.subtitle}</p>
          </div>

          {/* Bento Grid Layout */}
          <div className="grid grid-cols-1 md:grid-cols-6 gap-4 max-w-7xl mx-auto">
            {/* Sales — Large (col-span-3, row-span-2) */}
            {(() => {
              const portal = PORTAL_ITEMS[0];
              const info = c.portals.items[portal.key as keyof typeof c.portals.items];
              const Icon = portal.icon;
              return (
                <Link href={portal.href} className="group md:col-span-3 md:row-span-2">
                  <Card className={`h-full min-h-[280px] transition-all duration-300 hover:shadow-xl hover:shadow-primary/10 hover:scale-[1.02] border-muted overflow-hidden relative ${portal.gradient}`}>
                    <div className={`absolute top-0 left-0 w-2 h-full opacity-70 ${portal.accent}`} />
                    <CardHeader className="pb-4">
                      <div className={`mb-4 p-4 rounded-2xl w-fit group-hover:scale-110 transition-transform ${portal.color}`}>
                        <Icon className="size-10" />
                      </div>
                      <CardTitle className="text-2xl group-hover:text-primary transition-colors">{info.title}</CardTitle>
                      <CardDescription className="text-base">{info.description}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center text-sm font-medium text-primary opacity-0 group-hover:opacity-100 transition-all duration-300 transform -translate-x-2 group-hover:translate-x-0">
                        {c.portals.enterLabel} <ArrowRight className="ml-2 size-4" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })()}

            {/* Warehouse — col-span-3 */}
            {(() => {
              const portal = PORTAL_ITEMS[1];
              const info = c.portals.items[portal.key as keyof typeof c.portals.items];
              const Icon = portal.icon;
              return (
                <Link href={portal.href} className="group md:col-span-3">
                  <Card className={`h-full min-h-[135px] transition-all duration-300 hover:shadow-xl hover:shadow-primary/10 hover:scale-[1.02] border-muted overflow-hidden relative ${portal.gradient}`}>
                    <div className={`absolute top-0 left-0 w-2 h-full opacity-70 ${portal.accent}`} />
                    <CardHeader>
                      <div className="flex items-center gap-3">
                        <div className={`p-3 rounded-xl group-hover:scale-110 transition-transform ${portal.color}`}>
                          <Icon className="size-6" />
                        </div>
                        <div>
                          <CardTitle className="text-lg group-hover:text-primary transition-colors">{info.title}</CardTitle>
                          <CardDescription className="text-sm">{info.description}</CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                  </Card>
                </Link>
              );
            })()}

            {/* Dispatch, Driver, Admin — col-span-2 each */}
            {PORTAL_ITEMS.slice(2).map((portal) => {
              const info = c.portals.items[portal.key as keyof typeof c.portals.items];
              const Icon = portal.icon;
              return (
                <Link key={portal.key} href={portal.href} className="group md:col-span-2">
                  <Card className={`h-full min-h-[135px] transition-all duration-300 hover:shadow-xl hover:shadow-primary/10 hover:scale-[1.02] border-muted overflow-hidden relative ${portal.gradient}`}>
                    <div className={`absolute top-0 left-0 w-2 h-full opacity-70 ${portal.accent}`} />
                    <CardHeader>
                      <div className={`mb-2 p-3 rounded-xl w-fit group-hover:scale-110 transition-transform ${portal.color}`}>
                        <Icon className="size-6" />
                      </div>
                      <CardTitle className="text-lg group-hover:text-primary transition-colors">{info.title}</CardTitle>
                      <CardDescription className="text-sm">{info.description}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t py-12 bg-muted/20">
        <div className="container mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-2 font-semibold">
            <Package className="h-5 w-5 text-muted-foreground" />
            <span className="text-muted-foreground">{c.footer.brand}</span>
          </div>
          <p className="text-sm text-muted-foreground">{c.footer.copyright}</p>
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
