import { useState } from 'react'
import { request } from './api'

export default function OperatorAssistant({ codes }: { codes: string[] }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')

  async function ask() {
    setBusy(true)
    setResult('')
    try {
      const { text } = await request<{ text: string }>('/assistant/next-step', {
        method: 'POST',
        body: JSON.stringify({ codes }),
      })
      setResult(text)
    } catch (error) {
      setResult(error instanceof Error ? error.message : 'Помощник недоступен. Используйте подсказки проверки.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="operator-assistant">
    <button className="button-secondary button-compact" type="button" disabled={busy} onClick={() => void ask()}>
      {busy ? 'Ищем следующий шаг…' : 'Подсказать следующий шаг'}
    </button>
    {result && <p className="eligibility-note" role="status">{result}</p>}
  </div>
}
