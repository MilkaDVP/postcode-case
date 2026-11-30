import { useLayoutEffect, useRef } from 'react'
import JsBarcode from 'jsbarcode'

export type LabelData = {
  barcode: string
  category: string
  marking: string
  destinationIndex: string | null
  destination: string
  containerNumber: string | null
  seal: string | null
  grossGrams: number
  formedAt: string
  office: string
}

export type InvoiceRow = {
  barcode: string
  description: string
  destination: string
  grossGrams: number
}

export type InvoiceData = {
  number: string
  generatedAt?: string
  origin: string
  destination: string
  dispatch: string
  containers: InvoiceRow[]
  columns?: { code: string; label: string; count: number; weightGrams: number }[]
  classificationDiagnostics?: { containerId: string; barcode: string; reason: string }[]
  totalContainerCount?: number
  totalGrossGrams?: number
  totalContainerCountWords?: string
  totalShipmentCountWords?: string
  shipmentCountWords?: string
  rpoGroupCount?: number
  rpoGroupNetGrams?: number
  mailItems?: { barcode: string; grossWeightGrams: number }[]
  shipmentCount?: number
  openShipments: number | null
  openShipmentCountSupported?: boolean
  marks: { name: string; count: number }[]
  relatedDocuments: string[]
}

function kilograms(grams: number): string {
  return grams === 0 ? '' : (grams / 1000).toFixed(3).replace('.', ',')
}

function kilogramsAndGrams(grams: number): string {
  return `${Math.floor(grams / 1000)} кг ${String(grams % 1000).padStart(3, '0')} г`
}

function isBarcode(value: string): boolean {
  return /^[\x20-\x7e]{1,80}$/.test(value)
}

function Barcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    if (ref.current && isBarcode(value)) {
      JsBarcode(ref.current, value, { format: 'CODE128', height: 28, width: 1, fontSize: 10, margin: 4 })
    }
  }, [value])
  return isBarcode(value)
    ? <svg ref={ref} className="postal-barcode" aria-label={value} role="img" />
    : <strong>Проверьте идентификатор: {value || 'не указан'}</strong>
}

export function LabelTemplate({ data }: { data: LabelData }) {
  return <article className="postal-form postal-label">
    <header className="postal-label-heading">
      <strong>{data.category}</strong>
      <span>{data.marking || ' '}</span>
    </header>
    <section className="postal-label-destination">
      <span>Куда:</span>
      <strong>{[data.destinationIndex, data.destination].filter(Boolean).join(' ')}</strong>
    </section>
    <section className="postal-label-details">
      <div><span>Пломба №</span><strong>{data.seal ?? ''}</strong></div>
      <div><span>Тара №</span><strong>{data.containerNumber ?? ''}</strong></div>
      <div className="postal-label-weight"><span>Масса брутто</span><strong>{kilogramsAndGrams(data.grossGrams)}</strong></div>
      <div><span>Ёмкость № (ШИ ёмкости)</span><strong>{data.barcode}</strong></div>
    </section>
    <footer className="postal-label-footer">
      <Barcode value={data.barcode} />
      <div><span>{data.formedAt}</span><strong>{data.office}</strong><small>Дата и место формирования</small></div>
    </footer>
  </article>
}

export function InvoiceTemplate({ data }: { data: InvoiceData }) {
  const generatedAt = data.generatedAt
    ? new Date(data.generatedAt).toLocaleString('ru-RU')
    : ''
  return <article className="postal-form postal-invoice">
    <small>Демонстрационная форма ф.23-а</small>
    <h2>Накладная ф.23-а № {data.number}</h2>
    <Barcode value={data.number} />
    <dl>
      <dt>Из</dt><dd>{data.origin}</dd>
      <dt>В адрес</dt><dd>{data.destination}</dd>
    </dl>
    <aside className="postal-invoice-stamp">
      <strong>ф.23-а</strong>
      <span>{generatedAt || 'Дата и время формирования'}</span>
      <span>{data.destination}</span>
    </aside>
    <h3>Виды ёмкостей</h3>
    <p>{data.marks.map(({name, count}) => name + ' — ' + count).join(' · ') || '________________'}</p>
    <p>Почта отправлена: {data.dispatch === 'GROUND' ? 'Наземная пересылка' : data.dispatch === 'AIR' ? 'Авиа' : data.dispatch || '______ ч. ______ мин.'}</p>
    <h3>Количество ёмкостей, вес (кг)</h3>
    <table className="postal-invoice-summary">
      <thead><tr>{data.columns?.map((column) => <th key={column.code}>{column.label}</th>)}</tr></thead>
      <tbody><tr>{data.columns?.map((column) =>
        <td key={column.code}><strong>{column.count}</strong><br />{kilograms(column.weightGrams)}</td>
      )}</tr></tbody>
    </table>
    <div className="postal-invoice-totals">
      <strong>Всего ёмкостей:</strong> {data.totalContainerCount ?? data.containers.length}
      {' · '}<strong>Вес брутто:</strong> {kilograms(data.totalGrossGrams ?? data.containers.reduce((sum, row) => sum + row.grossGrams, 0))} кг
      {' · '}<strong>Группы РПО:</strong> {data.rpoGroupCount ?? 0}, нетто {kilograms(data.rpoGroupNetGrams ?? 0)} кг
      <br /><strong>РПО, пересылаемые открыто:</strong>{' '}
      {data.openShipmentCountSupported ? data.openShipments : 'нет данных в прототипе'}
      <br /><strong>Итого:</strong> ёмкостей {data.totalContainerCount ?? data.containers.length}
      {' ('}{data.totalContainerCountWords ?? 'не указано'}), отправлений {data.mailItems?.length ?? data.shipmentCount ?? 0}
      {' ('}{data.totalShipmentCountWords ?? data.shipmentCountWords ?? 'не указано'})
    </div>
    {!!data.classificationDiagnostics?.length && <aside className="postal-invoice-diagnostics">
      <strong>Требуется проверка классификации:</strong>
      <ul>{data.classificationDiagnostics.map((item) =>
        <li key={item.containerId}>{item.barcode}: {item.reason}</li>
      )}</ul>
    </aside>}
    <table>
      <thead><tr><th>№</th><th>ШИ ёмкости</th><th>Вложение</th><th>Направление</th><th>Брутто, кг</th></tr></thead>
      <tbody>{data.containers.map((row, i) =>
        <tr key={row.barcode}><td>{i + 1}</td><td>{row.barcode}</td><td>{row.description}</td><td>{row.destination}</td><td>{kilograms(row.grossGrams)}</td></tr>
      )}</tbody>
    </table>
    <h3>Вложенные почтовые вещи</h3>
    <table>
      <thead><tr><th>ШИ</th><th>Вес брутто, кг</th></tr></thead>
      <tbody>
        <tr><th>Общее количество</th><td>{data.mailItems?.length ?? data.shipmentCount}</td></tr>
        <tr><th>Вес брутто</th><td>{kilograms((data.mailItems ?? []).reduce((total, item) => total + item.grossWeightGrams, 0))}</td></tr>
        {(data.mailItems ?? []).map((item) =>
          <tr key={item.barcode}><td>{item.barcode}</td><td>{kilograms(item.grossWeightGrams)}</td></tr>
        )}
      </tbody>
    </table>
    <footer>
      <p>ДШК: не формируется — нормативная полезная нагрузка не согласована.</p>
      <p>Сопроводительные накладные: {data.relatedDocuments.join(', ') || '—'}</p>
      <p>СИП v.0.1.0 · демонстрационные данные</p>
      <p>Отправил __________________　 Принял __________________</p>
    </footer>
  </article>
}
