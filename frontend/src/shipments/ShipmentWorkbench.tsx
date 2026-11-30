import BarcodePhoto from './BarcodePhoto'
import OperatorAssistant from './OperatorAssistant'
import { Link, useSearchParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiRequestError, shipmentApi } from './api'
import type { EligibilityResult, ProcessingType, Shipment, ShipmentOperation, UpdateShipmentInput } from './types'
import './ShipmentWorkbench.css'

type ShipmentDraft = {
  processingType: ProcessingType
  mailType: string
  classification: string
  category: string
  rank: string
  dispatchMethod: string
  weightGrams: string
  destinationIndex: string
  destinationCountryCode: string
  returnReason: string
  storageExpiryDate: string
}

type BusyAction = 'search' | 'check' | 'save' | null

const processingLabels: Record<ProcessingType, string> = {
  ACCEPTANCE: 'Приём',
  RETURN: 'Возврат',
  FORWARDING: 'Досыл',
}

const eligibilityLabels = {
  ELIGIBLE: 'Можно обрабатывать',
  BLOCKED: 'Обработка заблокирована',
  NEEDS_REVIEW: 'Требуется проверка',
} as const

const statusLabels: Record<string, string> = {
  RECEIVED: 'Получено',
  FOUND: 'Найдено',
  VERIFIED: 'Проверено',
  ASSIGNED: 'Уже в ёмкости',
  BLOCKED: 'Заблокировано',
  NEEDS_REVIEW: 'Требует проверки',
  DISPATCHED: 'Передано',
}

const attributeLabels: Record<string, string> = {
  STANDARD: 'Стандартное', ORDINARY: 'Обыкновенное', FIRST: 'Первый класс',
  PO: 'Почтовые отправления', PK: 'Письменная корреспонденция',
  GROUND: 'Наземная пересылка', AIR: 'Авиа', DEMO: 'Демонстрационная база',
  WORKBOOK_DEMO: 'Тестовая база отправлений',
}
const attributeLabel = (value: string) => attributeLabels[value] ?? value

const routeFields: (keyof ShipmentDraft)[] = [
  'processingType', 'mailType', 'classification', 'category', 'rank',
  'dispatchMethod', 'destinationIndex', 'destinationCountryCode', 'weightGrams',
]

function draftFromShipment(shipment: Shipment): ShipmentDraft {
  return {
    processingType: shipment.processingType,
    mailType: shipment.mailType,
    classification: shipment.classification,
    category: shipment.category,
    rank: shipment.rank ?? '',
    dispatchMethod: shipment.dispatchMethod,
    weightGrams: String(shipment.weightGrams),
    destinationIndex: shipment.destinationIndex ?? '',
    destinationCountryCode: shipment.destinationCountryCode ?? '',
    returnReason: shipment.returnReason ?? '',
    storageExpiryDate: shipment.storageExpiryDate?.slice(0, 10) ?? '',
  }
}

function dateTimeForApi(value: string): string | null {
  if (!value) return null
  return new Date(`${value}T00:00:00.000Z`).toISOString()
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Не указана'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function errorText(error: unknown): { message: string; code?: string } {
  if (error instanceof ApiRequestError) {
    return { message: error.message, code: error.code }
  }
  return { message: error instanceof Error ? error.message : 'Не удалось выполнить запрос.' }
}

function AppSteps({ hasShipment }: { hasShipment: boolean }) {
  return (
    <div className="process-progress" aria-label="Этапы обработки">
      <div className={`progress-step ${hasShipment ? 'complete' : 'active'}`}><b>{hasShipment ? '✓' : '1'}</b><span>Сканирование</span></div>
      <div className="progress-line" />
      <div className={`progress-step ${hasShipment ? 'active' : ''}`}><b>2</b><span>Проверка</span></div>
      <div className="progress-line" />
      <div className="progress-step"><b>3</b><span>Комплектация</span></div>
      <div className="progress-line" />
      <div className="progress-step"><b>4</b><span>Документы</span></div>
    </div>
  )
}

