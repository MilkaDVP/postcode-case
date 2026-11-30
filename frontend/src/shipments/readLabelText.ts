import { createWorker, OEM, PSM } from 'tesseract.js'
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import englishUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'
import { shipmentCodes } from './readBarcode'

export async function readLabelText(image: HTMLCanvasElement) {
  const langPath = new URL('.', new URL(englishUrl, window.location.href)).href
  const worker = await new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    void createWorker('eng', OEM.LSTM_ONLY, {
      corePath: coreUrl,
      workerPath: workerUrl,
      langPath,
      cacheMethod: 'none',
      workerBlobURL: false,
      errorHandler: reject,
    }).then(resolve, reject)
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    const result = await worker.recognize(image)
    return shipmentCodes(result.data.text.toUpperCase().split(/[^A-Z0-9]+/))
  } finally {
    await worker.terminate()
  }
}
