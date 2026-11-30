import { useLayoutEffect, useRef } from 'react'
import JsBarcode from 'jsbarcode'

export type LabelData = {
  barcode: string
  category: string
  contents: string
  destination: string
  model: string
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
  origin: string
  destination: string
  dispatch: string
  containers: InvoiceRow[]
  openShipments: number
  marks: { name: string; count: number }[]
  relatedDocuments: string[]
}

function Barcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    if (ref.current && /^\d{16}$/.test(value)) {
      JsBarcode(ref.current, value, { format: 'CODE128', height: 39, width: 2, fontSize: 15, margin: 10 })
    }
  }, [value])
  return /^\d{16}$/.test(value)
    ? <svg ref={ref} className="postal-barcode" aria-label={value} role="img" />
    : <strong>Проверьте идентификатор: {value || 'не указан'}</strong>
}

export function LabelTemplate({ data }: { data: LabelData }) {
  return <article className="postal-form postal-label">
    <small>Демонстрационный ярлык ёмкости</small>
    <h2>{data.category}</h2>
    <p>{data.contents}</p>
    <dl>
      <dt>Куда</dt><dd>{data.destination}</dd>
      <dt>Тара</dt><dd>{data.model} · № {data.containerNumber ?? '—'}</dd>
      <dt>Пломба №</dt><dd>{data.seal ?? '—'}</dd>
      <dt>Масса брутто</dt><dd>{Math.floor(data.grossGrams / 1000)} кг {data.grossGrams % 1000} г</dd>
      <dt>Сформировано</dt><dd>{data.formedAt} · ОПС {data.office}</dd>
    </dl>
    <Barcode value={data.barcode} />
  </article>
}

export function InvoiceTemplate({ data }: { data: InvoiceData }) {
  return <article className="postal-form postal-invoice">
    <small>Демонстрационная форма 23а</small>
    <h2>Накладная № {data.number}</h2>
    <Barcode value={data.number} />
    <dl>
      <dt>Из</dt><dd>{data.origin}</dd>
      <dt>В адрес</dt><dd>{data.destination}</dd>
      <dt>Почта отправлена</dt><dd>{data.dispatch === 'GROUND' ? 'Наземная пересылка' : data.dispatch === 'AIR' ? 'Авиа' : data.dispatch}</dd>
    </dl>
    <h3>Виды ёмкостей</h3>
    <p>{data.marks.map(({name, count}) => name + ' — ' + count).join(' · ') || '—'}</p>
    <table>
      <thead><tr><th>№</th><th>ШИ ёмкости</th><th>Вложение</th><th>Направление</th><th>Брутто, г</th></tr></thead>
      <tbody>{data.containers.map((row, i) =>
        <tr key={row.barcode}><td>{i + 1}</td><td>{row.barcode}</td><td>{row.description}</td><td>{row.destination}</td><td>{row.grossGrams}</td></tr>
      )}</tbody>
    </table>
    <footer>
      <p>Всего ёмкостей: {data.containers.length}. РПО открыто: {data.openShipments}.
        Итого ёмкостей и отправлений: {data.containers.length + data.openShipments}.</p>
      <p>Сопроводительные накладные: {data.relatedDocuments.join(', ') || '—'}</p>
      <p>Отправил __________________　 Принял __________________</p>
      <p>Оттиск КПШ __________________</p>
    </footer>
  </article>
}
