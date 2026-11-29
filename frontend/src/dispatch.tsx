import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiRequestError, request } from './shipments/api'
import { InvoiceTemplate, LabelTemplate } from './documents/templates'
import type { InvoiceData, LabelData } from './documents/templates'
import './documents/print.css'

const enc = encodeURIComponent
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })
type Container = {
  id: string
  barcode: string | null
  status: string
  directionId: string
  originOffice: string
  grossWeightGrams: number
  items: { id: string; shipment: { barcode: string } | null }[]
}
type Doc = {
  id: string
  documentNumber: string | null
  version: number
  status: string
  documentType: string
  content: string | null
}
type Route = {
  status: string
  message?: string
  containerDirectionId?: string
  invoiceDirectionId?: string
}
type Job = {
  id: string
  attemptNumber: number
  attemptedAt: string
  result: string
  errorMessage: string | null
}

function useLoad<T>(url: string) {
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{
    url: string
    revision: number
    data?: T
    error?: string
  }>({ url: '', revision: -1 })
  useEffect(() => {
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
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError &&
          e.status === 404 &&
          e.message.includes('/close')
          ? 'Сервис закрытия B6 ещё не подключён.'
          : e instanceof Error
            ? e.message
            : 'Ошибка операции',
      )
    } finally {
      setBusy(false)
    }
  }
  return { busy, message, setMessage, run }
}

export function Containers() {
  const [params, setParams] = useSearchParams()
  const shipmentId = params.get('shipment') || ''
  const list = useLoad<Container[]>('/containers')
  const action = useAction()
  const [route, setRoute] = useState<Route | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [batch, setBatch] = useState('')
  async function mutate(path: string, init: RequestInit) {
    await request(path, init)
    list.reload()
    action.setMessage('Изменения сохранены')
  }
  async function generate(body: unknown) {
    const doc = await request<Doc>('/documents/generate', post(body))
    setParams({ document: doc.id })
  }
  const generated = params.get('document')
  if (generated) return <DocumentView key={generated} id={generated} />
  return (
    <section className="search-card">
      <h1>Комплектация ёмкостей</h1>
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
      <p role="status">
        {action.message || list.error || (!list.data ? 'Загрузка…' : '')}
      </p>
      {list.data?.length === 0 && <p>Ёмкостей пока нет.</p>}
      {list.data?.map((c) => {
        const open = c.status === 'OPEN' || c.status === 'READY_TO_CLOSE'
        return (
          <article className="operation-panel" key={c.id}>
            <h2>{c.barcode || c.id}</h2>
            <p>
              {c.status} · {c.originOffice} → {c.directionId} · Брутто{' '}
              {c.grossWeightGrams} г
            </p>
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
                  <button
                    disabled={action.busy}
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
                )}
                <button
                  disabled={action.busy}
                  onClick={() =>
                    action.run(() =>
                      mutate('/containers/' + enc(c.id) + '/close', post({})),
                    )
                  }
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
    </section>
  )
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
  const doc = useLoad<Doc>('/documents/' + enc(id))
  const jobs = useLoad<Job[]>('/documents/' + enc(id) + '/print-attempts')
  const action = useAction()
  const [pending, setPending] = useState(false)
  const [reason, setReason] = useState('')
  const d = doc.data
  if (!d) return <p role="status">{doc.error || 'Загрузка документа…'}</p>
  const content = readSnapshot(d.content)
  const label = d.documentType === 'CONTAINER_LABEL'
  const printable = label
    ? typeof content?.barcode === 'string'
    : Array.isArray(content?.containers)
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
        <p role="status">{action.message || jobs.error}</p>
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
  return (
    <section className="search-card">
      <h1>Журнал действий</h1>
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
