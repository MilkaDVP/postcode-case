import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import ShipmentEditor from './ShipmentEditor'
import './App.css'

export type Shipment = {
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
  category: string
  rank: string | null
  originOffice: string
  dispatchMethod: string
  returnReason: string | null
  storageExpiryDate: string | null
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
  const scanner = useRef<HTMLInputElement>(null)
  const [operation, setOperation] = useState<{ operationName: string; operationDate: string } | null>(null)
  const [barcode, setBarcode] = useState('')
  const [shipment, setShipment] = useState<Shipment | null>(null)
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [notice, setNotice] = useState('')

  async function saveChanges(changes: Record<string, string | number | null>) {
    if (!shipment || loading) return
    setLoading(true)
    setNotice('')
    setError('')
    try {
      const url = `${apiBase}/api/shipments/${encodeURIComponent(shipment.id)}`
      const saved = await readApi<Shipment>(url, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
      })
      setShipment(saved)
      setEligibility(null)
      setNotice('Данные сохранены.')
      const check = await readApi<EligibilityResult>(url + '/eligibility-check', { method: 'POST' })
      setEligibility(check)
      if (check.eligible) {
        const response = await fetch(apiBase + '/api/routing/resolve', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shipmentId: saved.id, originOffice: saved.originOffice }),
        })
        if (response.status === 404) {
          setNotice('Данные сохранены. Пересчёт маршрута недоступен.')
        } else {
          const body = await response.json()
          if (!response.ok) throw new Error(body.error?.message || 'Ошибка пересчёта маршрута')
          const route = body.data
          setNotice(route.status === 'RESOLVED'
            ? `Данные сохранены. Направление ёмкости: ${route.containerDirectionId}. Направление накладной: ${route.invoiceDirectionId}.`
            : 'Данные сохранены. ' + (route.message || 'Требуется проверка маршрута.'))
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Ошибка обновления отправления.')
    } finally {
      setLoading(false)
    }
  }

  async function findShipment(event?: FormEvent) {
    event?.preventDefault()
    const value = barcode.trim()
    if (loading) return
    setShipment(null)
    setOperation(null)
    setNotice('')
    setError('')
    setEligibility(null)
    if (!value) {
      setError('Введите ШИ или отсканируйте штрихкод.')
      return
    }

    setLoading(true)
    try {
      const found = await readApi<Shipment>(`${apiBase}/api/shipments/${encodeURIComponent(value)}`)
      const history = await readApi<{ operationName: string; operationDate: string }[]>(
        `${apiBase}/api/shipments/${encodeURIComponent(value)}/operations`,
      )
      setOperation(history.at(-1) ?? null)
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
      scanner.current?.focus()
      scanner.current?.select()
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
                    ref={scanner}
                    readOnly={loading}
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
                      <div><span>Категория</span><strong>{shipment.category}</strong></div>
                      <div><span>Последняя операция</span><strong>{operation ? operation.operationName + ' · ' + new Date(operation.operationDate).toLocaleString('ru-RU') : 'Нет сведений'}</strong></div>
                      <div><span>Масса</span><strong>{shipment.weightGrams} г</strong></div>
                      <div><span>Назначение</span><strong>{shipment.destinationIndex ?? shipment.destinationCountryCode ?? '—'}</strong></div>
                    </div>
                    <div className="shipment-meta">
                      <span>Поток: {shipment.processingType}</span>
                      <span>Классификация: {shipment.classification}</span>
                      <span>Источник: {shipment.sourceSystem}</span>
                    </div>

                    {shipment.activeContainerId
                      ? <p>Для изменения реквизитов исключите отправление из ёмкости.</p>
                      : <ShipmentEditor key={shipment.id} shipment={shipment} busy={loading} onSave={saveChanges} />}
                    {notice && <p role="status">{notice}</p>}
                    {eligibility && (
                      <div className={`eligibility eligibility-${eligibility.status.toLowerCase()}`}>
                        <strong>Проверка допуска: {{ ELIGIBLE: 'можно обработать', BLOCKED: 'заблокировано', NEEDS_REVIEW: 'требуется проверка' }[eligibility.status]}</strong>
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
          <Route path="/documents" element={<Placeholder title="Документы" />} />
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
