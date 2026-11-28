import { useState } from 'react'
import type { FormEvent } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import DocumentPreview from './documents/Preview'
import './App.css'

type Shipment = {
  id: string
  barcode: string
  processingType: 'ACCEPTANCE' | 'RETURN' | 'FORWARDING'
  mailType: string
  mailGroup: string | null
  weightGrams: number
  destinationIndex: string | null
  destinationCountryCode: string | null
  eligibilityStatus: 'ELIGIBLE' | 'BLOCKED' | 'NEEDS_REVIEW'
  status: string
  activeContainerId: string | null
  sourceSystem: string
  classification: string
}

type EligibilityIssue = {
  code: string
  reason: string
  recommendation: string
  severity: 'BLOCKED' | 'WARNING'
}

type EligibilityResult = {
  status: 'ELIGIBLE' | 'BLOCKED' | 'NEEDS_REVIEW'
  eligible: boolean
  issues: EligibilityIssue[]
}

const apiBase = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000'

async function readApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  const body = await response.json()
  if (!response.ok) {
    throw new Error(body.error?.message ?? 'Ошибка запроса к серверу')
  }
  return body.data as T
}

function AppShell() {
  const [barcode, setBarcode] = useState('')
  const [shipment, setShipment] = useState<Shipment | null>(null)
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function findShipment(event?: FormEvent) {
    event?.preventDefault()
    const value = barcode.trim()
    setError('')
    setEligibility(null)
    if (!value) {
      setError('Введите ШИ или отсканируйте штрихкод.')
      return
    }

    setLoading(true)
    try {
      const found = await readApi<Shipment>(`${apiBase}/api/shipments/${encodeURIComponent(value)}`)
      setShipment(found)
      const result = await readApi<EligibilityResult>(
        `${apiBase}/api/shipments/${encodeURIComponent(found.id)}/eligibility-check`,
        { method: 'POST' },
      )
      setEligibility(result)
    } catch (caught) {
      setShipment(null)
      setError(caught instanceof Error ? caught.message : 'Не удалось найти отправление.')
    } finally {
      setLoading(false)
    }
  }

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
          <Route path="/" element={
            <>
              <div className="page-heading">
                <div>
                  <h1>Подготовка исходящей почты</h1>
                  <p>Проверьте отправление — система подберёт маршрут и подходящую ёмкость</p>
                </div>
                <span className="session-badge">Сессия активна</span>
              </div>

              <div className="process-progress" aria-label="Этапы обработки">
                <div className="progress-step active"><b>1</b><span>Сканирование</span></div>
                <div className="progress-line" />
                <div className="progress-step"><b>2</b><span>Проверка</span></div>
                <div className="progress-line" />
                <div className="progress-step"><b>3</b><span>Комплектация</span></div>
                <div className="progress-line" />
                <div className="progress-step"><b>4</b><span>Документы</span></div>
              </div>

              <section className="search-card">
                <h2>Проверить отправление</h2>
                <p className="section-description">Сканируйте ШИ или введите его вручную</p>
                <form className="scan-row" onSubmit={findShipment}>
                  <input
                    value={barcode}
                    onChange={(event) => setBarcode(event.target.value)}
                    placeholder="80001234567890"
                    aria-label="ШИ отправления"
                    autoComplete="off"
                  />
                  <button type="submit" disabled={loading}>{loading ? 'Ищем…' : 'Найти  ↵'}</button>
                </form>

                {error && <div className="alert alert-error" role="alert">{error}</div>}

                {shipment && (
                  <div className="shipment-result">
                    <div className="shipment-title">
                      <h3>Найдено отправление</h3>
                      {shipment.activeContainerId && <span className="status status-blocked">Уже в ёмкости</span>}
                    </div>
                    <div className="shipment-grid">
                      <div><span>ШИ</span><strong>{shipment.barcode}</strong></div>
                      <div><span>Вид / группа</span><strong>{shipment.mailType} · {shipment.mailGroup ?? '—'}</strong></div>
                      <div><span>Масса</span><strong>{shipment.weightGrams} г</strong></div>
                      <div><span>Назначение</span><strong>{shipment.destinationIndex ?? shipment.destinationCountryCode ?? '—'}</strong></div>
                    </div>
                    <div className="shipment-meta">
                      <span>Поток: {shipment.processingType}</span>
                      <span>Классификация: {shipment.classification}</span>
                      <span>Источник: {shipment.sourceSystem}</span>
                    </div>

                    {eligibility && (
                      <div className={`eligibility eligibility-${eligibility.status.toLowerCase()}`}>
                        <strong>Проверка допуска: {eligibility.status}</strong>
                        {eligibility.issues.length === 0 ? (
                          <p>Отправление готово к дальнейшей обработке.</p>
                        ) : (
                          <ul>
                            {eligibility.issues.map((issue) => (
                              <li key={issue.code}>
                                <b>{issue.reason}</b>
                                <span>{issue.recommendation}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className="containers-summary">
                <h2>Открытые ёмкости</h2>
                <p>Раздел будет подключён после реализации задачи A4.</p>
              </section>
            </>
          } />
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
