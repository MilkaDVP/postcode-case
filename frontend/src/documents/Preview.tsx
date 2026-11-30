import { useSearchParams } from 'react-router-dom'
import { InvoiceTemplate, LabelTemplate } from './templates'
import type { InvoiceData, LabelData } from './templates'
import './print.css'

const label: LabelData = {
  barcode: '2611281140000001', category: 'Заказная', marking: '1-ый класс',
  destinationIndex: '140992',
  destination: 'Московский АСЦ · участок сортировки письменной корреспонденции',
  containerNumber: '000017', seal: '001943',
  grossGrams: 8420, formedAt: '28.11.2026 16:30', office: '114000',
}

function demoInvoice(count: number): InvoiceData {
  return {
    number: '2611281140009900', origin: '114000 · отделение почтовой связи',
    destination: '108970 · сортировочный центр', dispatch: '28.11.2026 17:00',
    openShipments: 0, relatedDocuments: [],
    shipmentCount: count,
    marks: [{ name: 'С заказной корреспонденцией', count }],
    containers: Array.from({ length: count }, (_, i) => ({
      barcode: '261128114000' + String(i + 1).padStart(4, '0'), description: label.category,
      destination: label.destination, grossGrams: label.grossGrams + i,
    })),
  }
}

export default function DocumentPreview() {
  const [params, setParams] = useSearchParams()
  const form = params.get('form') || 'label'
  return <section className="postal-preview">
    <div className="postal-controls">
      <h1>Печатные документы</h1>
      <label>Образец <select value={form} onChange={e => setParams({ form: e.target.value })}>
        <option value="label">Ярлык ёмкости</option>
        <option value="invoice">Накладная ф.23а</option>
        <option value="long">Накладная на 60 ёмкостей</option>
      </select></label>
      <button type="button" onClick={() => window.print()}>Печать</button>
    </div>
    {form === 'invoice' || form === 'long'
      ? <InvoiceTemplate data={demoInvoice(form === 'long' ? 60 : 3)} />
      : <LabelTemplate data={label} />}
  </section>
}
