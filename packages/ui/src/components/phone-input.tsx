'use client';

import * as React from 'react';
import PhoneInput from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import { Input } from './input';
import { cn } from '../lib/utils';

// Custom input that forwards ref to Shadcn's Input component
const ShadcnPhoneInput = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
    (props, ref) => (
        <Input
            {...props}
            ref={ref}
            className={cn('h-full rounded-l-none border-l-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-ring', props.className)}
        />
    )
);
ShadcnPhoneInput.displayName = 'ShadcnPhoneInput';

interface PhoneNumberInputProps {
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    placeholder?: string;
    className?: string;
    defaultCountry?: 'PK' | 'US' | 'GB' | 'AE' | 'SA';
}

export function PhoneNumberInput({
    value,
    onChange,
    disabled = false,
    placeholder = '+92 300 1234567',
    className,
    defaultCountry = 'PK',
}: PhoneNumberInputProps) {
    return (
        <div className={cn('phone-input-wrapper h-9', className)}>
            <PhoneInput
                international
                countryCallingCodeEditable={false}
                defaultCountry={defaultCountry}
                value={value || undefined}
                onChange={(val) => onChange(val ?? '')}
                disabled={disabled}
                placeholder={placeholder}
                className="h-full"
                inputComponent={ShadcnPhoneInput}
            />
        </div>
    );
}
