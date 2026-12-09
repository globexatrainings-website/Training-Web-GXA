"use client";

import { ChangeEvent, useState } from "react";

// Password input with a Show/Hide button. Both login forms use this.
export function PasswordField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <label className="password-label" htmlFor={id}>
      <span id={`${id}-label`}>Password</span>

      <span className="password-field">
        <input
          id={id}
          aria-labelledby={`${id}-label`}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          placeholder="Enter your password"
          autoComplete="current-password"
          required
        />

        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </span>
    </label>
  );
}
