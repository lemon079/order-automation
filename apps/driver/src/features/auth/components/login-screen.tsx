import { useState } from 'react';
import { Button } from '@repo/ui/components/button';
import { Input } from '@repo/ui/components/input';
import { PhoneNumberInput } from '@repo/ui/components/phone-input';
import { Truck, LoaderCircle } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { saveToken, saveDriverData, DriverData } from '@/lib/token';
import { ErrorBanner } from '@/components/ui/error-banner';
import { FieldLabel } from '@/components/ui/field-label';

export function LoginScreen({
  onLogin,
  onForgotPin,
  sessionMessage,
}: {
  onLogin: (token: string, driver: DriverData) => void;
  onForgotPin: () => void;
  sessionMessage?: string | null;
}) {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const data = await apiRequest<{ token: string; driver: DriverData }>(
        '/api/driver/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ phone_number: phone, pin }),
        },
      );

      await saveToken(data.token);
      await saveDriverData(data.driver);
      onLogin(data.token, data.driver);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-background px-5 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-7 flex flex-col items-center gap-3">
          <div className="flex size-14 items-center justify-center rounded-xl bg-primary">
            <Truck className="size-7 text-primary-foreground" aria-hidden />
          </div>
          <div className="flex flex-col items-center gap-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Driver Login</h1>
            <p className="text-center text-sm text-muted-foreground">
              Enter your phone number and PIN
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          {(error || sessionMessage) && <ErrorBanner message={error || sessionMessage || ''} />}

          <div className="flex flex-col gap-2">
            <FieldLabel>Phone Number</FieldLabel>
            <PhoneNumberInput
              value={phone}
              onChange={setPhone}
              disabled={submitting}
              className="h-14 rounded-xl border border-input bg-card text-lg font-semibold text-foreground transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25"
            />
          </div>

          <div className="flex flex-col gap-2">
            <FieldLabel>4-Digit PIN</FieldLabel>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              value={pin}
              onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              required
              className="h-14 rounded-xl border border-input bg-card text-center font-mono text-2xl tracking-[0.6em] text-foreground transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
            />
          </div>

          <Button
            type="submit"
            disabled={submitting || pin.length < 4}
            className="mt-1 h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.98] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <LoaderCircle className="size-5 animate-spin" aria-hidden /> Logging in…
              </>
            ) : 'Log In'}
          </Button>

          <button
            type="button"
            onClick={onForgotPin}
            className="mx-auto text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            Forgot your PIN?
          </button>
        </form>
      </div>
    </div>
  );
}