export default function ShipmentWorkbench({ assistantCodes }: { assistantCodes: string[] }) {
  const [params] = useSearchParams()
  const [barcode, setBarcode] = useState(() => params.get('barcode') ?? '')
  const [shipment, setShipment] = useState<Shipment | null>(null)
  const [operations, setOperations] = useState<ShipmentOperation[]>([])
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null)
  const [busy, setBusy] = useState<BusyAction>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoRevision, setPhotoRevision] = useState(0)
  const [quickScan, setQuickScan] = useState(false)
  const [assignment, setAssignment] = useState<{ barcode: string; mass: number } | null>(null)
  const [assignmentError, setAssignmentError] = useState<ReturnType<typeof errorText> | null>(null)
  const [searchError, setSearchError] = useState<{ message: string; code?: string } | null>(null)
  const [operationsError, setOperationsError] = useState('')
  const [eligibilityError, setEligibilityError] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [draft, setDraft] = useState<ShipmentDraft | null>(null)
  const [saveError, setSaveError] = useState<{ message: string; code?: string } | null>(null)
  const [saveSuccess, setSaveSuccess] = useState('')
  const barcodeInput = useRef<HTMLInputElement>(null)
  const searchInFlight = useRef(false)
  const editForm = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (editOpen) editForm.current?.querySelector<HTMLElement>('select, input')?.focus()
  }, [editOpen])


  async function loadRelatedData(found: Shipment, runCheck = true) {
    setOperationsError('')
    setEligibilityError('')

    const operationRequest = shipmentApi.getOperations(found.barcode)
    const eligibilityRequest = runCheck
      ? shipmentApi.checkEligibility(found.id)
      : Promise.resolve(null)
    const [operationResult, eligibilityResult] = await Promise.allSettled([operationRequest, eligibilityRequest])

    if (operationResult.status === 'fulfilled') {
      setOperations(operationResult.value)
    } else {
      setOperations([])
      setOperationsError(errorText(operationResult.reason).message)
    }

    if (!runCheck) return null
    if (eligibilityResult.status === 'rejected') {
      setEligibilityError(errorText(eligibilityResult.reason).message)
      setEligibility(null)
      return null
    }

    if (eligibilityResult.value) {
      setEligibility(eligibilityResult.value)
      try {
        // The check endpoint also persists the calculated status and route.
        const refreshed = await shipmentApi.getByBarcode(found.barcode)
        setShipment(refreshed)
      } catch {
        setShipment(found)
      }
      return eligibilityResult.value
    }

    setEligibility(null)
    return null
  }

  async function findShipment(event?: FormEvent) {
    event?.preventDefault()
    if (busy || photoBusy || searchInFlight.current) return
    const value = barcode.trim()
    setAssignment(null)
    setAssignmentError(null)
    setSearchError(null)
    setSaveError(null)
    setSaveSuccess('')
    setShipment(null)
    setOperations([])
    setEligibility(null)
    setOperationsError('')
    setEligibilityError('')
    setEditOpen(false)
    setDraft(null)

    if (!value) {
      setSearchError({ message: 'Введите номер с этикетки или отсканируйте штрихкод.' })
      barcodeInput.current?.focus()
      return
    }

    searchInFlight.current = true
    setPhotoRevision(revision => revision + 1)
    setBusy('search')
    try {
      const found = await shipmentApi.getByBarcode(value)
      setShipment(found)
      const check = await loadRelatedData(found, found.status !== 'DISPATCHED' && !found.activeContainerId)
      if (quickScan && check?.eligible) {
        try {
          const { container } = await shipmentApi.autoAssign(found.id)
          setAssignment({ barcode: container.barcode || container.id, mass: container.grossWeightGrams })
          setShipment(current => current ? { ...current, activeContainerId: container.id, status: 'ASSIGNED' } : current)
          setBarcode('')
        } catch (error) {
          setAssignmentError(errorText(error))
        }
      }
    } catch (error) {
      const details = errorText(error)
      setSearchError(details)
    } finally {
      searchInFlight.current = false
      setBusy(null)
    }
  }

  useEffect(() => {
    if (busy === null && !editOpen) barcodeInput.current?.focus()
  }, [busy, editOpen])

  async function recheckShipment() {
    if (!shipment) return
    setBusy('check')
    setEligibilityError('')
    setSaveSuccess('')
    try {
      await loadRelatedData(shipment)
    } catch (error) {
      setEligibilityError(errorText(error).message)
    } finally {
      setBusy(null)
    }
  }

  function beginEdit() {
    if (!shipment) return
    setDraft(draftFromShipment(shipment))
    setEditOpen(true)
    setSaveError(null)
    setSaveSuccess('')
  }

  async function saveShipment(event: FormEvent) {
    event.preventDefault()
    if (!shipment || !draft) return
    setSaveError(null)
    setSaveSuccess('')

    const weight = Number(draft.weightGrams)
    if (!Number.isInteger(weight) || weight <= 0) {
      setSaveError({ message: 'Масса должна быть целым числом больше нуля.' })
      return
    }

    const input: UpdateShipmentInput = {
      processingType: draft.processingType,
      mailType: draft.mailType.trim(),
      classification: draft.classification.trim(),
      category: draft.category.trim(),
      rank: draft.rank.trim() || null,
      dispatchMethod: draft.dispatchMethod.trim(),
      weightGrams: weight,
      destinationIndex: draft.destinationIndex.trim() || null,
      destinationCountryCode: draft.destinationCountryCode.trim() || null,
      returnReason: draft.returnReason.trim() || null,
      storageExpiryDate: dateTimeForApi(draft.storageExpiryDate),
    }

    setBusy('save')
    try {
      const updated = await shipmentApi.update(shipment.id, input)
      setShipment(updated)
      setEditOpen(false)
      setDraft(null)
      setSaveError(null)
      setSaveSuccess('Изменения сохранены. Допуск и маршрут проверены повторно.')

      const [checkResult, shipmentResult, operationsResult] = await Promise.allSettled([
        shipmentApi.checkEligibility(updated.id),
        shipmentApi.getByBarcode(updated.barcode),
        shipmentApi.getOperations(updated.barcode),
      ])
      if (checkResult.status === 'fulfilled') {
        setEligibility(checkResult.value)
        setEligibilityError('')
      } else {
        setEligibilityError(errorText(checkResult.reason).message)
      }
      if (shipmentResult.status === 'fulfilled') setShipment(shipmentResult.value)
      if (operationsResult.status === 'fulfilled') {
        setOperations(operationsResult.value)
        setOperationsError('')
      } else {
        setOperationsError(errorText(operationsResult.reason).message)
      }
    } catch (error) {
      setSaveError(errorText(error))
    } finally {
      setBusy(null)
    }
  }

  const routeChanged = Boolean(shipment && draft && routeFields.some((field) => {
    const original = draftFromShipment(shipment)[field]
    return original !== draft[field]
  }))
  const latestOperation = operations.at(-1)
  const dispatched = shipment?.status === 'DISPATCHED'
  const alreadyAssigned = !dispatched && Boolean(shipment?.activeContainerId)
  const cannotEdit = alreadyAssigned || dispatched
  const canCorrect = eligibility?.issues.some(issue => issue.code !== 'RETURN_GROUND_UNCONFIRMED')
  const helpCodes = [...(eligibility?.issues.map(issue => issue.code) ?? []), assignmentError?.code]
    .filter((code): code is string => !!code && assistantCodes.includes(code))

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Подготовка исходящей почты</h1>
          <p>Сканируйте этикетку или введите номер отправления вручную.</p>
        </div>
      </div>

      <AppSteps hasShipment={Boolean(shipment)} />

      <section className="search-card">
        <div className="workbench-heading">
          <div>
            <h2>Найти отправление</h2>
          </div>
        </div>
        <form className="scan-row" onSubmit={findShipment}>
          <label className="barcode-label" htmlFor="shipment-barcode">Штрихкод отправления</label>
          <input
            ref={barcodeInput}
            id="shipment-barcode"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            placeholder="Введите или отсканируйте штрихкод"
            aria-label="Штрихкод отправления"
            autoComplete="off"
            autoFocus
            readOnly={busy !== null || photoBusy}
          />
          <button type="submit" disabled={busy !== null || photoBusy}>{busy === 'search' ? 'Обрабатываем…' : 'Найти отправление'}</button>
        </form>

        <BarcodePhoto key={photoRevision} disabled={busy !== null} onBusyChange={setPhotoBusy} onSelect={value => {
          setBarcode(value)
          setSearchError(null)
          barcodeInput.current?.focus()
        }} />
        <label className="quick-scan">
          <input type="checkbox" checked={quickScan} disabled={busy !== null || photoBusy} onChange={event => {
            setQuickScan(event.target.checked)
            if (event.target.checked) barcodeInput.current?.focus()
          }} />
          Вкладывать автоматически после проверки
        </label>

        {searchError && (
          <div className="alert alert-error" role="alert">
            <span className="alert-icon" aria-hidden="true">!</span>
            <div>
              <strong>{searchError.code === 'SHIPMENT_NOT_FOUND' ? 'Отправление не найдено' : 'Не удалось найти отправление'}</strong>
              <p>{searchError.message}</p>
              {searchError.code === 'INVALID_BARCODE' && <p>Введите номер с этикетки целиком и повторите поиск.</p>}
              {!searchError.code && barcode.trim() && <p>Повторите поиск. Если ошибка сохранится, проверьте соединение.</p>}
              {searchError.code && <small>Код ответа: {searchError.code}</small>}
              {searchError.code === 'SHIPMENT_NOT_FOUND' && <p className="alert-hint">Сверьте номер с этикеткой. Если он верный, проверьте, зарегистрировано ли отправление.</p>}
            </div>
          </div>
        )}

        {!shipment && !searchError && busy !== 'search' && (
          <div className="empty-scan">
            <span className="empty-scan-icon" aria-hidden="true">⌕</span>
            <div><strong>Готово к сканированию</strong><span>Введите номер с этикетки или поднесите её к сканеру.</span></div>
          </div>
        )}

        {shipment && (
          <article className="shipment-result" aria-labelledby="shipment-result-title">
            <div className="shipment-title">
              <div>
                <span className="eyebrow">КАРТОЧКА ОТПРАВЛЕНИЯ</span>
                <h3 id="shipment-result-title">{shipment.barcode}</h3>
              </div>
              <div className="shipment-title-badges">
                {alreadyAssigned && <span className="status status-review">Уже в ёмкости</span>}
                {dispatched && <span className="status status-blocked">Передано водителю</span>}
                {!alreadyAssigned && !dispatched && <span className={`status status-${(eligibility?.status ?? shipment.eligibilityStatus).toLowerCase()}`}>{statusLabels[shipment.status] ?? shipment.status}</span>}
              </div>
            </div>

            <div className="shipment-grid shipment-grid-main">
              <InfoField label="Источник" value={attributeLabel(shipment.sourceSystem)} />
              <InfoField label="Тип обработки" value={processingLabels[shipment.processingType]} />
              <InfoField label="Вид / группа" value={`${shipment.mailType} · ${shipment.mailGroup ? attributeLabel(shipment.mailGroup) : '—'}`} />
              <InfoField label="Масса" value={`${shipment.weightGrams.toLocaleString('ru-RU')} г`} />
              <InfoField label="Индекс назначения" value={shipment.destinationIndex ?? '—'} />
              <InfoField label="Страна назначения" value={shipment.destinationCountryCode ?? '—'} />
              <InfoField label="Классификация" value={attributeLabel(shipment.classification) || '—'} />
              <InfoField label="Категория / разряд" value={`${attributeLabel(shipment.category) || '—'} · ${shipment.rank ? attributeLabel(shipment.rank) : 'без разряда'}`} />
            </div>

            <div className="route-summary" aria-label="Направления">
              <div><span>НАПРАВЛЕНИЕ ЁМКОСТИ</span><strong>{shipment.containerDirectionId ?? 'Не определено'}</strong></div>
              <div><span>НАПРАВЛЕНИЕ НАКЛАДНОЙ</span><strong>{shipment.invoiceDirectionId ?? 'Не определено'}</strong></div>
              {shipment.activeContainerId && <div><span>АКТИВНАЯ ЁМКОСТЬ</span><strong>{shipment.activeContainerId}</strong></div>}
            </div>

            <section className={`eligibility eligibility-${(eligibility?.status ?? shipment.eligibilityStatus).toLowerCase()}`} aria-live="polite">
              <div className="eligibility-heading">
                <div>
                  <h4>{eligibilityLabels[eligibility?.status ?? shipment.eligibilityStatus]}</h4>
                </div>
                {!cannotEdit && <button className="button-secondary button-compact" type="button" onClick={recheckShipment} disabled={busy !== null}>
                  {busy === 'check' ? 'Проверяем…' : 'Проверить снова'}
                </button>}
              </div>
              {eligibilityError ? (
                <div className="inline-message inline-error" role="alert">Проверка не обновлена: {eligibilityError}</div>
              ) : eligibility?.issues.length ? (
                <ul className="issue-list">
                  {eligibility.issues.map((issue) => (
                    <li key={issue.code}>
                      <span className={`issue-marker ${issue.severity === 'BLOCKED' ? 'marker-blocked' : 'marker-warning'}`} aria-hidden="true">{issue.severity === 'BLOCKED' ? '!' : 'i'}</span>
                      <div><strong>{issue.reason}</strong><span>{issue.recommendation}</span></div>
                      <code>{issue.code}</code>
                    </li>
                  ))}
                </ul>
              ) : dispatched ? (
                <p className="eligibility-note">Передача водителю завершена.</p>
              ) : assignment ? (
                <p className="eligibility-note" role="status">
                  Вложено в ёмкость {assignment.barcode} · {assignment.mass.toLocaleString('ru-RU')} г брутто.{' '}
                  <Link to={'/containers?shipment='+encodeURIComponent(shipment.id)+'&barcode='+encodeURIComponent(shipment.barcode)}>К ёмкостям</Link>
                </p>
              ) : alreadyAssigned ? (
                <p className="eligibility-note">Отправление уже вложено. Проверьте состав в разделе «Ёмкости».</p>
              ) : eligibility ? null : (
                <p className="eligibility-note">Показывается сохранённый статус. Запустите проверку, чтобы получить актуальные причины и рекомендации.</p>
              )}
              {assignmentError && <p className="inline-message inline-error" role="alert">{assignmentError.message}</p>}
              {!busy && eligibility?.eligible && !shipment.activeContainerId && <Link className="primary-action" to={'/containers?shipment='+encodeURIComponent(shipment.id)+'&barcode='+encodeURIComponent(shipment.barcode)}>{shipment.containerDirectionId ? 'Подобрать ёмкость' : 'Уточнить направление'}</Link>}
              {canCorrect && !cannotEdit && !editOpen && <button className="primary-action" type="button" onClick={beginEdit}>Исправить реквизиты</button>}
              {!busy && helpCodes.length > 0 && <OperatorAssistant key={shipment.id + helpCodes.join(',')} codes={helpCodes} />}
              {eligibility && !eligibility.eligible && <small className="checked-at">Проверено: {formatDate(eligibility.checkedAt)}</small>}
            </section>

            <section className="operation-panel">
              <div className="operation-heading">
                <div><h4>Последняя операция</h4></div>
                <span className="operation-count">{operations.length} {operations.length === 1 ? 'операция' : operations.length > 1 && operations.length < 5 ? 'операции' : 'операций'}</span>
              </div>
              {operationsError ? (
                <div className="inline-message inline-error" role="alert">Не удалось загрузить историю: {operationsError}</div>
              ) : latestOperation ? (
                <div className="latest-operation">
                  <span className="operation-dot" aria-hidden="true" />
                  <div><strong>{latestOperation.operationName}</strong>{latestOperation.reason && <span>{latestOperation.reason}</span>}</div>
                  <time dateTime={latestOperation.operationDate}>{formatDate(latestOperation.operationDate)}</time>
                </div>
              ) : (
                <div className="inline-message inline-warning">В истории пока нет операций.</div>
              )}
              {operations.length > 1 && (
                <details className="operation-history">
                  <summary>Показать историю операций</summary>
                  <ol>
                    {[...operations].reverse().map((operation) => (
                      <li key={operation.id}>
                        <div><strong>{operation.operationName}</strong><span>{operation.operationCode}{operation.reason ? ` · ${operation.reason}` : ''}</span></div>
                        <time dateTime={operation.operationDate}>{formatDate(operation.operationDate)}</time>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </section>

            <section className="edit-panel">
              <div className="edit-heading">
                <div><h4>Данные отправления</h4></div>
                {!editOpen && (
                  <button className="button-secondary" type="button" onClick={beginEdit} disabled={cannotEdit} title={alreadyAssigned ? 'Сначала исключите отправление из открытой ёмкости' : dispatched ? 'Переданное отправление нельзя менять' : undefined}>
                    Изменить данные
                  </button>
                )}
              </div>

              {alreadyAssigned && <div className="inline-message inline-warning">Отправление назначено в ёмкость <strong>{shipment.activeContainerId}</strong>. Сначала исключите его через раздел «Ёмкости», затем редактируйте.</div>}
              {dispatched && <div className="inline-message inline-warning">Партия уже передана. Корректировка заблокирована.</div>}

              {saveSuccess && <div className="inline-message inline-success" role="status">{saveSuccess}</div>}
              {saveError && (
                <div className="inline-message inline-error" role="alert">
                  <strong>{saveError.code ? `${saveError.code}: ` : ''}</strong>{saveError.message}
                  {saveError.code === 'SHIPMENT_ASSIGNED' && <span> Исключите отправление из открытой ёмкости и повторите изменение.</span>}
                </div>
              )}

              {editOpen && draft && (
                <form ref={editForm} className="edit-form" onSubmit={saveShipment}>
                  <div className="readonly-grid">
                    <InfoField label="Внутренний ID · только чтение" value={shipment.id} mono />
                    <InfoField label="ОПС обработки · только чтение" value={shipment.originOffice} />
                    <InfoField label="Источник · только чтение" value={shipment.sourceSystem} />
                    <InfoField label="Статус записи · только чтение" value={statusLabels[shipment.status] ?? shipment.status} />
                  </div>
                  <div className="edit-fields">
                    <label className="form-field"><span>Тип обработки</span><select value={draft.processingType} onChange={(event) => setDraft({ ...draft, processingType: event.target.value as ProcessingType })}><option value="ACCEPTANCE">Приём</option><option value="RETURN">Возврат</option><option value="FORWARDING">Досыл</option></select></label>
                    <label className="form-field"><span>Вид отправления</span><input required value={draft.mailType} onChange={(event) => setDraft({ ...draft, mailType: event.target.value })} /></label>
                    <label className="form-field"><span>Масса, граммы</span><input required type="number" min="1" step="1" value={draft.weightGrams} onChange={(event) => setDraft({ ...draft, weightGrams: event.target.value })} /></label>
                    <label className="form-field"><span>Индекс назначения</span><input inputMode="numeric" value={draft.destinationIndex} onChange={(event) => setDraft({ ...draft, destinationIndex: event.target.value })} /></label>
                    <label className="form-field"><span>Код страны</span><input value={draft.destinationCountryCode} onChange={(event) => setDraft({ ...draft, destinationCountryCode: event.target.value })} /></label>
                    <label className="form-field"><span>Классификация</span><input required value={draft.classification} onChange={(event) => setDraft({ ...draft, classification: event.target.value })} /></label>
                    <label className="form-field"><span>Категория</span><input required value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label>
                    <label className="form-field"><span>Разряд</span><input value={draft.rank} onChange={(event) => setDraft({ ...draft, rank: event.target.value })} /></label>
                    <label className="form-field"><span>Способ пересылки</span><input required value={draft.dispatchMethod} onChange={(event) => setDraft({ ...draft, dispatchMethod: event.target.value })} /></label>
                    <label className="form-field"><span>Причина возврата</span><input value={draft.returnReason} onChange={(event) => setDraft({ ...draft, returnReason: event.target.value })} /></label>
                    <label className="form-field"><span>Дата окончания хранения</span><input type="date" value={draft.storageExpiryDate} onChange={(event) => setDraft({ ...draft, storageExpiryDate: event.target.value })} /></label>
                  </div>

                  {routeChanged && <div className="inline-message inline-warning">Эти изменения могут повлиять на маршрут или подбор ёмкости. После сохранения система повторно проверит допуск и пересчитает оба направления.</div>}
                  <div className="form-actions">
                    <button className="button-secondary" type="button" onClick={() => { setEditOpen(false); setDraft(null); setSaveError(null) }} disabled={busy === 'save'}>Отмена</button>
                    <button className="button-primary" type="submit" disabled={busy === 'save'}>{busy === 'save' ? 'Сохраняем и проверяем…' : 'Сохранить и проверить'}</button>
                  </div>
                </form>
              )}
            </section>
          </article>
        )}
      </section>

    </>
  )
}

function InfoField({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div className="info-field"><span>{label}</span><strong className={mono ? 'value-mono' : undefined}>{value}</strong></div>
}
