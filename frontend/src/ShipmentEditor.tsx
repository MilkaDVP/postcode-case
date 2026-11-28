import type { FormEvent } from 'react'
import type { Shipment } from './App'

const fields = [
  ['weightGrams', 'Масса, г'], ['destinationIndex', 'Индекс назначения'],
  ['destinationCountryCode', 'Код страны'], ['mailType', 'Вид отправления'],
  ['category', 'Категория'], ['classification', 'Классификация'], ['rank', 'Разряд'],
  ['dispatchMethod', 'Способ пересылки'], ['returnReason', 'Причина возврата'],
  ['storageExpiryDate', 'Окончание хранения (ISO 8601 с часовым поясом)'],
] as const

type Props = {
  shipment: Shipment
  busy: boolean
  onSave: (changes: Record<string, string | number | null>) => Promise<void>
}

export default function ShipmentEditor({ shipment, busy, onSave }: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const changes: Record<string, string | number | null> = {}
    for (const [key] of fields) {
      const raw = String(form.get(key) ?? '').trim()
      const value = key === 'weightGrams' ? Number(raw) : raw || null
      if (value !== shipment[key]) changes[key] = value
    }
    if (Object.keys(changes).length) void onSave(changes)
  }
  return <details className="shipment-edit">
    <summary>Исправить данные отправления</summary>
    <p>Изменение реквизитов может изменить маршрут и подходящую ёмкость.</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy}><legend>Редактируемые реквизиты</legend>
        {fields.map(([key, label]) => <label key={key}>{label}
          <input name={key} defaultValue={shipment[key] ?? ''}
            type={key === 'weightGrams' ? 'number' : 'text'}
            min={key === 'weightGrams' ? 1 : undefined}
            pattern={key === 'destinationIndex' ? '[0-9]{6}' : key === 'destinationCountryCode' ? '[0-9]{3}' : undefined}
            required={['weightGrams', 'mailType', 'category', 'classification', 'dispatchMethod'].includes(key)} />
        </label>)}
        <button type="submit">Сохранить и проверить</button>
      </fieldset>
    </form>
  </details>
}
