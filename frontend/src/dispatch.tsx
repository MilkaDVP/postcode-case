import './container-details.css'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiRequestError, request } from './shipments/api'
import { InvoiceTemplate, LabelTemplate } from './documents/templates'
import type { InvoiceData, LabelData } from './documents/templates'
import type {
  ContainerCatalog,
  ContainerDetails,
  UpdateContainerRequest,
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

const labels: Record<string, string> = {
  OPEN: 'Открыта', CLOSED: 'Закрыта', DRAFT: 'Черновик', READY_TO_CLOSE: 'Готова к закрытию',
  DOCUMENTED: 'Документы оформлены', DISPATCHED: 'Передано водителю', GENERATED: 'Сформирован',
  PRINTED: 'Напечатан', PRINT_PENDING: 'Ожидает печати', PRINT_ERROR: 'Ошибка печати',
  NOT_CREATED: 'Не создан', SUPERSEDED: 'Устарел', VERIFIED: 'Проверено', ASSIGNED: 'В ёмкости',
  RECEIVED: 'Получено', FOUND: 'Найдено', BLOCKED: 'Заблокировано', NEEDS_REVIEW: 'Требует проверки',
  CREATED: 'Создание', UPDATED: 'Изменение', STATUS_CHANGED: 'Изменение статуса', SEARCHED: 'Поиск',
  ELIGIBILITY_CHECKED: 'Проверка допуска', DOCUMENT_GENERATED: 'Формирование документа',
  PRINT_ATTEMPTED: 'Попытка печати', SUCCESS: 'Успешно', ERROR: 'Ошибка',
}
const labelFor = (code: string) => labels[code] ?? code
const docTitle = (doc: Document) =>
  `${doc.documentType === 'FORM_23A' ? 'Форма 23а' : 'Ярлык'} № ${doc.documentNumber || doc.id} · версия ${doc.version} · ${labelFor(doc.status)}`
const grams = (value: number) => `${value.toLocaleString('ru-RU')} г`

function contentsLabel(container: Container) {
  const types = [...new Set(container.items.map(item => item.shipment?.mailType ||
    (item.childContainer ? 'Вложенная ёмкость' : 'Вид не определён')))]
  return types.join(', ') || 'Пока нет вложений'
}
type JournalEvent = { operatorName?: string | null; id: string; occurredAt: string; description: string | null; eventType: string }
type ContainerMatch = Container & { documents: Document[]; events: JournalEvent[] }
type Matches<T> = { items: T[]; total: number }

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
  function clearFeedback() {
    setMessage('')
    setDetails(null)
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    clearFeedback()
    try {
      await action()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Ошибка операции')
      setDetails(e instanceof ApiRequestError ? e.details : null)
    } finally {
      setBusy(false)
    }
  }
  return { busy, message, details, setMessage, clearFeedback, run }
}

