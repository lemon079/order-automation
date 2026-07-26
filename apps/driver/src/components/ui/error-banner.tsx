import { CircleAlert } from 'lucide-react';

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive-surface p-3.5 text-sm font-semibold text-destructive shadow-sm animate-in fade-in slide-in-from-top-1 duration-300"
    >
      <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}
