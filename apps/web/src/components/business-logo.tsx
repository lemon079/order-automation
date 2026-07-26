'use client';

import { useState } from 'react';

export function businessInitials(name: string) {
    return (
        name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((word) => word[0])
            .join('')
            .toUpperCase() || '?'
    );
}

/**
 * A business's logo, falling back to its initials. Most businesses never upload
 * one, and a broken-image icon reads as an error — the initials tile is the
 * normal state, not a placeholder for a failure.
 */
export function BusinessLogo({
    name,
    logoUrl,
    className = 'size-10',
    textClassName = 'text-sm',
}: {
    name: string;
    logoUrl?: string | null;
    className?: string;
    textClassName?: string;
}) {
    // Which URL failed, rather than a bare flag: a replaced logo arrives as the
    // same path with a new ?v= stamp, and a flag would keep hiding it.
    const [failedUrl, setFailedUrl] = useState<string | null>(null);

    if (logoUrl && failedUrl !== logoUrl) {
        return (
            // Logos live on Supabase Storage and are downscaled to 512px on
            // upload, so next/image would optimise an already-tiny asset.
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={logoUrl}
                alt={`${name} logo`}
                onError={() => setFailedUrl(logoUrl)}
                className={`shrink-0 rounded-lg border bg-background object-cover ${className}`}
            />
        );
    }

    return (
        <div
            aria-hidden
            className={`flex shrink-0 items-center justify-center rounded-lg bg-primary/10 font-semibold text-primary ${textClassName} ${className}`}
        >
            {businessInitials(name)}
        </div>
    );
}
