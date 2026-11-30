import { Containers, DocumentJournal, History } from './dispatch'
import { NavLink, Route, Routes } from 'react-router-dom'
import DocumentPreview from './documents/Preview'
import ShipmentWorkbench from './shipments/ShipmentWorkbench'
import './App.css'

function AppShell() {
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
        <div className="operator">
          <strong>Оператор</strong>
          <span>Смена 08:00–20:00</span>
        </div>
      </header>

      <nav className="navrail" aria-label="Основная навигация">
        <NavLink to="/" end title="Обработка"><span aria-hidden="true">↗</span><small>Обработка</small></NavLink>
        <NavLink to="/containers" title="Ёмкости"><span aria-hidden="true">▣</span><small>Ёмкости</small></NavLink>
        <NavLink to="/documents" title="Документы"><span aria-hidden="true">▤</span><small>Документы</small></NavLink>
        <NavLink to="/history" title="История"><span aria-hidden="true">◷</span><small>История</small></NavLink>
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

export default AppShell
