import { useState } from 'react'
import { AuthGate } from './Auth'
import { Containers, DocumentJournal, History } from './dispatch'
import { NavLink, Route, Routes } from 'react-router-dom'
import DocumentPreview from './documents/Preview'
import ShipmentWorkbench from './shipments/ShipmentWorkbench'
import './App.css'

const sections = [
  { path: '/', label: 'Обработка', icon: 'M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m13-5v4a1 1 0 0 1-1 1h-4M7 12h10' },
  { path: '/containers', label: 'Ёмкости', icon: 'M4 7l8-4 8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4m-8 4v10M8 5l8 4' },
  { path: '/documents', label: 'Документы', icon: 'M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6' },
  { path: '/history', label: 'История', icon: 'M3 12a9 9 0 1 1 3 6.7M3 7v5h5m4-5v5l3 2' },
]

function AppShell({ name, signOut }: { name: string; signOut: () => Promise<void> }) {
  const [logoutError, setLogoutError] = useState('')
  const [leaving, setLeaving] = useState(false)
  async function leave() {
    setLeaving(true)
    setLogoutError('')
    try {
      await signOut()
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Не удалось выйти. Повторите попытку.')
    } finally {
      setLeaving(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">П</div>
          <div>
            <span className="brand-kicker">PostCode</span>
            <strong>Исходящая почта</strong>
          </div>
        </div>
        <div className="office">
          <strong>ОПС 620000</strong>
          <span>Демо-ОПС · рабочая смена</span>
        </div>
        <div className="demo-badge">СИНТЕТИЧЕСКИЕ ДАННЫЕ</div>
        <div className="operator-session">
          <strong>{name}</strong>
          <button type="button" disabled={leaving} onClick={leave}>Выйти</button>
          {logoutError && <p role="alert">{logoutError}</p>}
        </div>
      </header>

      <nav className="navrail" aria-label="Основная навигация">
        {sections.map(({ path, label, icon }) => (
          <NavLink to={path} end={path === '/'} key={path}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d={icon} />
            </svg>
            <small>{label}</small>
          </NavLink>
        ))}
      </nav>

      <main className="workspace">
        <Routes>
          <Route path="/" element={<ShipmentWorkbench />} />
          <Route path="/containers" element={<Containers />} />
          <Route path="/documents" element={<DocumentJournal />} />
          <Route path="/documents/samples" element={<DocumentPreview />} />
          <Route path="/history" element={<History />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return <AuthGate>{(operator, signOut) => <AppShell name={operator.name} signOut={signOut} />}</AuthGate>
}
