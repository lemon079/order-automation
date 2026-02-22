import { redirect } from 'next/navigation';

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    // If users somehow hit a page in (root) that isn't mapped,
    // they should be redirected, but (root) acts as a generic layout.
    // Dashboard and everything else is inside (root)/org/[orgId]
    return (
        <div className="min-h-screen bg-background text-foreground">
            {children}
        </div>
    );
}
