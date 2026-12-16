'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, Flame, Sparkles } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

type AuthMode = 'sign-in' | 'sign-up' | 'forgot-password' | 'reset-password';

const authErrors: Record<string, string> = {
  'link-expired': 'That email link has expired or was already used. Request a fresh one to continue.',
  'not-configured': 'Lantern sign-in is temporarily unavailable. Please try again later.',
};

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const isSignUp = mode === 'sign-up';
  const isSignIn = mode === 'sign-in';
  const isForgotPassword = mode === 'forgot-password';
  const isResetPassword = mode === 'reset-password';
  const usesPassword = isSignIn || isSignUp;
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [recoveryValid, setRecoveryValid] = useState<boolean | null>(isResetPassword ? null : true);
  const [returnTo, setReturnTo] = useState('/community');

  useEffect(() => {
    const requestedReturnTo = new URLSearchParams(window.location.search).get('next');
    if (requestedReturnTo) {
      const target = new URL(requestedReturnTo, window.location.origin);
      if (target.origin === window.location.origin) setReturnTo(`${target.pathname}${target.search}${target.hash}`);
    }

    const error = new URLSearchParams(window.location.search).get('error');
    if (error && authErrors[error]) setErrorMessage(authErrors[error]);

    if (!isResetPassword || !isSupabaseConfigured) return;

    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      const hasSession = Boolean(data.session) && !sessionError;
      setRecoveryValid(hasSession);
      if (!hasSession) setErrorMessage('Open the latest password reset email to choose a new password.');
    }).catch(() => {
      if (!active) return;
      setRecoveryValid(false);
      setErrorMessage('Open the latest password reset email to choose a new password.');
    });

    return () => {
      active = false;
    };
  }, [isResetPassword]);

  const submitAuthForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isSupabaseConfigured || isSubmitting) return;

    setErrorMessage('');
    if ((isSignUp || isResetPassword) && password !== confirmPassword) {
      setErrorMessage('Those passwords don’t match. Please check them and try again.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (isSignIn) {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (error) {
          setErrorMessage('We couldn’t sign you in with those details. Check your email and password or reset your password.');
        } else {
          window.location.assign(returnTo);
        }
      } else if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(returnTo)}`,
            data: {
              display_name: displayName.trim(),
              pronouns: pronouns.trim(),
            },
          },
        });

        if (error) {
          setErrorMessage('We couldn’t create your account. If you already have one, try signing in instead.');
        } else if (data.session) {
          window.location.assign(returnTo);
        } else {
          setSuccess(true);
        }
      } else if (isForgotPassword) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
        });

        if (error) {
          setErrorMessage('We couldn’t send a reset email right now. Check the address and try again in a moment.');
        } else {
          setSuccess(true);
        }
      } else {
        const { error } = await supabase.auth.updateUser({ password });

        if (error) {
          setErrorMessage('We couldn’t update your password. Request a fresh reset email and try again.');
        } else {
          window.location.assign('/community');
        }
      }
    } catch {
      setErrorMessage('We couldn’t reach the sign-in service. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const heading = isSignUp
    ? 'Find your people.'
    : isSignIn
      ? 'Welcome back.'
      : isForgotPassword
        ? 'Reset your password.'
        : 'Choose a new password.';

  const description = isSignUp
    ? 'Create your Lantern account with your email and a password.'
    : isSignIn
      ? 'Sign in to Lantern with your email and password.'
      : isForgotPassword
        ? 'Enter your account email and we’ll send you a password reset link.'
        : 'Choose a new password for your Lantern account.';

  const submitLabel = isSignUp
    ? 'Create your account'
    : isSignIn
      ? 'Sign in'
      : isForgotPassword
        ? 'Send reset email'
        : 'Save new password';

  const switchPrompt = isSignUp
    ? 'Already have an account?'
    : isForgotPassword || isResetPassword
      ? 'Remembered your password?'
      : '';

  const switchHref = `/sign-in?next=${encodeURIComponent(returnTo)}`;
  const switchLabel = isSignUp ? 'Sign in' : 'Back to sign in';

  return (
    <main className="auth-page">
      <header className="auth-header">
        <Link href="/" className="landing-brand" aria-label="Lantern home">
          <span className="brand-mark"><Flame size={20} fill="currentColor" /></span>
          <span>lantern<span className="brand-period">.</span></span>
        </Link>
        <Link href="/" className="auth-back-link"><ArrowLeft size={15} /> Back to Lantern</Link>
      </header>

      <section className="auth-layout" aria-labelledby="auth-heading">
        <div className="auth-card">
          {!success ? (
            <>
              <div className="auth-card-mark"><Flame size={22} fill="currentColor" /></div>
              <p className="auth-eyebrow"><Sparkles size={14} /> A little closer to community</p>
              <h1 id="auth-heading">{heading}</h1>
              <p className="auth-description">{description}</p>

              {isSupabaseConfigured ? (
                isResetPassword && recoveryValid === false ? (
                  <div className="space-y-4">
                    {errorMessage && <p className="auth-alert" role="alert">{errorMessage}</p>}
                    <Link className="auth-submit" href="/forgot-password">Request a new reset email <ArrowRight size={16} /></Link>
                  </div>
                ) : (
                  <form className="auth-form" onSubmit={submitAuthForm}>
                    {!isResetPassword && (
                      <div className="auth-field">
                        <label htmlFor="email">Email address</label>
                        <input
                          id="email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          placeholder="you@example.com"
                        />
                      </div>
                    )}

                    {isSignUp && (
                      <>
                        <div className="auth-field">
                          <label htmlFor="display-name">Name or nickname</label>
                          <input
                            id="display-name"
                            name="displayName"
                            type="text"
                            autoComplete="nickname"
                            maxLength={60}
                            required
                            value={displayName}
                            onChange={(event) => setDisplayName(event.target.value)}
                            placeholder="What should we call you?"
                          />
                        </div>
                        <div className="auth-field">
                          <label htmlFor="pronouns">Pronouns <span>Optional</span></label>
                          <input
                            id="pronouns"
                            name="pronouns"
                            type="text"
                            maxLength={40}
                            value={pronouns}
                            onChange={(event) => setPronouns(event.target.value)}
                            placeholder="e.g. they/them"
                          />
                        </div>
                      </>
                    )}

                    {(usesPassword || isResetPassword) && (
                      <div className="auth-field">
                        <label htmlFor="password">{isResetPassword ? 'New password' : 'Password'}</label>
                        <input
                          id="password"
                          name="password"
                          type="password"
                          autoComplete={isSignIn ? 'current-password' : 'new-password'}
                          minLength={6}
                          required
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder="At least 6 characters"
                        />
                      </div>
                    )}

                    {(isSignUp || isResetPassword) && (
                      <div className="auth-field">
                        <label htmlFor="confirm-password">Confirm password</label>
                        <input
                          id="confirm-password"
                          name="confirmPassword"
                          type="password"
                          autoComplete="new-password"
                          minLength={6}
                          required
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          placeholder="Enter the password again"
                        />
                      </div>
                    )}

                    {errorMessage && <p className="auth-alert" role="alert">{errorMessage}</p>}

                    <button className="auth-submit" type="submit" disabled={isSubmitting || (isResetPassword && recoveryValid === null)}>
                      {isSubmitting ? 'Please wait…' : submitLabel}
                      <ArrowRight size={16} />
                    </button>

                    {isSignIn && <p className="auth-forgot-link"><Link href="/forgot-password">Forgot your password?</Link></p>}
                    {usesPassword && <p className="auth-privacy-note">Your password is securely handled by Supabase Auth.</p>}
                  </form>
                )
              ) : (
                <p className="auth-alert" role="status">
                  Lantern sign-in is not connected yet. Please try again later.
                </p>
              )}

              {switchPrompt && (
                <p className="auth-switch">
                  {switchPrompt}{' '}
                  <Link href={switchHref}>{switchLabel}</Link>
                </p>
              )}
              {isSignIn && <p className="auth-switch">New to Lantern? <Link href={`/sign-up?next=${encodeURIComponent(returnTo)}`}>Create an account</Link></p>}
              {isForgotPassword && <p className="auth-switch"><Link href={`/sign-up?next=${encodeURIComponent(returnTo)}`}>Create a Lantern account</Link></p>}
            </>
          ) : (
            <div className="auth-success" role="status" aria-live="polite">
              <div className="auth-success-mark"><CheckCircle2 size={28} /></div>
              <p className="auth-eyebrow">Check your inbox</p>
              <h1 id="auth-heading">{isSignUp ? 'Confirm your email.' : 'Your reset link is on its way.'}</h1>
              <p className="auth-description">
                {isSignUp
                  ? <>If an account can be created for <strong>{email}</strong>, we’ve sent a confirmation email. Follow its link to finish joining Lantern.</>
                  : <>If there’s an account for <strong>{email}</strong>, we’ve sent a password reset email. Follow its link to choose a new password.</>}
              </p>
              <p className="auth-switch"><Link href="/sign-in">Back to sign in</Link></p>
            </div>
          )}
        </div>

        <aside className="auth-aside">
          <span className="auth-aside-icon"><Sparkles size={19} /></span>
          <p className="auth-aside-label">A place for LGBTQ+ people</p>
          <h2>Come as you are.<br /><em>Go at your pace.</em></h2>
          <p>Small plans, welcoming local spaces, and room to find community in a way that feels right for you.</p>
          <p className="auth-tagline">From new places to familiar faces and safe spaces.</p>
        </aside>
      </section>

      <footer className="auth-footer">Lantern · A welcoming space for LGBTQ+ people</footer>
    </main>
  );
}
