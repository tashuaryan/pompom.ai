import { useEffect, useState, type FormEvent } from 'react'
import { Check, LogOut, Mail, ShieldCheck, X } from 'lucide-react'
import {
  isSupabaseConfigured,
  sendMagicLink,
  signIn,
  signOut,
  signUp,
  type AuthUser,
} from '../lib/supabase'

type Mode = 'signin' | 'signup' | 'magic'

interface Props {
  user: AuthUser | null
  onClose: () => void
  onAuth: (user: AuthUser | null) => void
  onNotify: (message: string) => void
}

export function AuthModal({ user, onClose, onAuth, onNotify }: Props) {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!isSupabaseConfigured) {
      setError('Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Vercel and redeploy.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') {
        const signed = await signIn(email.trim(), password)
        onAuth(signed)
        onNotify(`Welcome back, ${signed.email || 'friend'}!`)
        onClose()
      } else if (mode === 'signup') {
        const signed = await signUp(email.trim(), password)
        if (signed) {
          onAuth(signed)
          onNotify('Account created — your chats will now sync!')
          onClose()
        } else {
          setNotice('Check your inbox to confirm your email, then sign in.')
        }
      } else {
        await sendMagicLink(email.trim())
        setNotice('Magic link sent! Open it on this device to sign in.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-overlay" role="presentation" onClick={onClose}>
      <div
        className="auth-card"
        role="dialog"
        aria-modal="true"
        aria-label="Account"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="auth-head">
          <img className="auth-avatar" src="/images/pompom-avatar.jpg" alt="pompom.ai avatar" />
          <div>
            <h2>{user ? 'Your account' : 'Welcome to pompom.ai'}</h2>
            <p>{user ? 'Your chats are saved in the cloud.' : 'Log in to save chats across devices — free.'}</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        {user ? (
          <div className="auth-signed-in">
            <div className="auth-email">
              <Check size={15} /> {user.email || 'Signed in'}
            </div>
            <p className="auth-hint">Your conversations sync automatically as you chat.</p>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                await signOut()
                onAuth(null)
                onNotify('Signed out — browsing as guest.')
                setBusy(false)
                onClose()
              }}
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        ) : (
          <>
            <div className="auth-tabs">
              <button
                type="button"
                className={mode === 'signin' ? 'active' : ''}
                onClick={() => { setMode('signin'); setError(''); setNotice('') }}
              >
                Sign in
              </button>
              <button
                type="button"
                className={mode === 'signup' ? 'active' : ''}
                onClick={() => { setMode('signup'); setError(''); setNotice('') }}
              >
                Sign up
              </button>
              <button
                type="button"
                className={mode === 'magic' ? 'active' : ''}
                onClick={() => { setMode('magic'); setError(''); setNotice('') }}
              >
                Magic link
              </button>
            </div>

            <form onSubmit={submit} className="auth-form">
              <label>
                <span>Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              {mode !== 'magic' && (
                <label>
                  <span>Password</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
              )}
              {error && <p className="auth-error">{error}</p>}
              {notice && <p className="auth-notice"><Mail size={14} /> {notice}</p>}
              <button type="submit" className="primary-button" disabled={busy}>
                {busy
                  ? 'One moment...'
                  : mode === 'signin'
                    ? 'Sign in'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Send magic link'}
              </button>
            </form>

            <p className="auth-hint">
              <ShieldCheck size={13} /> Supabase free tier · your API keys always stay on the server.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
