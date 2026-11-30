import type {
  EligibilityResult,
  Shipment,
  ShipmentOperation,
  UpdateShipmentInput,
} from './types'
import type { ContainerDetails } from '@postcode/contracts'

let csrfToken: string | null = null
export function setCsrfToken(token: string | null) { csrfToken = token }

interface ApiEnvelope<T> {
  success: true
  data: T
}

interface ApiErrorEnvelope {
  success: false
  error?: {
    code?: string
    message?: string
    details?: unknown
  }
}

export class ApiRequestError extends Error {
  readonly code: string
  readonly status: number
  readonly details: unknown

  constructor(message: string, status: number, code: string, details: unknown) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Postcode-Intent': '1',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        ...init?.headers,
      },
    })
  } catch {
    throw new ApiRequestError(
      'Не удалось подключиться. Проверьте соединение и повторите попытку.',
      0,
      'NETWORK_ERROR',
      null,
    )
  }

  const body = await response.json().catch(() => null) as ApiEnvelope<T> | ApiErrorEnvelope | null
  if (!response.ok) {
    const error = body && 'error' in body ? body.error : undefined
    if (error?.code === 'SESSION_REQUIRED') window.dispatchEvent(new Event('postcode-session-ended'))
    throw new ApiRequestError(
      error?.message ?? `Ошибка запроса (${response.status}).`,
      response.status,
      error?.code ?? 'HTTP_ERROR',
      error?.details ?? null,
    )
  }

  if (!body || !('data' in body)) {
    throw new ApiRequestError('Сервер вернул ответ в неизвестном формате.', response.status, 'INVALID_RESPONSE', null)
  }
  return body.data
}

export const shipmentApi = {
  getByBarcode: (barcode: string) =>
    request<Shipment>(`/shipments/${encodeURIComponent(barcode)}`),

  getOperations: (barcode: string) =>
    request<ShipmentOperation[]>(`/shipments/${encodeURIComponent(barcode)}/operations`),

  checkEligibility: (shipmentId: string) =>
    request<EligibilityResult>(`/shipments/${encodeURIComponent(shipmentId)}/eligibility-check`, { method: 'POST' }),

  autoAssign: (shipmentId: string) =>
    request<{ container: ContainerDetails; created: boolean }>('/containers/auto-assign', {
      method: 'POST',
      body: JSON.stringify({ shipmentId }),
    }),

  update: (shipmentId: string, input: UpdateShipmentInput) =>
    request<Shipment>(`/shipments/${encodeURIComponent(shipmentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
}
