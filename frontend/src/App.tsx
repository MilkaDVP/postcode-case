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
            <span className="brand-kicker">ПОЧТА</span>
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

      <aside className="navrail" aria-label="Основная навигация">
        <NavLink to="/" end title="Обработка"><span>↗</span><small>Обработка</small></NavLink>
        <NavLink to="/containers" title="Ёмкости"><span>▣</span><small>Ёмкости</small></NavLink>
        <NavLink to="/documents" title="Документы"><span>▤</span><small>Документы</small></NavLink>
        <NavLink to="/history" title="История"><span>◷</span><small>История</small></NavLink>
      </aside>

      <main className="workspace">
        <Routes>
          <Route path="/" element={<ShipmentWorkbench />} />
          <Route path="/containers" element={<Placeholder title="Ёмкости" />} />
          <Route path="/documents" element={<DocumentPreview />} />
          <Route path="/history" element={<Placeholder title="История" />} />
        </Routes>
      </main>
    </div>
  )
}

function Placeholder({ title }: { title: string }) {
  return (
    <section className="placeholder">
      <h1>{title}</h1>
      <p>Раздел подготовлен в каркасе и будет реализован следующими задачами.</p>
    </section>
  )
}

export default AppShell
