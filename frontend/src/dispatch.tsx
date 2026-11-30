import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiRequestError, request } from './shipments/api'
import { InvoiceTemplate, LabelTemplate } from './documents/templates'
import type { InvoiceData, LabelData } from './documents/templates'
import type {
  ContainerDetails,
  Document,
  DocumentDetails,
  PrintJob,
  RoutingResolution,
  Shipment,
} from '@postcode/contracts'
import './documents/print.css'

const enc = encodeURIComponent
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })
type Container = ContainerDetails
type Doc = DocumentDetails
type Route = RoutingResolution
type Job = PrintJob

function useLoad<T>(url: string | null) {
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{
    url: string
    revision: number
    data?: T
    error?: string
  }>({ url: '', revision: -1 })
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    request<T>(url, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ url, revision, data })
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setState({ url, revision, error: String(e.message) })
      })
    return () => controller.abort()
  }, [url, revision])
  return {
    ...(state.url === url && state.revision === revision ? state : {}),
    reload: () => setRevision((n) => n + 1),
  }
}

function useAction() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [details, setDetails] = useState<unknown>(null)
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setMessage('')
    setDetails(null)
    try {
      await action()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Ошибка операции')
      setDetails(e instanceof ApiRequestError ? e.details : null)
    } finally {
      setBusy(false)
    }
  }
  return { busy, message, details, setMessage, run }
}

