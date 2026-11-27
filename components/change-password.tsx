"use client";

import { useState, type FormEvent } from "react";
import type { Locale } from "@/i18n/routing";

const labels = {
  ca: ["Canvia la contrasenya", "Contrasenya actual", "Nova contrasenya", "Repeteix la nova contrasenya", "La contrasenya s’ha canviat.", "Les contrasenyes no coincideixen.", "Comprova la contrasenya actual.", "No s’ha pogut canviar la contrasenya."],
  es: ["Cambia la contraseña", "Contraseña actual", "Nueva contraseña", "Repite la nueva contraseña", "La contraseña se ha cambiado.", "Las contraseñas no coinciden.", "Comprueba la contraseña actual.", "No se ha podido cambiar la contraseña."],
  en: ["Change password", "Current password", "New password", "Repeat new password", "Your password has changed.", "The passwords do not match.", "Check your current password.", "Your password could not be changed."],
};

export function ChangePassword({ locale }: { locale: Locale }) {
  const [title, current, next, repeat, saved, mismatch, incorrect, failed] = labels[locale];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = values.get("password");
    if (password !== values.get("repeat")) {
      setMessage(mismatch);
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, currentPassword: values.get("current") }),
      });
      const result = await response.json();
      if (response.ok) form.reset();
      setMessage(response.ok ? saved : result.error === "invalidPassword" ? incorrect : failed);
    } catch {
      setMessage(failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="account-password">
      <summary>{title}</summary>
      <form className="booking-form" onSubmit={submit}>
        <label>{current}<input name="current" type="password" autoComplete="current-password" maxLength={128} required /></label>
        <label>{next}<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
        <label>{repeat}<input name="repeat" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
        <button disabled={busy}>{title}</button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
