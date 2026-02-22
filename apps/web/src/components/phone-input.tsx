'use client';

import PhoneInput from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import { cn } from '@repo/ui';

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
    placeholder = '+1 (555) 000-0000',
    className,
    defaultCountry = 'PK',
}: PhoneNumberInputProps) {
    return (
        <div className={cn('phone-input-wrapper', className)}>
            <PhoneInput
                international
                countryCallingCodeEditable={false}
                defaultCountry={defaultCountry}
                value={value || undefined}
                onChange={(val) => onChange(val ?? '')}
                disabled={disabled}
                placeholder={placeholder}
            />
        </div>
    );
}