function SearchResultGroup<T extends { id: string }>({
  title,
  items,
  total,
  renderItem,
}: {
  title: string
  items: T[]
  total: number
  renderItem: (item: T) => ReactNode
}) {
  return (
    <section className="entity-search-group">
      <h3>{title} · {total}</h3>
      {total > items.length && <p>Показаны первые {items.length}. Уточните фильтры.</p>}
      {total === 0 ? <p>Не найдено</p> : (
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
  const paperwork = params.get('view') === 'documents'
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
  const [editingContainer, setEditingContainer] = useState<Container | null>(null)
  const catalog = useLoad<ContainerCatalog>(editingContainer ? '/containers/catalog' : null)
  const activeDialog = closingContainer ?? editingContainer
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (activeDialog && !dialog.current?.open) dialog.current?.showModal()
  }, [activeDialog])
  const [containerNumber, setContainerNumber] = useState('')
  const [sealNumber, setSealNumber] = useState('')
  const [typeId, setTypeId] = useState('')
  const [modelId, setModelId] = useState('')
  const models = catalog.data?.models.filter(model => model.containerTypeId === typeId) ?? []
  const model = models.find(item => item.id === modelId)
  const revisedMass = model && editingContainer ? model.tareWeightGrams + editingContainer.contentsWeightGrams : null
  const shipment = shipmentLoad.data
  async function mutate(path: string, init: RequestInit) {
    await request(path, init)
    list.reload()
    shipmentLoad.reload()
    action.setMessage('Изменения сохранены')
  }
  async function autoAssign() {
    const { container, created } = await request<{ container: Container; created: boolean }>(
      '/containers/auto-assign', post({ shipmentId }),
    )
    list.reload()
    shipmentLoad.reload()
    action.setMessage(`Отправление ${shipmentBarcode} вложено в ${created ? 'новую' : 'открытую'} ёмкость ${container.barcode || container.id}. Брутто ${container.grossWeightGrams} г.`)
  }
  async function generate(body: unknown) {
    const doc = await request<Document>('/documents/generate', post(body))
    setParams(paperwork ? { view: 'documents', document: doc.id } : { document: doc.id })
  }
  const generated = params.get('document')
  if (generated) return <DocumentView key={generated} id={generated} />
  return (
    <section className="search-card">
      <h1>{paperwork ? 'Оформление документов' : 'Комплектация ёмкостей'}</h1>
      {paperwork && <Link to="/documents">К журналу документов</Link>}
      {shipmentId && (
        <p className="container-shipment-context" role="status">
          {shipmentLoad.error
            ? `Не удалось загрузить отправление: ${shipmentLoad.error}`
            : shipment
              ? `Отправление ${shipment.barcode} · ${shipment.weightGrams.toLocaleString('ru-RU')} г · маршрут ${shipment.containerDirectionId ?? 'не определён'}`
              : 'Загружаем данные отправления…'}
        </p>
      )}
      {shipmentId && !shipment?.activeContainerId && (
        <div className="action-bar">
          <button
            className="primary-action"
            disabled={action.busy || Boolean(shipmentBarcode && !shipment) || !!shipment?.activeContainerId}
            onClick={() => action.run(autoAssign)}
          >
            Подобрать и вложить
          </button>{' '}
          <button
            disabled={action.busy || Boolean(shipmentBarcode && !shipment) || !!shipment?.activeContainerId}
            onClick={() => action.run(async () => {
              setRoute(await request<Route>('/routing/resolve', post({ shipmentId })))
              shipmentLoad.reload()
            })}
          >
            Проверить направление
          </button>
        </div>
      )}
      {shipment?.activeContainerId && <p role="status" className="subtle">
        Отправление уже в ёмкости {list.data?.find(item => item.id === shipment.activeContainerId)?.barcode ?? shipment.activeContainerId}.
      </p>}
      {route && <p role="status">
        {route.status === 'RESOLVED'
          ? `Направление ёмкости ${route.containerDirectionId} · направление накладной ${route.invoiceDirectionId}`
          : route.message}{' '}
        {route.status === 'NOT_FOUND' && shipmentBarcode &&
          <Link to={'/?barcode=' + enc(shipmentBarcode)}>Открыть карточку отправления</Link>}
      </p>}
      <ActionFeedback
        message={activeDialog ? '' : action.message || list.error || (!list.data ? 'Загрузка…' : '')}
        details={activeDialog ? null : action.details}
      />
      {list.data?.length === 0 && <p>Ёмкостей пока нет.</p>}
      {paperwork && !!list.data?.length && !list.data.some(c => ['CLOSED', 'DOCUMENTED'].includes(c.status)) &&
        <p>Для оформления документов сначала закройте ёмкость.</p>}
      {list.data?.filter(c => !paperwork || ['CLOSED', 'DOCUMENTED'].includes(c.status)).map((c) => {
        const open = c.status === 'OPEN' || c.status === 'READY_TO_CLOSE'
        const maxWeight = c.containerModel?.maxWeightGrams ?? 0
        const assigned = list.data?.find(container => container.id === shipment?.activeContainerId)
        const assignmentIssue = shipment
          ? getAssignmentIssue(c, shipment, assigned?.barcode)
          : shipmentId
            ? 'Дождитесь загрузки отправления и повторите выбор.'
            : 'Сначала найдите отправление.'
        return (
          <article className="operation-panel" key={c.id}>
            <div className="section-bar">
              <div><h2>{c.barcode || c.id}</h2><p className="subtle">{c.originOffice} → {c.directionId}</p></div>
              <span className="state-tag" data-state={c.status}>{labelFor(c.status)}</span>
            </div>
            <div className="capacity-summary">
              <span>Масса брутто</span>
              <strong>{grams(c.grossWeightGrams)}{maxWeight > 0 && ` из ${grams(maxWeight)}`}</strong>
              {maxWeight > 0 && <progress aria-label="Заполнение по массе" max={maxWeight} value={c.grossWeightGrams} />}
            </div>
            <details className="container-requisites">
              <summary>Реквизиты тары</summary>
            <dl className="container-facts">
              <div><dt>Вид ёмкости</dt><dd>{c.containerType?.name ?? c.containerTypeId}</dd></div>
              <div><dt>Модель тары</dt><dd>{c.containerModel?.name ?? c.containerModelId}</dd></div>
              <div><dt>Виды вложений</dt><dd>{contentsLabel(c)}</dd></div>
              <div><dt>Номер тары</dt><dd>{c.containerNumber || '—'}</dd></div>
              <div><dt>Номер пломбы</dt><dd>{c.sealNumber || '—'}</dd></div>
              <div><dt>Категория / вложение</dt><dd>{c.category ?? 'Не определена'} · {c.attachmentType ?? 'не определено'}</dd></div>
              <div><dt>Отметки</dt><dd>{c.markings.join(', ') || 'Нет'}</dd></div>
              <div><dt>Масса тары</dt><dd>{c.tareWeightGrams.toLocaleString('ru-RU')} г</dd></div>
              <div><dt>Масса вложений</dt><dd>{c.contentsWeightGrams.toLocaleString('ru-RU')} г</dd></div>
              <div><dt>Предел брутто</dt><dd>{maxWeight ? `${maxWeight.toLocaleString('ru-RU')} г` : 'Не задан'}</dd></div>
              <div><dt>Вложений</dt><dd>{c.itemCount}</dd></div>
            </dl>
            </details>
            {(c.classificationDiagnostic || c.classificationBlocksClosing) && (
              <div className="classification-note" data-blocking={c.classificationBlocksClosing} role="note">
                <strong>{c.classificationBlocksClosing ? 'Уточните категорию перед закрытием' : 'Категория не определена'}</strong>
                <span>{c.classificationBlocksClosing
                  ? [c.classificationDiagnostic, 'Проверьте вид тары и состав.'].filter(Boolean).join(' ')
                  : 'Справочная отметка. Она не блокирует закрытие.'}</span>
              </div>
            )}
            <h3 className="list-heading">Состав <span>{c.itemCount}</span></h3>
            {c.items.length === 0 && <p className="subtle">Ёмкость пока пуста.</p>}
            <ul className="record-list container-items" role="list">
              {c.items.map((i) => (
                <li key={i.id} className="record-row container-item">
                  {i.shipment ? (
                    <><Link className="record-title" to={'/?barcode=' + enc(i.shipment.barcode)}>{i.shipment.barcode}</Link><span className="subtle">{i.shipment.mailType}</span><span>{grams(i.shipment.weightGrams)}</span></>
                  ) : i.childContainer?.barcode ?? i.id}
                  {open && (
                    <button
                      className="danger-action"
                      aria-label={`Исключить ${i.shipment?.barcode ?? i.childContainer?.barcode ?? i.id}`}
                      disabled={action.busy}
                      onClick={() =>
                        action.run(() =>
                          mutate(
                            '/containers/' + enc(c.id) + '/items/'  + enc(i.id),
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
            <div className="action-bar container-actions">
            {open ? (
              <>
                {shipmentId && !shipment?.activeContainerId && (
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
                  onClick={() => {
                    setContainerNumber(c.containerNumber ?? '')
                    setSealNumber(c.sealNumber ?? '')
                    setTypeId(c.containerTypeId)
                    setModelId(c.containerModelId)
                    action.clearFeedback()
                    setEditingContainer(c)
                  }}
                >
                  Изменить реквизиты тары
                </button>{' '}
                <button
                  className={shipmentId && !shipment?.activeContainerId ? undefined : "primary-action"}
                  disabled={action.busy}
                  onClick={() => {
                    setContainerNumber(c.containerNumber ?? '')
                    setSealNumber(c.sealNumber ?? '')
                    action.clearFeedback()
                    setClosingContainer(c)
                  }}
                >
                  Закрыть ёмкость
                </button>
              </>
            ) : (
              ['CLOSED', 'DOCUMENTED'].includes(c.status) && (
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
            </div>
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
          <p className="container-constraint">Введите учётный номер партии, чтобы найти накладную и повторно сформировать её при необходимости.</p>
          <button className="primary-action" disabled={action.busy || !batch.trim()}>
            Сформировать ф.23а
          </button>
        </form>
      )}
      {closingContainer && (
        <dialog ref={dialog} className="close-dialog" aria-labelledby="close-dialog-title" onCancel={event => {
          if (action.busy) event.preventDefault()
          else setClosingContainer(null)
        }}>
            <h2 id="close-dialog-title">Закрыть ёмкость</h2>
            <p className="subtle">{closingContainer.barcode || closingContainer.id} · Вложений {closingContainer.itemCount}</p>
            <div className="close-summary">
              <strong>Масса брутто</strong>
              <span>{grams(closingContainer.grossWeightGrams)}
                {closingContainer.containerModel ? ` из ${grams(closingContainer.containerModel.maxWeightGrams)}` : ' · модель не найдена'}</span>
            </div>
            {closingContainer.itemCount === 0 && <p role="status">Добавьте хотя бы одно отправление.</p>}
            <ActionFeedback message={action.message} details={action.details} />
            {action.details != null && <p>Вернитесь к составу и устраните указанную причину. Если проблема во вложении, исправьте его данные или исключите отправление из ёмкости.</p>}
            <div className="close-fields">
              <label>Номер тары <input value={containerNumber} onChange={e => setContainerNumber(e.target.value)} /></label>
              <label>Номер пломбы <input value={sealNumber} onChange={e => setSealNumber(e.target.value)} /></label>
            </div>
            <div className="close-dialog-actions">
              <button
                className="primary-action"
                disabled={
                  action.busy
                  || closingContainer.itemCount === 0
                  || !closingContainer.containerModel
                  || closingContainer.grossWeightGrams > closingContainer.containerModel.maxWeightGrams
                }
                onClick={() =>
                  action.run(async () => {
                    await mutate('/containers/' + enc(closingContainer.id) + '/close', post({
                      containerNumber: containerNumber.trim() || undefined,
                      sealNumber: sealNumber.trim() || undefined,
                    }))
                    setClosingContainer(null)
                  })
                }
              >
                Подтвердить закрытие
              </button>
              <button disabled={action.busy} onClick={() => { action.clearFeedback(); setClosingContainer(null) }}>Вернуться к составу</button>
            </div>
        </dialog>
      )}
      {editingContainer && (
        <dialog ref={dialog} className="close-dialog" aria-labelledby="container-details-title" onCancel={event => {
          if (action.busy) event.preventDefault()
          else setEditingContainer(null)
        }}>
          <h2 id="container-details-title">Реквизиты ёмкости</h2>
          <p>{editingContainer.barcode || editingContainer.id} · {editingContainer.directionId}</p>
          <p>Виды вложений · {contentsLabel(editingContainer)}</p>
          <p className="container-constraint">Вид вложения берётся из карточки отправления. Чтобы исправить его, исключите отправление из ёмкости, измените данные и вложите снова.</p>
          <form className="container-details-form" onSubmit={event => {
            event.preventDefault()
            if (!model) return
            const details: UpdateContainerRequest = {
              containerTypeId: typeId,
              containerModelId: model.id,
              containerNumber: containerNumber.trim() || null,
              sealNumber: sealNumber.trim() || null,
            }
            void action.run(async () => {
              await mutate('/containers/' + enc(editingContainer.id), { ...post(details), method: 'PATCH' })
              setEditingContainer(null)
            })
          }}>
            <label>Вид ёмкости
              <select value={typeId} disabled={!catalog.data || action.busy} onChange={event => {
                const nextType = event.target.value
                setTypeId(nextType)
                setModelId(catalog.data?.models.find(item => item.containerTypeId === nextType)?.id ?? '')
              }}>
                {catalog.data?.types.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Модель тары
              <select value={modelId} disabled={!models.length || action.busy} onChange={event => setModelId(event.target.value)}>
                {models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Номер тары <input value={containerNumber} disabled={action.busy} onChange={event => setContainerNumber(event.target.value)} /></label>
            <label>Номер пломбы <input value={sealNumber} disabled={action.busy} onChange={event => setSealNumber(event.target.value)} /></label>
            {model && revisedMass !== null && <p role="status">Расчёт массы · {grams(revisedMass)} из {grams(model.maxWeightGrams)}. Тара {grams(model.tareWeightGrams)}.</p>}
            <ActionFeedback message={action.message || catalog.error || (!catalog.data ? 'Загружаем справочник тары…' : '')} details={action.details} />
            <div className="close-dialog-actions">
              <button type="submit" className="primary-action" disabled={!model || action.busy}>Сохранить реквизиты</button>
              <button type="button" disabled={action.busy} onClick={() => setEditingContainer(null)}>Отмена</button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  )
}

function getAssignmentIssue(container: Container, shipment: Shipment, assignedBarcode?: string | null): string | null {
  if (shipment.eligibilityStatus !== 'ELIGIBLE') {
    return `Проверка допуска не пройдена. Откройте карточку отправления и проверьте причины.`
  }
  if (container.status !== 'OPEN') return 'Добавлять отправления можно только в открытую ёмкость.'
  if (shipment.activeContainerId) return assignedBarcode ? `Отправление уже в ёмкости ${assignedBarcode}.` : 'Отправление уже вложено в другую ёмкость.'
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
  const [params, setParams] = useSearchParams()
  const id = params.get('id')
  const number = params.get('number') ?? ''
  const list = useLoad<Doc[]>(
    '/documents' + (number ? '?documentNumber=' + enc(number) : ''),
  )
  if (id) return <DocumentView key={id} id={id} />
  return (
    <section className="search-card">
      <div className="section-bar page-title">
        <h1>Документы</h1>
        <Link className="primary-action" to="/containers?view=documents">Оформить документы</Link>
      </div>
      <div className="section-bar document-toolbar">
        <label className="field-control">
          Номер документа
          <input type="search" value={number} placeholder="Поиск по номеру"
            onChange={(e) => setParams(e.target.value ? { number: e.target.value } : {}, { replace: true })} />
        </label>
        <Link className="secondary-link" to="/documents/samples">Демонстрационные образцы</Link>
      </div>
      {(!list.data?.length || list.error) && <p className="subtle" role="status">
        {list.error || (list.data ? 'Документы не найдены.' : 'Загружаем документы…')}
      </p>}
      <ul className="record-list document-list" role="list">
        {list.data?.map((d) => (
          <li key={d.id} className="record-row document-row">
            <div className="record-identity">
              <strong>{d.documentType === 'FORM_23A' ? 'Накладная ф.23а' : 'Ярлык ёмкости'}</strong>
              <span className="subtle">№ {d.documentNumber || d.id}</span>
            </div>
            <span className="subtle">Версия {d.version}</span>
            <span className="state-tag" data-state={d.status}>{labelFor(d.status)}</span>
            <Link className="secondary-link" aria-label={`Открыть ${docTitle(d)}`}
              to={'/documents?' + new URLSearchParams({ id: d.id, ...(number ? { number } : {}) })}>Открыть <span aria-hidden="true">→</span></Link>
          </li>
        ))}
      </ul>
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
  const location = useLocation()
  const historySearch = location.state?.historySearch
  const [params] = useSearchParams()
  const doc = useLoad<Doc>('/documents/' + enc(id))
  const jobs = useLoad<Array<Job & { operatorName?: string | null }>>('/documents/' + enc(id) + '/print-attempts')
  const action = useAction()
  const [pending, setPending] = useState(false)
  const [reason, setReason] = useState('')
  const [reportError, setReportError] = useState(false)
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
    navigate('/documents?id=' + enc(next.id), { state: location.state })
  }
  async function record(result: 'SUCCESS' | 'ERROR') {
    await request(
      '/documents/' + enc(id) + '/print-attempts',
      post({ result, errorMessage: result === 'ERROR' ? reason.trim() : null }),
    )
    setPending(false)
    setReason('')
    setReportError(false)
    doc.reload()
    jobs.reload()
  }
  return (
    <section className="postal-preview">
      <div className="postal-controls">
        {typeof historySearch === 'string'
          ? <Link to={{ pathname: '/history', search: historySearch }}>К истории</Link>
          : <Link to={params.has('number') ? '/documents?number=' + enc(params.get('number')!) : '/documents'}>К журналу документов</Link>}
        <div className="section-bar document-title">
          <div><h1>{label ? 'Ярлык ёмкости' : 'Накладная ф.23а'}</h1><p className="subtle">№ {d.documentNumber} · Версия {d.version}</p></div>
          <span className="state-tag" data-state={d.status}>{labelFor(d.status)}</span>
        </div>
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
        {!d.dispatched && !label && d.status !== 'SUPERSEDED' && (d.status !== 'PRINTED' || d.pendingLabels.length > 0) && (
          <section className="dispatch-checklist" aria-label="Что осталось перед передачей">
            <strong>Что осталось перед передачей</strong>
            <ul className="record-list" role="list">
              {d.status !== 'PRINTED' && <li>Распечатайте эту накладную и подтвердите печать.</li>}
              {d.pendingLabels.map(item => (
                <li key={item.containerId}>
                  <Link to={item.documentId ? '/documents?id=' + enc(item.documentId) : '/containers?view=documents'}>
                    {item.documentId ? 'Открыть ярлык' : 'Сформировать ярлык'} ёмкости {item.barcode}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {printable && !d.dispatched && d.status !== 'SUPERSEDED' && !pending && (
          <button
            className={!pending && d.status !== 'PRINTED' ? 'primary-action' : undefined}
            onClick={() => {
              window.print()
              setPending(true)
            }}
          >
            Печать
          </button>
        )}
        {label && d.status === 'PRINTED' && !d.dispatched && !pending &&
          <Link className="primary-action" to="/containers?view=documents">Оформить накладную</Link>}
        {d.dispatched && <p role="status">Партия передана водителю</p>}
        {!label && !d.dispatched && d.status === 'PRINTED' && !pending && d.pendingLabels.length === 0 && (
          <button className="primary-action" disabled={action.busy} onClick={() => action.run(async () => {
            await request('/dispatch', post({ documentId: id }))
            doc.reload()
          })}>
            Передать партию водителю
          </button>
        )}
        {pending && (
          <fieldset className="print-feedback" disabled={action.busy}>
            <legend>Как прошла печать?</legend>
            {!reportError ? (
              <div className="action-bar">
                <button className="primary-action" onClick={() => action.run(() => record('SUCCESS'))}>Напечатано</button>
                <button onClick={() => setReportError(true)}>Сообщить об ошибке</button>
                <button onClick={() => setPending(false)}>Отмена</button>
              </div>
            ) : (
              <>
                <label className="field-control">Причина ошибки
                  <input value={reason} autoFocus onChange={e => setReason(e.target.value)} />
                </label>
                <div className="action-bar">
                  <button className="primary-action" disabled={!reason.trim()} onClick={() => action.run(() => record('ERROR'))}>Записать ошибку</button>
                  <button onClick={() => setReportError(false)}>Назад</button>
                </div>
              </>
            )}
          </fieldset>
        )}
        <ActionFeedback message={action.message || jobs.error || ''} details={action.details} />
        <h2>История печати</h2>
        {jobs.data?.length === 0 && <p>Попыток пока нет.</p>}
        <ul className="record-list print-history" role="list">
          {jobs.data?.map((j) => (
            <li key={j.id} className="record-row">
              № {j.attemptNumber} · {new Date(j.attemptedAt).toLocaleString('ru-RU')} · {labelFor(j.result)}{' '}
              {j.operatorName ? ` · ${j.operatorName}` : ''}{j.errorMessage ? ` · ${j.errorMessage}` : ''}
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
  const location = useLocation()
  const [filters, setFilters] = useSearchParams()
  const query = filters.get('q') ?? ''
  const criteria = new URLSearchParams(filters)
  criteria.delete('q')
  const entityUrl = criteria.size ? '/search?' + criteria : null
  const list = useLoad<
    {
      id: string
      objectType: string
      objectId: string
      objectLabel?: string
      eventType: string
      operatorName?: string | null
      occurredAt: string
      description: string | null
    }[]
  >('/history?q=' + enc(query))
  const [entityQuery, setEntityQuery] = useState({
    barcode: filters.get('barcode') ?? '',
    containerId: filters.get('containerId') ?? '',
    documentNumber: filters.get('documentNumber') ?? '',
    directionId: filters.get('directionId') ?? '',
    status: filters.get('status') ?? '',
    dateFrom: filters.get('dateFrom') ?? '',
    dateTo: filters.get('dateTo') ?? '',
  })
  const search = useLoad<{
    shipments: Matches<Shipment>
    containers: Matches<ContainerMatch>
    documents: Matches<Document>
  }>(entityUrl)
  const [validationError, setValidationError] = useState('')
  const entityResult = search.data
  const entityError = validationError || search.error
  const entityLoading = !!entityUrl && !entityResult && !entityError

  function updateEntityQuery(field: keyof typeof entityQuery, value: string) {
    setEntityQuery((current) => ({ ...current, [field]: value }))
  }

  function submitEntitySearch(event: FormEvent) {
    event.preventDefault()
    const params = new URLSearchParams()
    Object.entries(entityQuery).forEach(([key, value]) => {
      if (value.trim()) params.set(key, value.trim())
    })
    if (!params.toString()) {
      setValidationError('Укажите хотя бы один критерий поиска')
      setFilters(query ? { q: query } : {}, { replace: true })
      return
    }
    setValidationError('')
    const url = '/search?' + params.toString()
    if (url === entityUrl) search.reload()
    else {
      if (query) params.set('q', query)
      setFilters(params, { replace: true })
    }
  }

  return (
    <section className="search-card">
      <h1>Журнал действий</h1>
      <section className="entity-search" aria-labelledby="entity-search-title">
        <h2 id="entity-search-title">Найти отправление, ёмкость или документ</h2>
        <form className="entity-search-form" onSubmit={submitEntitySearch}>
          <label>ШИ<input value={entityQuery.barcode} onChange={(e) => updateEntityQuery('barcode', e.target.value)} /></label>
          <label>Ёмкость<input value={entityQuery.containerId} onChange={(e) => updateEntityQuery('containerId', e.target.value)} /></label>
          <label>Номер документа<input value={entityQuery.documentNumber} onChange={(e) => updateEntityQuery('documentNumber', e.target.value)} /></label>
          <details className="additional-filters" open={Boolean(filters.get('directionId') || filters.get('status') || filters.get('dateFrom') || filters.get('dateTo'))}>
            <summary>Дополнительные фильтры</summary>
            <div className="filter-grid">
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
              <option value="DRAFT">Черновик ёмкости</option>
              <option value="READY_TO_CLOSE">Готова к закрытию</option>
              <option value="NOT_CREATED">Документ не создан</option>
              <option value="PRINT_PENDING">Ожидает печати</option>
              <option value="PRINT_ERROR">Ошибка печати</option>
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
            </div>
          </details>
          <button type="submit" className="primary-action" disabled={entityLoading}>{entityLoading ? 'Ищем…' : 'Найти'}</button>
        </form>
        {entityError && <p className="inline-message inline-error" role="alert">{entityError}</p>}
        {!entityLoading && !entityError && !entityResult && <p className="entity-search-empty">Укажите фильтр и выполните поиск.</p>}
        {entityResult && (
          <div className="entity-search-results" aria-live="polite">
            <SearchResultGroup title="Отправления" items={entityResult.shipments.items} total={entityResult.shipments.total}
              renderItem={(item) => <><strong>{String(item.barcode)}</strong> · {labelFor(item.status)} · маршрут {String(item.containerDirectionId ?? '—')}</>} />
            <SearchResultGroup title="Ёмкости" items={entityResult.containers.items} total={entityResult.containers.total}
              renderItem={(item) => (
                <details>
                  <summary>{item.barcode || item.id} · {labelFor(item.status)} · {item.grossWeightGrams} г</summary>
                  <p>Направление {item.directionId} · Вложений {item.itemCount}</p>
                  <ul>{item.items.map(entry => <li key={entry.id}>{entry.shipment?.barcode ?? entry.childContainer?.barcode ?? entry.id}</li>)}</ul>
                  <h4>Связанные документы</h4>
                  {item.documents.length === 0 && <p>Документы ещё не сформированы.</p>}
                  <ul>{item.documents.map(doc => <li key={doc.id}><Link to={'/documents?id=' + enc(doc.id)} state={{ historySearch: location.search }}>
                    {docTitle(doc)}
                  </Link></li>)}</ul>
                  <h4>События обработки</h4>
                  {item.events.length === 0 && <p>Событий пока нет.</p>}
                  <ul>{item.events.map(event => <li key={event.id}>{new Date(event.occurredAt).toLocaleString('ru-RU')} · {event.description || labelFor(event.eventType)}{event.operatorName && ` · ${event.operatorName}`}</li>)}</ul>
                </details>
              )} />
            <SearchResultGroup title="Документы" items={entityResult.documents.items} total={entityResult.documents.total}
              renderItem={(item) => <Link to={'/documents?id=' + enc(item.id)} state={{ historySearch: location.search }}>{docTitle(item)}</Link>} />
          </div>
        )}
      </section>
      <section className="history-events" aria-labelledby="history-events-title">
        <div className="section-bar">
          <h2 id="history-events-title">Последние события</h2>
          <label className="field-control">Поиск по событиям
            <input type="search" value={query} placeholder="Объект, действие или дата"
              onChange={(e) => {
                const next = new URLSearchParams(criteria)
                if (e.target.value) next.set('q', e.target.value)
                setFilters(next, { replace: true })
              }} />
          </label>
        </div>
        {(!list.data?.length || list.error) && <p role="status" className="subtle">
          {list.error || (list.data ? 'События не найдены.' : 'Загружаем события…')}
        </p>}
        {!!list.data?.length && (
          <table className="events-table" role="table">
            <thead role="rowgroup"><tr role="row"><th scope="col">Время</th><th scope="col">Действие</th><th scope="col">Объект</th><th scope="col">Оператор</th></tr></thead>
            <tbody role="rowgroup">{list.data.map(event => (
              <tr key={event.id} role="row">
                <td role="cell"><time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString('ru-RU')}</time></td>
                <td role="cell">{event.description || labelFor(event.eventType)}</td>
                <td role="cell">{event.objectType === 'DOCUMENT' ? (
                  <Link to={'/documents?id=' + enc(event.objectId)} state={{ historySearch: location.search }}>{event.objectLabel ?? event.objectId}</Link>
                ) : event.objectLabel ?? event.objectId}</td>
                <td role="cell" className="subtle">{event.operatorName || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </section>
  )
}
