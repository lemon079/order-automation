import { useState } from 'react';
import { Button, Input, PhoneNumberInput } from '@repo/ui';
import { Truck, LoaderCircle } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { saveToken, saveDriverData, DriverData } from '@/lib/token';
import { ErrorBanner } from '@/components/ui/error-banner';
import { FieldLabel } from '@/components/ui/field-label';

export function LoginScreen({ onLogin }: { onLogin: (token: string, driver: DriverData) => void }) {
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
    <div className="flex min-h-dvh flex-col justify-center bg-card px-5 py-8">
      <div className="mb-8 flex flex-col items-center gap-3">
        <div className="flex size-16 items-center justify-center rounded-2xl bg-foreground">
          <Truck className="size-9 text-white" aria-hidden />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">Driver Sign In</h1>
        <p className="text-center text-sm font-medium text-muted-foreground">
          Enter your phone number and PIN to start deliveries
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {error && <ErrorBanner message={error} />}

        <div className="flex flex-col gap-2">
          <FieldLabel>Phone number</FieldLabel>
          <PhoneNumberInput
            value={phone}
            onChange={setPhone}
            disabled={submitting}
            className="h-14 border-2 border-input bg-card text-lg font-semibold text-foreground"
          />
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel>4-digit PIN</FieldLabel>
          <Input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="••••"
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            required
            className="h-14 border-2 border-input bg-card text-center font-mono text-2xl tracking-[0.6em] text-foreground"
          />
        </div>

        <Button
          type="submit"
          disabled={submitting || pin.length < 4}
          className="mt-2 h-14 w-full bg-foreground text-base font-bold text-white hover:bg-foreground/90"
        >
          {submitting ? (
            <>
              <LoaderCircle className="size-5 animate-spin" aria-hidden /> Signing in…
            </>
          ) : 'Sign In'}
        </Button>
      </form>
    </div>
  );
}
