"use client";
// The contact form: posts to the site's own Worker, which stores the message
// in D1 and reports back into the status line.
import { useState } from "react";

export default function ContactForm() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setStatus("Sending…");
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
        setStatus("Your message was received. The owner reads every message and replies in the order they arrive.");
        form.reset();
      } else {
        setStatus(data.error ? `The message was not sent: ${data.error}` : "The message was not sent. Please try again.");
      }
    } catch {
      setStatus("The message was not sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="contact-email">Your email</label>
        <input id="contact-email" type="email" name="email" required autoComplete="email" placeholder="you@example.com" />
      </div>
      <div className="field">
        <label htmlFor="contact-message">Your message</label>
        <textarea id="contact-message" name="message" required rows={6} placeholder="What the tuner showed, what you expected…" />
      </div>
      <div className="contact-actions">
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
          {busy ? "Sending…" : "Send message"}
        </button>
      </div>
      <p data-shipsite-status role="status" aria-live="polite" className="contact-status">{status}</p>
    </form>
  );
}
