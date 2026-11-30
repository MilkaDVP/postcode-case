import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import readerUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

const shipmentCode = /^(?:IN\d{12}|[A-Z]{2}\d{9}[0-9Xx][A-Z]{2}|\d{14})$/

prepareZXingModule({ overrides: { locateFile: () => readerUrl } })

export function shipmentCodes(values: string[]) {
  return [...new Set(values.map(value => value.trim()).filter(value => shipmentCode.test(value)))]
}

export async function readShipmentBarcodes(image: ImageData) {
  const results = await readBarcodes(image, { formats: ['Code128', 'ITF'], tryHarder: true })
  return shipmentCodes(results.map(result => result.text))
}
