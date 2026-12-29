import { useState } from 'react';
import { EMAIL_PATTERN } from '../lib/forms';

// Blog email signup. Posts to /subscribe.php, which sends a confirmation email (double opt-in).
export default function SubscribeForm({ className = '' }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | done | error
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const hp = e.currentTarget.elements.website.value;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setState('error');
      setError('Please enter a valid email address.');
      return;
    }
    setState('sending');
    fetch('/subscribe.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), website: hp }),
    })
      .then((r) => r.json().then((j) => ({ ok: r.ok && j && j.ok, msg: j && j.error })))
      .then(({ ok, msg }) => {
        if (ok) setState('done');
        else {
          setState('error');
          setError(msg || 'Something went wrong. Please try again.');
        }
      })
      .catch(() => {
        setState('error');
        setError('Something went wrong. Please try again.');
      });
  };

  return (
    <section className={`subscribe ${className}`.trim()} aria-labelledby="subscribeTitle">
      <div className="subscribe__inner">
        <div className="subscribe__copy">
          <span className="subscribe__icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <path d="m4 7.5 8 5.5 8-5.5" />
            </svg>
          </span>
          <div>
            <h2 className="subscribe__title" id="subscribeTitle">Get new articles by email</h2>
            <p className="subscribe__body">One email when we publish. No spam, unsubscribe any time.</p>
          </div>
        </div>
        {state === 'done' ? (
          <p className="subscribe__done" role="status">Check your inbox to confirm your subscription.</p>
        ) : (
          <form className="subscribe__form" onSubmit={submit} noValidate>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="subscribe__hp" />
            <input
              type="email"
              className="subscribe__input"
              placeholder="you@company.com"
              aria-label="Email address"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="subscribe__btn" disabled={state === 'sending'}>
              {state === 'sending' ? 'Subscribing…' : 'Subscribe'}
            </button>
            {state === 'error' && <p className="subscribe__error" role="alert">{error}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
