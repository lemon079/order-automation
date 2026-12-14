import { useEffect, useState } from 'react';
import { Button } from '@repo/ui/components/button';
import { Input } from '@repo/ui/components/input';
import { PhoneNumberInput } from '@repo/ui/components/phone-input';
import { KeyRound, LoaderCircle, ArrowLeft, CircleCheckBig } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { ErrorBanner } from '@/components/ui/error-banner';
import { FieldLabel } from '@/components/ui/field-label';

/**
 * "I forgot my PIN": prove you own the driver's phone with a one-time code, then
 * choose a new PIN. No session is issued — the driver signs in again with the
 * PIN they just set.
 */
type Step = 'phone' | 'code' | 'done';
type Channel = 'sms' | 'whatsapp';
const RESEND_COOLDOWN_SECONDS = 60;

export function ResetPinScreen({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [channel, setChannel] = useState<Channel>('sms');
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const requestCode = async () => {
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/driver/auth/reset-pin/start', {
        method: 'POST',
        body: JSON.stringify({ phone_number: phone, channel }),
      });
      // Deliberately non-committal: the server will not say whether the number
      // is registered, so neither do we.
      setNotice(res.message);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStep('code');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not send the code');
    } finally {
      setSubmitting(false);
    }
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestCode();
  };

  const confirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pin !== confirmPin) {
      setError('The two PINs do not match');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest<{ message: string }>('/api/driver/auth/reset-pin/confirm', {
        method: 'POST',
        body: JSON.stringify({ phone_number: phone, code, new_pin: pin }),
      });
      setStep('done');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not reset your PIN');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col justify-center overflow-hidden bg-background px-5 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-primary/15 to-transparent"
      />

      <div className="relative mx-auto w-full max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="mb-7 flex flex-col items-center gap-3.5">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary/75 shadow-lg shadow-primary/25">
            {step === 'done' ? (
              <CircleCheckBig className="size-8 text-primary-foreground" aria-hidden />
            ) : (
              <KeyRound className="size-8 text-primary-foreground" aria-hidden />
            )}
          </div>
          <div className="flex flex-col items-center gap-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {step === 'done' ? 'PIN Updated' : 'Reset PIN'}
            </h1>
            <p className="text-center text-sm font-medium text-muted-foreground">
              {step === 'phone' && 'We will text a code to your number'}
              {step === 'code' && 'Enter the code and choose a new PIN'}
              {step === 'done' && 'Sign in with your new PIN'}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-5 rounded-3xl border border-border/70 bg-card p-6 shadow-xl shadow-foreground/5">
          {error && <ErrorBanner message={error} />}

          {step === 'phone' && (
            <form onSubmit={sendCode} className="flex flex-col gap-5">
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
                <FieldLabel>Delivery Method</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  {(['sms', 'whatsapp'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={submitting}
                      onClick={() => setChannel(option)}
                      className={`h-11 rounded-xl border text-sm font-semibold transition ${
                        channel === option
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-input bg-card text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {option === 'sms' ? 'SMS' : 'WhatsApp'}
                    </button>
                  ))}
                </div>
              </div>
              <Button
                type="submit"
                disabled={submitting || !phone}
                className="h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition hover:bg-primary/90 active:scale-[0.98] disabled:opacity-60"
              >
                {submitting ? (
                  <><LoaderCircle className="size-5 animate-spin" aria-hidden /> Sending…</>
                ) : 'Send Code'}
              </Button>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={confirmReset} className="flex flex-col gap-5">
              {notice && (
                <p className="rounded-xl bg-muted px-3 py-2.5 text-sm font-medium text-muted-foreground">
                  {notice}
                </p>
              )}
              <div className="flex flex-col gap-2">
                <FieldLabel>6-Digit Code</FieldLabel>
                <Input
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="······"
                  value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  className="h-14 rounded-xl border border-input bg-card text-center font-mono text-2xl tracking-[0.4em] text-foreground transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
                />
              </div>
              <div className="flex flex-col gap-2">
                <FieldLabel>New 4-Digit PIN</FieldLabel>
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
              <div className="flex flex-col gap-2">
                <FieldLabel>Confirm New PIN</FieldLabel>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="••••"
                  value={confirmPin}
                  onChange={e => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  required
                  className="h-14 rounded-xl border border-input bg-card text-center font-mono text-2xl tracking-[0.6em] text-foreground transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
                />
              </div>
              <Button
                type="submit"
                disabled={submitting || code.length < 6 || pin.length < 4 || confirmPin.length < 4}
                className="h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition hover:bg-primary/90 active:scale-[0.98] disabled:opacity-60"
              >
                {submitting ? (
                  <><LoaderCircle className="size-5 animate-spin" aria-hidden /> Saving…</>
                ) : 'Set New PIN'}
              </Button>
              <div className="flex items-center justify-between gap-2 text-sm">
                <button
                  type="button"
                  disabled={submitting || cooldown > 0}
                  onClick={requestCode}
                  className="font-semibold text-primary underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                </button>
                <button
                  type="button"
                  onClick={() => { setStep('phone'); setCode(''); setError(''); }}
                  className="font-semibold text-muted-foreground underline-offset-4 hover:underline"
                >
                  Use a different number
                </button>
              </div>
            </form>
          )}

          {step === 'done' && (
            <Button
              onClick={onBack}
              className="h-14 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition hover:bg-primary/90 active:scale-[0.98]"
            >
              Back to Login
            </Button>
          )}
        </div>

        {step !== 'done' && (
          <button
            type="button"
            onClick={onBack}
            className="mx-auto mt-5 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground underline-offset-4 hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back to login
          </button>
        )}
      </div>
    </div>
  );
}
