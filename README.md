# PostCode

Прототип автоматизированной обработки исходящей почты в отделении почтовой связи (ОПС). Проект показывает основной рабочий процесс оператора: поиск отправления по ШИ, проверка допуска, комплектация ёмкостей, формирование документов и журнал действий.

Все данные синтетические. Реальные производственные системы, ЕАС ОПС и внешние принтеры не используются.

## Структура проекта

```text
PostCode/
├── frontend/       React + TypeScript + Vite
├── backend/        Node.js + TypeScript + Express + SQLite
├── Figma/          Макеты и handoff-материалы
└── Документация/   Техническое задание и список задач
```

## Реализованные задачи

- **A1 — каркас frontend:** React/TypeScript-приложение, маршрутизация, шапка ОПС, навигационная панель, рабочее место оператора, состояния загрузки и ошибок.
- **B1 — backend-основа:** модели данных, SQLite-схема, API-контракт, seed-данные, ограничения целостности и тестовая база.
- **B3 — поиск и проверка допуска:** точный поиск отправления по ШИ, серверная проверка готовности к исходящей обработке и повторная проверка после изменения данных.

Остальные задачи должны подключаться поверх существующих сущностей и API-контракта.

## Быстрый запуск

Требования: Node.js 24 LTS или новее и npm.

### Backend

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run seed
npm run dev
```

Backend доступен по адресу `http://127.0.0.1:3000`.

### Frontend

В другом терминале:

```powershell
cd frontend
npm install
npm run dev
```

Frontend доступен по адресу `http://127.0.0.1:5173`.

Frontend обращается к backend по адресу `http://localhost:3000`. Для другого адреса API задайте переменную `VITE_API_BASE_URL`:

```powershell
$env:VITE_API_BASE_URL="http://127.0.0.1:3000"
npm run dev
```

## Проверка работы

Загрузите seed-данные и откройте поиск в интерфейсе. Синтетические ШИ:

- `80001234567890` — найденное отправление, уже назначенное в ёмкость;
- `80001234567891` — возврат, состояние `NEEDS_REVIEW`;
- `80001234567892` — досыл, два маршрута для демонстрации неоднозначности;
- любой другой ШИ — состояние `SHIPMENT_NOT_FOUND`.

Проверка API:

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/api/health"
Invoke-RestMethod "http://127.0.0.1:3000/api/shipments/80001234567891"
Invoke-RestMethod -Method Post "http://127.0.0.1:3000/api/shipments/shipment-002/eligibility-check"
```

## Сборка и тесты

```powershell
cd backend
npm run build
npm test

cd ../frontend
npm run build
```

## API проверки допуска

`POST /api/shipments/:id/eligibility-check`

Результат содержит:

- `status`: `ELIGIBLE`, `BLOCKED` или `NEEDS_REVIEW`;
- `eligible`: готово ли отправление к включению;
- `issues`: коды, причины и рекомендации;
- `checkedAt`: время проверки.

Изменение отправления через `PATCH /api/shipments/:id` также запускает проверку допуска автоматически. Если отправление активно назначено ёмкости, значимые изменения отклоняются до исключения из ёмкости.

Подробнее: [API-контракт backend](backend/docs/api-contract.md).

## Макеты

Основной операторский макет — [01-operator-workstation.svg](Figma/01-operator-workstation.svg).

Дополнительные материалы:

- [UI specification](Figma/handoff/ui-spec.md)
- [Interaction map](Figma/handoff/interaction-map.md)
- [Handoff manifest](Figma/handoff/manifest.json)

## Документация

- [Техническое задание](Документация/ТЗ_Исходящая_почта.md)
- [Список задач](Документация/Список_задач_Исходящая_почта.md)
- [README backend](backend/README.md)
