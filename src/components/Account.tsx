import { useState } from "react";
import type { FormEvent } from "react";
import { sendSignInLink, signOutAccount } from "../account";
import { normalizeAccountEmail } from "../syncDecision";

export function Account({
  email,
  onClose,
}: {
  email: string | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!normalizeAccountEmail(draft)) {
      setError("Enter the email address you want to use.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sendSignInLink(draft);
      setSent(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The sign-in link could not be sent. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await signOutAccount();
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not sign out on this device.");
      setBusy(false);
    }
  }

  return (
    <div className="modal-root">
      <div className="modal-backdrop" onClick={onClose} />
      <form className="composer setup" role="dialog" aria-modal="true" aria-labelledby="account-title" onSubmit={submit}>
        <header className="composer__header">
          <div>
            <h2 id="account-title">Your account</h2>
            <p>
              {email
                ? "This schedule syncs to your phone, iPad, and laptop."
                : "Use the same email on your phone, iPad, and laptop. We'll email you a sign-in link. Open that link on this device."}
            </p>
          </div>
          <button type="button" className="composer__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        {email ? (
          <p className="account-email">{email}</p>
        ) : sent ? (
          <p className="setup-confirm">Check your email for a sign-in link. Open it on this device.</p>
        ) : (
          <section className="field">
            <label className="field__title" htmlFor="account-email">
              Email
            </label>
            <div className="student-add">
              <input
                id="account-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={254}
                placeholder="you@example.com"
                value={draft}
                autoFocus
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError(null);
                }}
              />
            </div>
            {error ? <p className="field-error">{error}</p> : null}
          </section>
        )}
        {email && error ? <p className="field-error">{error}</p> : null}
        <footer className="composer__footer">
          {email ? (
            <button type="button" className="ghost" onClick={() => void signOut()} disabled={busy}>
              Sign out
            </button>
          ) : sent ? (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setSent(false);
                setError(null);
              }}
            >
              Use a different email
            </button>
          ) : (
            <span />
          )}
          {!email && !sent ? (
            <div className="composer__actions">
              <button type="submit" className="primary" disabled={busy}>
                Email me a sign-in link
              </button>
            </div>
          ) : null}
        </footer>
      </form>
    </div>
  );
}
