import { CircleAlert } from 'lucide-react';

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border-2 border-destructive bg-destructive-surface p-3 text-sm font-semibold text-destructive"
    >
      <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}
