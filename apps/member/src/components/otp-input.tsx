"use client";

import { useState } from "react";

// Kode 6 digit dalam kotak terpisah. Di baliknya tetap satu <input> biasa,
// jadi tempel, isi otomatis dari SMS/authenticator, dan hapus berjalan normal.
export function OtpInput({ name = "code", length = 6, label = "Kode 6 digit", invalid, autoFocus }: {
  name?: string;
  length?: number;
  label?: string;
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);

  return (
    <div className="otp" data-invalid={invalid || undefined}>
      <input
        name={name}
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, length))}
        onFocus={(e) => { setFocused(true); e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length); }}
        onBlur={() => setFocused(false)}
        className="otp-input"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        maxLength={length}
        aria-label={label}
        aria-invalid={invalid || undefined}
        autoFocus={autoFocus}
        spellCheck={false}
      />
      <div className="otp-boxes" aria-hidden="true">
        {Array.from({ length }, (_, i) => (
          <span key={i} className="otp-box" data-active={(focused && i === active) || undefined} data-filled={i < value.length || undefined}>
            {value[i] ?? (focused && i === active ? <i className="otp-caret" /> : null)}
          </span>
        ))}
      </div>
    </div>
  );
}
