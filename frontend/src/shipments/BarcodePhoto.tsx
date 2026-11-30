import { useEffect, useRef, useState } from 'react'

type Detector = {
  new(options: { formats: string[] }): {
    detect(image: ImageBitmap): Promise<Array<{ rawValue: string }>>
  }
  getSupportedFormats(): Promise<string[]>
}

const NativeDetector = (window as Window & { BarcodeDetector?: Detector }).BarcodeDetector
const shipmentCode = /^(?:IN\d{12}|[A-Z]{2}\d{9}[0-9Xx][A-Z]{2}|\d{14})$/

export default function BarcodePhoto({ onSelect, disabled }: {
  onSelect: (value: string) => void
  disabled: boolean
}) {
  const [formats, setFormats] = useState<string[]>([])
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [choices, setChoices] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    NativeDetector?.getSupportedFormats()
      .then(list => setFormats(['code_128', 'itf'].filter(format => list.includes(format))))
      .catch(() => setFormats([]))
  }, [])
  if (!NativeDetector || !formats.length) return null

  function choose(code: string) {
    setChoices([])
    setMessage('Проверьте номер и нажмите Enter для поиска.')
    onSelect(code)
  }
  async function read(file: File) {
    if (!NativeDetector) return
    setWorking(true)
    setChoices([])
    setMessage('Распознаём штрихкод…')
    let bitmap: ImageBitmap | undefined
    try {
      bitmap = await createImageBitmap(file)
      const results = await new NativeDetector({ formats }).detect(bitmap)
      const codes = [...new Set(results.map(result => result.rawValue).filter(code => shipmentCode.test(code)))]
      if (codes.length === 1) choose(codes[0])
      else {
        setChoices(codes)
        setMessage(codes.length ? 'Выберите номер с этикетки.' : 'Штрихкод отправления не найден. Снимите этикетку крупнее или введите номер вручную.')
      }
    } catch {
      setMessage('Не удалось прочитать фото. Попробуйте JPEG или PNG либо введите номер вручную.')
    } finally {
      bitmap?.close()
      setWorking(false)
    }
  }
  return <div className="barcode-photo">
    <input ref={input} hidden type="file" accept="image/*" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (file) void read(file)
    }} />
    <button type="button" disabled={disabled || working} onClick={() => input.current?.click()}>Загрузить фото</button>
    {message && <span role="status">{message}</span>}
    {choices.map(code => <button type="button" key={code} disabled={disabled} onClick={() => choose(code)}>{code}</button>)}
  </div>
}
