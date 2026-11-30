import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { request, setCsrfToken } from './shipments/api'
import './auth.css'

type Operator = { id: string; name: string; login: string }
type Session = { operator: Operator; csrfToken: string }

function nextPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  const url = new URL(value, window.location.origin)
  return url.origin === window.location.origin && ['/', '/containers', '/documents', '/documents/samples', '/history'].includes(url.pathname)
    ? url.pathname + url.search + url.hash
    : '/'
}

export function AuthGate({ children }: { children: (operator: Operator, signOut: () => Promise<void>) => ReactNode }) {
  const location = useLocation()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [expired, setExpired] = useState(false)

  function apply(value: Session | null) {
    setCsrfToken(value?.csrfToken ?? null)
    setSession(value)
  }

  useEffect(() => {
    const controller = new AbortController()
    request<Session | null>('/auth/session', { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) apply(value) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    const end = () => { setExpired(true); apply(null) }
    window.addEventListener('postcode-session-ended', end)
    return () => {
      controller.abort()
      window.removeEventListener('postcode-session-ended', end)
    }
  }, [])

  if (failed) return <main className="auth-layout"><p role="alert">Не удалось проверить вход. Проверьте соединение и обновите страницу.</p></main>
  if (session === undefined) return <main className="auth-layout"><p role="status">Проверяем вход…</p></main>

  const isAuthPage = location.pathname === '/login' || location.pathname === '/register'
  const destination = nextPath(location.state?.next)
  if (session && isAuthPage) return <Navigate to={destination} replace />
  if (!session && !isAuthPage) return <Navigate to="/login" replace state={{ next: location.pathname + location.search + location.hash }} />
  if (!session) return <AuthForm key={location.pathname} register={location.pathname === '/register'} next={destination} expired={expired}
    onSuccess={value => { setExpired(false); apply(value) }} />

  return children(session.operator, async () => {
    await request('/auth/logout', { method: 'POST' })
    setExpired(false)
    apply(null)
  })
}

function AuthForm({ register, next, expired, onSuccess }: {
  register: boolean
  next: string
  expired: boolean
  onSuccess: (session: Session) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      onSuccess(await request<Session>(register ? '/auth/register' : '/auth/login', {
        method: 'POST', body: JSON.stringify(data),
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось продолжить. Попробуйте ещё раз.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="brand-mark" aria-hidden="true">П</span><span>PostCode<br /><small>Исходящая почта</small></span></div>
        <h1 id="auth-title">{register ? 'Создать учётную запись' : 'Войти в PostCode'}</h1>
        {expired && <p role="status">Сеанс завершился. Войдите снова, чтобы продолжить.</p>}
        <form onSubmit={submit}>
          {register && <label>Имя оператора<input name="name" autoComplete="name" minLength={2} maxLength={80} required autoFocus /></label>}
          <label>Логин<input name="login" autoComplete="username" autoCapitalize="none" spellCheck={false}
            autoFocus={!register} required minLength={register ? 3 : undefined} maxLength={40}
            aria-describedby={register ? 'login-help' : undefined} /></label>
          {register && <small id="login-help">От 3 символов. Латинские буквы, цифры, точка, дефис или подчёркивание.</small>}
          <label>Пароль<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
            required minLength={register ? 10 : undefined} maxLength={128} aria-describedby={register ? 'password-help' : undefined} /></label>
          {register && <small id="password-help">Не менее 10 символов.</small>}
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? 'Подождите…' : register ? 'Создать учётную запись' : 'Войти'}</button>
        </form>
        <p><Link to={register ? '/login' : '/register'} state={{ next }}>{register ? 'У меня уже есть учётная запись' : 'Зарегистрироваться'}</Link></p>
      </section>
    </main>
  )
}
