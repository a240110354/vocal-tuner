"use client";
// The contact form: posts to the site's own Worker, which stores the message
// in D1 and reports back into the status line. Every visitor-facing word
// arrives from the page via uiStringsFor(language).
import { useState } from "react";

export type ContactStrings = {
  emailLabel: string;
  emailPlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  send: string;
  sending: string;
  sent: string;
  fail: string;
};

export default function ContactForm({ strings }: { strings: ContactStrings }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setStatus(strings.sending);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: (form.elements.namedItem("email") as HTMLInputElement).value,
          message: (form.elements.namedItem("message") as HTMLTextAreaElement).value,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setStatus(strings.sent);
        form.reset();
      } else {
        setStatus(data.error ? `${strings.fail} ${data.error}` : strings.fail);
      }
    } catch {
      setStatus(strings.fail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="contact-email">{strings.emailLabel}</label>
        <input
          id="contact-email"
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder={strings.emailPlaceholder}
        />
      </div>
      <div className="field">
        <label htmlFor="contact-message">{strings.messageLabel}</label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={6}
          placeholder={strings.messagePlaceholder}
        />
      </div>
      <div className="contact-actions">
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
          {busy ? strings.sending : strings.send}
        </button>
      </div>
      <p data-shipsite-status role="status" aria-live="polite" className="contact-status">
        {status}
      </p>
    </form>
  );
}
