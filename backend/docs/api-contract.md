# API-контракт PostCode

## Базовый путь

Все endpoint'ы начинаются с `/api`.

## Формат ответа

Успех:

```json
{
  "success": true,
  "data": {}
}
```

Ошибка:

```json
{
  "success": false,
  "error": {
    "code": "SHIPMENT_NOT_FOUND",
    "message": "Отправление с указанным ШИ не найдено",
    "details": null
  }
}
```

## Реализованные endpoint'ы

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/health` | Состояние сервера |
| GET | `/api/shipments/:barcode` | Точное получение отправления |
| GET | `/api/shipments/:barcode/operations` | Последовательность операций отправления |
| POST | `/api/shipments/:id/eligibility-check` | Проверка допуска к исходящей обработке |
| PATCH | `/api/shipments/:id` | Корректировка и повторная проверка |

### GET `/api/shipments/:barcode`

Возвращает одну запись по точному ШИ. Неизвестный ШИ возвращает HTTP 404 с кодом `SHIPMENT_NOT_FOUND`.

### GET `/api/shipments/:barcode/operations`

Возвращает операции отправления в хронологическом порядке. Неизвестный ШИ возвращает HTTP 404.

### POST `/api/shipments/:id/eligibility-check`

Проводит серверную проверку отправления и сохраняет рассчитанный статус в записи.

Ответ:

```json
{
  "success": true,
  "data": {
    "shipmentId": "shipment-002",
    "barcode": "80001234567891",
    "status": "NEEDS_REVIEW",
    "eligible": false,
    "issues": [
      {
        "code": "MISSING_LAST_OPERATION",
        "severity": "WARNING",
        "reason": "Последняя операция отправления не найдена.",
        "recommendation": "Получите и проверьте последнюю операцию."
      }
    ],
    "checkedAt": "2026-11-28T10:30:05.443Z"
  }
}
```

Возможные статусы:

- `ELIGIBLE` — включение разрешено;
- `BLOCKED` — есть критическая причина блокировки;
- `NEEDS_REVIEW` — требуется ручная проверка исправимых замечаний.

### PATCH `/api/shipments/:id`

Принимает только поля `UpdateShipmentInput`. Тело проверяется Zod-схемой и не допускает неизвестных полей.

```json
{
  "weightGrams": 120,
  "destinationIndex": "101000"
}
```

После сохранения изменения автоматически запускается проверка допуска. Изменение отправления, которое уже назначено активной ёмкости, отклоняется HTTP 409 с кодом `SHIPMENT_ASSIGNED`.

## Согласование формата

В API используются `camelCase` имена и канонические enum-значения. Типы frontend и backend совпадают через общие TypeScript-интерфейсы.

Модель отправления включает поля обязательных атрибутов, статус допуска, статус обработки, направления ёмкости и накладной и активную ёмкость.

## Контрактные endpoint'ы для следующих задач

| Метод | Путь | Задача |
|---|---|---|
| POST | `/api/routing/resolve` | B4 |
| GET | `/api/containers` | B5 |
| POST | `/api/containers/auto-assign` | B5 |
| POST | `/api/containers` | B5 |
| GET | `/api/containers/:id` | B5 |
| POST | `/api/containers/:id/items` | B5 |
| DELETE | `/api/containers/:id/items/:itemId` | B5 |
| POST | `/api/containers/:id/close` | B6 |
| POST | `/api/documents/generate` | B7 |
| GET | `/api/documents` | B7/B8 |
| GET | `/api/documents/:id` | B7 |
| POST | `/api/documents/:id/print-attempts` | B7 |
| POST | `/api/dispatch` | B8 |

Для проверки срока хранения PATCH принимает storageExpiryDate (ISO 8601 с часовым поясом или null), для возврата — returnReason. Неизвестный срок хранения принятого отправления даёт NEEDS_REVIEW. Пустой либо неизвестный вид или категория не допускают включение.

Поиск сначала проверяет точное совпадение, сохраняя ранее созданные записи. Для отсутствующего ШИ с неверным форматом возвращается 422 INVALID_BARCODE. Для внутреннего ШИ используем IN и 12 цифр по базе заказчика: запись [IN] из Word означает один символ и противоречит 11179 примерам. Международный и EMS используют латинские буквы по данным книги, включая E, и допускают X в контрольной позиции. Сохранена поддержка прежних 14-значных числовых ШИ.