function SearchResultGroup({
  title,
  items,
  empty,
  renderItem,
}: {
  title: string
  items: Array<Record<string, unknown>>
  empty: boolean
  renderItem: (item: Record<string, unknown>) => ReactNode
}) {
  return (
    <section className="entity-search-group">
      <h3>{title}</h3>
      {empty ? <p>Не найдено</p> : (
        <ul>
          {items.map((item) => (
            <li key={String(item.id)}>{renderItem(item)}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ActionFeedback({ message, details }: { message: string; details: unknown }) {
  function collectReasons(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(collectReasons)
    if (!value || typeof value !== 'object') return []
    const record = value as Record<string, unknown>
    const ownReason = typeof record.message === 'string'
      ? record.message
      : typeof record.reason === 'string'
        ? record.reason
        : null
    return [
      ...(ownReason ? [ownReason] : []),
      ...collectReasons(record.details),
      ...collectReasons(record.issues),
    ]
  }
  const reasons = [...new Set(collectReasons(details))]
  return (
    <>
      {message && <p role="status">{message}</p>}
      {reasons.length > 0 && (
        <ul className="operation-error-details" role="alert">
          {reasons.map((reason, index) => <li key={`${index}-${reason}`}>{reason}</li>)}
        </ul>
      )}
    </>
  )
}

export function Containers() {
  const [params, setParams] = useSearchParams()
  const shipmentId = params.get('shipment') || ''
  const shipmentBarcode = params.get('barcode') || ''
  const list = useLoad<Container[]>('/containers')
  const shipmentLoad = useLoad<Shipment>(
    shipmentBarcode ? '/shipments/' + enc(shipmentBarcode) : null,
  )
  const action = useAction()
  const [route, setRoute] = useState<Route | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [batch, setBatch] = useState('')
  const [closingContainer, setClosingContainer] = useState<Container | null>(null)
  const shipment = shipmentLoad.data
  async function mutate(path: string, init: RequestInit) {
    await request(path, init)
    list.reload()
    action.setMessage('Изменения сохранены')
  }
  async function generate(body: unknown) {
    const doc = await request<Document>('/documents/generate', post(body))
    setParams({ document: doc.id })
  }
  const generated = params.get('document')
  if (generated) return <DocumentView key={generated} id={generated} />
  return (
    <section className="search-card">
      <h1>Комплектация ёмкостей</h1>
      {shipmentId && (
        <p className="container-shipment-context" role="status">
          {shipmentLoad.error
            ? `Не удалось загрузить отправление: ${shipmentLoad.error}`
            : shipment
              ? `Отправление ${shipment.barcode} · ${shipment.weightGrams.toLocaleString('ru-RU')} г · маршрут ${shipment.containerDirectionId ?? 'не определён'}`
              : 'Загружаем данные отправления…'}
        </p>
      )}
      {shipmentId && (
        <p>
          Отправление {shipmentId}　
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                setRoute(
                  await request<Route>(
                    '/routing/resolve',
                    post({ shipmentId }),
                  ),
                )
              })
            }
          >
            Определить направления
          </button>{' '}
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(() =>
                mutate('/containers/auto-assign', post({ shipmentId })),
              )
            }
          >
            Подобрать и вложить
          </button>
        </p>
      )}
      {route && (
        <p>
          Ёмкость: {route.containerDirectionId || '—'} · Накладная:{' '}
          {route.invoiceDirectionId || '—'} · {route.message || route.status}
        </p>
      )}
      <ActionFeedback
        message={closingContainer ? '' : action.message || list.error || (!list.data ? 'Загрузка…' : '')}
        details={closingContainer ? null : action.details}
      />
      {list.data?.length === 0 && <p>Ёмкостей пока нет.</p>}
      {list.data?.map((c) => {
        const open = c.status === 'OPEN' || c.status === 'READY_TO_CLOSE'
        const maxWeight = c.containerModel?.maxWeightGrams ?? 0
        const weightPercent = maxWeight > 0
          ? Math.min(100, Math.round((c.grossWeightGrams / maxWeight) * 100))
          : 0
        const assignmentIssue = shipment
          ? getAssignmentIssue(c, shipment)
          : shipmentId
            ? 'Дождитесь загрузки отправления и повторите выбор.'
            : 'Сначала найдите отправление.'
        return (
          <article className="operation-panel" key={c.id}>
            <h2>{c.barcode || c.id}</h2>
            <p>
              {c.status} · {c.originOffice} → {c.directionId} · Брутто{' '}
              {c.grossWeightGrams} г
            </p>
            <dl className="container-facts">
              <div><dt>Тип / модель</dt><dd>{c.containerType?.name ?? c.containerTypeId} · {c.containerModel?.name ?? c.containerModelId}</dd></div>
              <div><dt>Масса тары</dt><dd>{c.tareWeightGrams.toLocaleString('ru-RU')} г</dd></div>
              <div><dt>Масса вложений</dt><dd>{c.contentsWeightGrams.toLocaleString('ru-RU')} г</dd></div>
              <div><dt>Предел брутто</dt><dd>{maxWeight ? `${maxWeight.toLocaleString('ru-RU')} г` : 'Не задан'}</dd></div>
              <div><dt>Вложений</dt><dd>{c.itemCount}</dd></div>
            </dl>
            <div className="container-capacity" aria-label="Заполнение по массе">
              <div className="container-capacity-track">
                <span
                  className={weightPercent >= 90 ? 'container-capacity-fill near-limit' : 'container-capacity-fill'}
                  style={{ width: `${weightPercent}%` }}
                />
              </div>
              <span>{maxWeight ? `${weightPercent}% от предельной массы` : 'Лимит массы не загружен'}</span>
            </div>
            <ul>
              {c.items.map((i) => (
                <li key={i.id}>
                  {i.shipment?.barcode || i.id}　
                  {open && (
                    <button
                      disabled={action.busy}
                      onClick={() =>
                        action.run(() =>
                          mutate(
                            '/containers/' + enc(c.id) + '/items/' + enc(i.id),
                            { method: 'DELETE' },
                          ),
                        )
                      }
                    >
                      Исключить
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {open ? (
              <>
                {shipmentId && (
                  <>
                    <button
                      disabled={action.busy || Boolean(assignmentIssue)}
                      title={assignmentIssue || undefined}
                      onClick={() =>
                        action.run(() =>
                          mutate(
                            '/containers/' + enc(c.id) + '/items',
                            post({ shipmentId }),
                          ),
                        )
                      }
                    >
                      Вложить сюда
                    </button>
                    {assignmentIssue && <p className="container-constraint" role="note">{assignmentIssue}</p>}
                  </>
                )}
                <button
                  disabled={action.busy}
                  onClick={() => setClosingContainer(c)}
                >
                  Закрыть ёмкость
                </button>
              </>
            ) : (
              ['CLOSED', 'DOCUMENTED', 'DISPATCHED'].includes(c.status) && (
                <>
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      action.run(() =>
                        generate({
                          documentType: 'CONTAINER_LABEL',
                          containerId: c.id,
                        }),
                      )
                    }
                  >
                    Сформировать ярлык
                  </button>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(c.id)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, c.id]
                            : selected.filter((id) => id !== c.id),
                        )
                      }
                    />{' '}
                    В накладную
                  </label>
                </>
              )
            )}
          </article>
        )
      })}
      {selected.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void action.run(() =>
              generate({
                documentType: 'FORM_23A',
                batchId: batch.trim(),
                containerIds: selected,
              }),
            )
          }}
        >
          <label>
            Номер партии{' '}
            <input
              required
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
            />
          </label>
          <button disabled={action.busy || !batch.trim()}>
            Сформировать ф.23а
          </button>
        </form>
      )}
      {closingContainer && (
        <div className="close-dialog-backdrop">
          <section className="close-dialog" role="dialog" aria-modal="true" aria-labelledby="close-dialog-title">
            <h2 id="close-dialog-title">Проверка перед закрытием</h2>
            <p>{closingContainer.barcode || closingContainer.id} · {closingContainer.itemCount} вложений</p>
            <ul>
              <li>{closingContainer.itemCount > 0 ? 'Ёмкость не пуста' : 'Нельзя закрыть пустую ёмкость'}</li>
              <li>
                Масса брутто: {closingContainer.grossWeightGrams.toLocaleString('ru-RU')} г
                {closingContainer.containerModel
                  ? ` из ${closingContainer.containerModel.maxWeightGrams.toLocaleString('ru-RU')} г`
                  : ' · модель не найдена'}
              </li>
              <li>Backend дополнительно проверит допуск вложений, направление и совместимость.</li>
            </ul>
            <ActionFeedback message={action.message} details={action.details} />
            <div className="close-dialog-actions">
              <button
                disabled={
                  action.busy
                  || closingContainer.itemCount === 0
                  || !closingContainer.containerModel
                  || closingContainer.grossWeightGrams > closingContainer.containerModel.maxWeightGrams
                }
                onClick={() =>
                  action.run(async () => {
                    await mutate('/containers/' + enc(closingContainer.id) + '/close', post({}))
                    setClosingContainer(null)
                  })
                }
              >
                Подтвердить закрытие
              </button>
              <button disabled={action.busy} onClick={() => setClosingContainer(null)}>Отмена</button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}

function getAssignmentIssue(container: Container, shipment: Shipment): string | null {
  if (shipment.eligibilityStatus !== 'ELIGIBLE') {
    return `Проверка допуска не пройдена: ${shipment.eligibilityStatus}.`
  }
  if (container.status !== 'OPEN') return 'Добавлять отправления можно только в открытую ёмкость.'
  if (shipment.activeContainerId) return `Отправление уже включено в ёмкость ${shipment.activeContainerId}.`
  if (container.originOffice !== shipment.originOffice) return 'Ёмкость относится к другому ОПС.'
  if (!shipment.containerDirectionId || container.directionId !== shipment.containerDirectionId) {
    return 'Направление ёмкости не совпадает с рассчитанным маршрутом.'
  }
  if (!container.containerType || !container.containerModel) return 'Не загружены ограничения типа или модели ёмкости.'
  const type = container.containerType
  if (type.compatibleMailGroups.length
    && (!shipment.mailGroup || !type.compatibleMailGroups.includes(shipment.mailGroup))) {
    return `Тип ёмкости несовместим с группой ${shipment.mailGroup ?? 'отправления'}.`
  }
  if (type.compatibleMailTypes.length && !type.compatibleMailTypes.includes(shipment.mailType)) {
    return `Тип ёмкости несовместим с видом ${shipment.mailType}.`
  }
  if (container.grossWeightGrams + shipment.weightGrams > container.containerModel.maxWeightGrams) {
    return 'Добавление превысит предельную массу этой ёмкости.'
  }
  return null
}

export function DocumentJournal() {
  const [params] = useSearchParams()
  const id = params.get('id')
  const [number, setNumber] = useState('')
  const list = useLoad<Doc[]>(
    '/documents' + (number ? '?documentNumber=' + enc(number) : ''),
  )
  if (id) return <DocumentView key={id} id={id} />
  return (
    <section className="search-card">
      <h1>Журнал документов и печати</h1>
      <label>
        Поиск по номеру{' '}
        <input
          type="search"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
      </label>
      <p role="status">
        {list.error ||
          (!list.data
            ? 'Загрузка…'
            : list.data.length === 0
              ? 'Документы не найдены'
              : '')}
      </p>
      <ul>
        {list.data?.map((d) => (
          <li key={d.id}>
            <Link to={'/documents?id=' + enc(d.id)}>
              {d.documentType === 'FORM_23A' ? 'Форма 23а' : 'Ярлык'} №{' '}
              {d.documentNumber || d.id}
            </Link>{' '}
            · версия {d.version} · {d.status}
          </li>
        ))}
      </ul>
      <Link to="/documents/samples">Демонстрационные образцы</Link>
    </section>
  )
}

function readSnapshot(content: string | null) {
  try {
    return content ? JSON.parse(content) : null
  } catch {
    return null
  }
}

function DocumentView({ id }: { id: string }) {
  const navigate = useNavigate()
  const doc = useLoad<Doc>('/documents/' + enc(id))
  const jobs = useLoad<Job[]>('/documents/' + enc(id) + '/print-attempts')
  const action = useAction()
  const [pending, setPending] = useState(false)
  const [reason, setReason] = useState('')
  const d = doc.data
  if (!d) return <p role="status">{doc.error || 'Загрузка документа…'}</p>
  const currentDocument = d
  const content = readSnapshot(currentDocument.content)
  const label = currentDocument.documentType === 'CONTAINER_LABEL'
  const printable = label
    ? typeof content?.barcode === 'string'
    : Array.isArray(content?.containers)
  const canRegenerate = label
    ? Boolean(currentDocument.containerId)
    : Boolean(currentDocument.batchId && currentDocument.containerIds.length)
  async function regenerate() {
    const body = label
      ? { documentType: 'CONTAINER_LABEL', containerId: currentDocument.containerId }
      : { documentType: 'FORM_23A', batchId: currentDocument.batchId, containerIds: currentDocument.containerIds }
    const next = await request<Document>('/documents/generate', post(body))
    navigate('/documents?id=' + enc(next.id))
  }
  async function record(result: 'SUCCESS' | 'ERROR') {
    await request(
      '/documents/' + enc(id) + '/print-attempts',
      post({ result, errorMessage: result === 'ERROR' ? reason.trim() : null }),
    )
    setPending(false)
    setReason('')
    doc.reload()
    jobs.reload()
  }
  return (
    <section className="postal-preview">
      <div className="postal-controls">
        <Link to="/documents">К журналу</Link>
        <h1>Документ № {d.documentNumber}</h1>
        <p>
          Версия {d.version} · {d.status}
        </p>
        {d.status === 'SUPERSEDED' && (
          <div className="document-stale-warning" role="alert">
            <strong>Эта версия устарела.</strong>
            <span>Сформируйте новую версию из текущих данных ёмкости или партии.</span>
            {canRegenerate && (
              <button disabled={action.busy} onClick={() => action.run(regenerate)}>
                Сформировать актуальную версию
              </button>
            )}
          </div>
        )}
        {printable && d.status !== 'SUPERSEDED' && !pending && (
          <button
            onClick={() => {
              window.print()
              setPending(true)
            }}
          >
            Печать
          </button>
        )}
        {pending && (
          <fieldset disabled={action.busy}>
            <legend>Результат печати</legend>
            <button onClick={() => action.run(() => record('SUCCESS'))}>
              Напечатано
            </button>
            <label>
              Причина ошибки{' '}
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
              disabled={!reason.trim()}
              onClick={() => action.run(() => record('ERROR'))}
            >
              Записать ошибку
            </button>
            <button onClick={() => setPending(false)}>Отмена</button>
          </fieldset>
        )}
        <ActionFeedback message={action.message || jobs.error || ''} details={action.details} />
        <h2>История печати</h2>
        {jobs.data?.length === 0 && <p>Попыток пока нет.</p>}
        <ul>
          {jobs.data?.map((j) => (
            <li key={j.id}>
              № {j.attemptNumber} · {j.attemptedAt} · {j.result}{' '}
              {j.errorMessage}
            </li>
          ))}
        </ul>
      </div>
      {!printable ? (
        <p>
          У этой версии нет полного снимка для печати. Сформируйте документ из
          закрытой ёмкости.
        </p>
      ) : label ? (
        <LabelTemplate data={content as LabelData} />
      ) : (
        <InvoiceTemplate
          data={{ ...content, number: d.documentNumber } as InvoiceData}
        />
      )}
    </section>
  )
}

export function History() {
  const [query, setQuery] = useState('')
  const list = useLoad<
    {
      id: string
      objectType: string
      objectId: string
      eventType: string
      occurredAt: string
      description: string | null
    }[]
  >('/history?q=' + enc(query))
  const [entityQuery, setEntityQuery] = useState({
    barcode: '',
    containerId: '',
    documentNumber: '',
    directionId: '',
    status: '',
    dateFrom: '',
    dateTo: '',
  })
  const [entityUrl, setEntityUrl] = useState<string | null>(null)
  const [entityResult, setEntityResult] = useState<{
    shipments: { items: Array<Record<string, unknown>>; total: number }
    containers: { items: Array<Record<string, unknown>>; total: number }
    documents: { items: Array<Record<string, unknown>>; total: number }
  } | null>(null)
  const [entityLoading, setEntityLoading] = useState(false)
  const [entityError, setEntityError] = useState('')

  function updateEntityQuery(field: keyof typeof entityQuery, value: string) {
    setEntityQuery((current) => ({ ...current, [field]: value }))
  }

  useEffect(() => {
    if (!entityUrl) return
    const controller = new AbortController()
    request<typeof entityResult>(entityUrl, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setEntityResult(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setEntityError(error instanceof Error ? error.message : 'Не удалось выполнить поиск')
          setEntityResult(null)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setEntityLoading(false)
      })
    return () => controller.abort()
  }, [entityUrl])

  function submitEntitySearch(event: FormEvent) {
    event.preventDefault()
    const params = new URLSearchParams()
    Object.entries(entityQuery).forEach(([key, value]) => {
      if (value.trim()) params.set(key, value.trim())
    })
    if (!params.toString()) {
      setEntityError('Укажите хотя бы один критерий поиска')
      setEntityResult(null)
      return
    }
    setEntityLoading(true)
    setEntityError('')
    setEntityResult(null)
    setEntityUrl('/search?' + params.toString())
  }

  return (
    <section className="search-card">
      <h1>Журнал действий</h1>
      <section className="entity-search" aria-labelledby="entity-search-title">
        <h2 id="entity-search-title">Поиск по отправлениям, ёмкостям и документам</h2>
        <form className="entity-search-form" onSubmit={submitEntitySearch}>
          <label>ШИ<input value={entityQuery.barcode} onChange={(e) => updateEntityQuery('barcode', e.target.value)} /></label>
          <label>Ёмкость<input value={entityQuery.containerId} onChange={(e) => updateEntityQuery('containerId', e.target.value)} /></label>
          <label>Номер документа<input value={entityQuery.documentNumber} onChange={(e) => updateEntityQuery('documentNumber', e.target.value)} /></label>
          <label>Направление<input value={entityQuery.directionId} onChange={(e) => updateEntityQuery('directionId', e.target.value)} /></label>
          <label>Статус
            <select value={entityQuery.status} onChange={(e) => updateEntityQuery('status', e.target.value)}>
              <option value="">Все</option>
              <option value="RECEIVED">Получено</option>
              <option value="FOUND">Найдено</option>
              <option value="VERIFIED">Проверено</option>
              <option value="ASSIGNED">В ёмкости</option>
              <option value="BLOCKED">Заблокировано</option>
              <option value="NEEDS_REVIEW">Требует проверки</option>
              <option value="DISPATCHED">Передано</option>
              <option value="OPEN">Ёмкость открыта</option>
              <option value="CLOSED">Ёмкость закрыта</option>
              <option value="DOCUMENTED">Есть документ</option>
              <option value="GENERATED">Документ сформирован</option>
              <option value="PRINTED">Напечатан</option>
              <option value="SUPERSEDED">Устарел</option>
            </select>
          </label>
          <label>Дата от<input type="date" value={entityQuery.dateFrom} onChange={(e) => updateEntityQuery('dateFrom', e.target.value)} /></label>
          <label>Дата до<input type="date" value={entityQuery.dateTo} onChange={(e) => updateEntityQuery('dateTo', e.target.value)} /></label>
          <button type="submit" disabled={entityLoading}>{entityLoading ? 'Ищем…' : 'Найти'}</button>
        </form>
        {entityError && <p className="inline-message inline-error" role="alert">{entityError}</p>}
        {!entityLoading && !entityError && !entityResult && <p className="entity-search-empty">Укажите фильтр и выполните поиск.</p>}
        {entityResult && (
          <div className="entity-search-results" aria-live="polite">
            <SearchResultGroup title="Отправления" items={entityResult.shipments.items} empty={entityResult.shipments.total === 0}
              renderItem={(item) => <><strong>{String(item.barcode)}</strong> · {String(item.status)} · маршрут {String(item.containerDirectionId ?? '—')}</>} />
            <SearchResultGroup title="Ёмкости" items={entityResult.containers.items} empty={entityResult.containers.total === 0}
              renderItem={(item) => <><strong>{String(item.barcode ?? item.id)}</strong> · {String(item.status)} · направление {String(item.directionId ?? '—')}</>} />
            <SearchResultGroup title="Документы" items={entityResult.documents.items} empty={entityResult.documents.total === 0}
              renderItem={(item) => <Link to={'/documents?id=' + enc(String(item.id))}><strong>{String(item.documentNumber ?? item.id)}</strong></Link>} />
          </div>
        )}
      </section>
      <label>
        Поиск по объекту, описанию или дате{' '}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <p role="status">
        {list.error ||
          (!list.data
            ? 'Загрузка…'
            : list.data.length === 0
              ? 'События не найдены'
              : 'Последние события: ' + list.data.length)}
      </p>
      <ul>
        {list.data?.map((event) => (
          <li key={event.id}>
            {event.occurredAt} · {event.description || event.eventType} ·{' '}
            {event.objectType === 'DOCUMENT' ? (
              <Link to={'/documents?id=' + enc(event.objectId)}>
                {event.objectId}
              </Link>
            ) : (
              event.objectId
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
