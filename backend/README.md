# PostCode backend

Node.js/TypeScript/Express backend для прототипа исходящей почты. Для хранения используется встроенный API `node:sqlite`; ORM не применяется.

## Реализованные задачи

- **B1:** модели данных, SQLite-схема, seed-данные, API-контракт и ограничения целостности.
- **B3:** поиск отправления по точному ШИ и проверка допуска к исходящей обработке.

## Запуск

Требуется Node.js 24 LTS или новее.

```powershell
Copy-Item .env.example .env
npm install
npm run seed
npm run dev
```

Сервер доступен по адресу `http://127.0.0.1:3000`.

## Переменные окружения

| Переменная | Значение по умолчанию | Назначение |
|---|---:|---|
| `PORT` | `3000` | HTTP-порт |
| `HOST` | `127.0.0.1` | Адрес для запуска |
| `DATABASE_FILE` | `./data/runtime/database.sqlite` | Файл локальной SQLite-базы |
| `SCHEMA_FILE` | `./database/schema.sql` | Файл SQL-схемы |

## Команды

```powershell
npm run dev      # development-сервер с наблюдением файлов
npm run seed     # загрузить повторяемый набор синтетических данных
npm run build    # TypeScript-сборка в dist/
npm start        # запуск собранного сервера
npm test         # тесты
```

## Реализованные endpoint'ы

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/health` | Состояние сервера |
| GET | `/api/shipments/:barcode` | Поиск отправления по точному ШИ |
| GET | `/api/shipments/:barcode/operations` | История операций отправления |
| POST | `/api/shipments/:id/eligibility-check` | Проверка допуска |
| PATCH | `/api/shipments/:id` | Корректировка доступных полей с повторной проверкой |

Формат ответов:

```json
{
  "success": true,
  "data": {}
}
```

Ошибки возвращают HTTP-код и объект:

```json
{
  "success": false,
  "error": {
    "code": "SHIPMENT_NOT_FOUND",
    "message": "Отправление с указанным ШИ не найдено"
  }
}
```

## Проверка допуска

Результат `POST /api/shipments/:id/eligibility-check` содержит статус `ELIGIBLE`, `BLOCKED` или `NEEDS_REVIEW`, признак допустимости и список issues.

Каждое issue содержит:

- `code` — машинный код причины;
- `severity` — `BLOCKED` или `WARNING`;
- `reason` — понятное описание проблемы;
- `recommendation` — рекомендуемое действие.

Проверка учитывает обязательные атрибуты, положительную массу, вид обработки, причину возврата, срок хранения и последнюю операцию, а также наличие активной ёмкости.

## Хранилище

SQL-схема находится в [database/schema.sql](database/schema.sql). Она обеспечивает связи между отправлениями, операциями, ёмкостями, вложениями, документами и печатными попытками.

База защищает от:

- повторного ШИ;
- отрицательной или нецелочисленной массы;
- несогласованной общей массы;
- двух активных ёмкостей для одного отправления;
- добавления вложений в закрытую ёмкость;
- несоответствия массы модели;
- повторного номера печатной попытки.

## Проверка

```powershell
npm run seed
npm run build
npm test
npm run dev
```

Примеры:

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/api/health"
Invoke-RestMethod "http://127.0.0.1:3000/api/shipments/80001234567891"
Invoke-RestMethod -Method Post "http://127.0.0.1:3000/api/shipments/shipment-002/eligibility-check"
```

См. [демонстрационные ШИ и сценарии C2](docs/demo-data.md) и [план направлений и справочники C3](data/reference/README.md).
