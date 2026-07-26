import React from 'react';

/** Small uppercase field label — readable in sunlight, never below 12px. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
      {children}
    </div>
  );
}
