import { useRef, useState } from 'react'

async function openPhoto(file: File) {
  if (file.size > 12 * 1024 * 1024) throw new Error('Image exceeds 12 MiB')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return { canvas, context }
  } finally {
    bitmap.close()
  }
}

export default function BarcodePhoto({ onSelect, onBusyChange, disabled }: {
  onSelect: (value: string) => void
  onBusyChange: (working: boolean) => void
  disabled: boolean
}) {
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [choices, setChoices] = useState<string[]>([])
  const [unreadPhoto, setUnreadPhoto] = useState<HTMLCanvasElement | null>(null)
  const input = useRef<HTMLInputElement>(null)

  function choose(code: string) {
    setChoices([])
    setUnreadPhoto(null)
    setMessage('Сверьте номер с этикеткой и подтвердите поиск.')
    onSelect(code)
  }

  async function run(task: () => Promise<void>, progress: string, failure: string) {
    setWorking(true)
    onBusyChange(true)
    setChoices([])
    setMessage(progress)
    try {
      await task()
    } catch {
      setMessage(failure)
    } finally {
      setWorking(false)
      onBusyChange(false)
    }
  }

  async function read(file: File) {
    setUnreadPhoto(null)
    await run(async () => {
      const { canvas, context } = await openPhoto(file)
      const { readShipmentBarcodes } = await import('./readBarcode')
      const codes = await readShipmentBarcodes(context.getImageData(0, 0, canvas.width, canvas.height))
      if (codes.length === 1) choose(codes[0]!)
      else {
        setChoices(codes)
        if (!codes.length) setUnreadPhoto(canvas)
        setMessage(codes.length ? 'Выберите номер с этикетки.' : 'Штрихкод отправления не найден. Можно прочитать напечатанный номер или ввести его вручную.')
      }
    }, 'Распознаём штрихкод…', 'Не удалось прочитать фото. Попробуйте JPEG или PNG до 12 МБ.')
  }

  async function readText(photo: HTMLCanvasElement) {
    await run(async () => {
      const { readLabelText } = await import('./readLabelText')
      const codes = await readLabelText(photo)
      if (codes.length === 1) choose(codes[0]!)
      else {
        setChoices(codes)
        setMessage(codes.length ? 'Сверьте этикетку и выберите номер.' : 'Номер не прочитан. Сделайте снимок крупнее или введите номер вручную.')
      }
    }, 'Читаем номер на этикетке…', 'Не удалось прочитать текст. Введите номер вручную или повторите снимок.')
  }

  return <>
    <input ref={input} hidden type="file" accept="image/*" onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) void read(file)
    }} />
    <button type="button" className="scan-photo-trigger" aria-label="Загрузить фото" title="Загрузить фото"
      disabled={disabled || working} onClick={() => input.current?.click()}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="m3.2 17 4.1-4.1a2 2 0 0 1 2.8 0l2 2 3.2-3.2a2 2 0 0 1 2.8 0l2.7 2.7" />
      </svg>
    </button>
    {message && <div className="barcode-photo">
      <span role="status">{message}</span>
      {unreadPhoto && <button type="button" disabled={disabled || working} onClick={() => void readText(unreadPhoto)}>Прочитать номер с фото</button>}
      {choices.map(code => <button type="button" key={code} disabled={disabled || working} onClick={() => choose(code)}>{code}</button>)}
    </div>}
  </>
}
