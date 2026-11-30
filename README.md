# PostCode

Прототип автоматизированной обработки исходящей почты в отделении почтовой связи (ОПС). Проект показывает основной рабочий процесс оператора: поиск отправления по ШИ, проверка допуска, комплектация ёмкостей, формирование документов и журнал действий.

Все данные синтетические. Реальные производственные системы, ЕАС ОПС и внешние принтеры не используются.

[![Проверка сборки](https://github.com/MilkaDVP/postcode-case/actions/workflows/verify.yml/badge.svg)](https://github.com/MilkaDVP/postcode-case/actions/workflows/verify.yml)

## Структура проекта

```text
PostCode/
├── frontend/       React + TypeScript + Vite
├── backend/        Node.js + TypeScript + Express + SQLite
├── shared/         Общий TypeScript-пакет API-контрактов
├── Figma/          Макеты и handoff-материалы
└── Документация/   Техническое задание и список задач
```

## Что умеет PostCode

| Раздел | Действия оператора |
| --- | --- |
| Обработка | Найти по ШИ вручную, сканером или по фото в поддерживаемом браузере, проверить допуск, исправить реквизиты и определить направления |
| Ёмкости | Подобрать автоматически или выбрать вручную, проверить массу, изменить состав и реквизиты тары, закрыть ёмкость |
| Документы | Сформировать ярлык и ф.23а, зафиксировать результат печати, передать партию водителю |
| История | Найти отправление, ёмкость или документ, открыть состав, версии документов и журнал событий, вернуться с сохранёнными фильтрами |

[Задачи](https://github.com/MilkaDVP/postcode-case/issues) · [Pull requests](https://github.com/MilkaDVP/postcode-case/pulls) · [Правила работы](CONTRIBUTING.md) · [API](backend/docs/api-contract.md)

## Запуск в Docker

Из корня проекта выполните `docker compose up --build -d --wait` и откройте [рабочее место оператора](http://localhost:8080). Для другого порта задайте `POSTCODE_PORT` перед запуском. Интерфейс и API доступны через один адрес, включая [проверку состояния](http://localhost:8080/api/health).

При первом запуске backend загружает демоданные в именованный том SQLite. Команда `docker compose down` останавливает приложение с сохранением данных. Для просмотра журнала запуска используйте `docker compose logs backend`.

## Локальный запуск

Требования: Node.js 24 LTS или новее и npm.

### Backend

```powershell
cd backend
npm ci
npm run seed
npm run dev
```

Команда seed заменяет данные выбранной SQLite-базы. Для отдельной демонстрационной базы задайте DATABASE_FILE перед загрузкой и запуском сервера.

Backend доступен по адресу `http://127.0.0.1:3000`.

### Frontend

В другом терминале:

```powershell
cd frontend
npm ci
npm run dev
```

Frontend доступен по адресу `http://127.0.0.1:5173`.

Frontend обращается к backend по адресу `http://localhost:3000`. Для другого адреса API задайте переменную `VITE_API_BASE_URL`:

```powershell
$env:VITE_API_BASE_URL="http://127.0.0.1:3000"
npm run dev
```

## Проверка работы

[Сквозной сценарий оператора, ожидаемые результаты и покрытие автотестами](backend/docs/acceptance.md) · [Скриншоты](docs/screenshots/usability/after/)

Загрузите seed-данные и откройте поиск в интерфейсе. Синтетические ШИ:

- `80001234567890` — найденное отправление, уже назначенное в ёмкость;
- `80001234567891` — возврат, состояние `NEEDS_REVIEW`;
- `80001234567892` — досыл, два маршрута для демонстрации неоднозначности;
- `80001234567893` — досыл с однозначным маршрутом и автоподбором;
- `IN261116000001` — возврат, `IN261116000255` — принятое с истёкшим сроком хранения. Оба допускаются и получают демонстрационный маршрут ОПС 114000;
- `IN999999999999` — корректный отсутствующий ШИ, ответ `404 SHIPMENT_NOT_FOUND`.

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
Дополнительные состояния и сценарии — [02-workflow-states.svg](Figma/02-workflow-states.svg).

Дополнительные материалы:

- [UI specification](Figma/handoff/ui-spec.md)
- [Interaction map](Figma/handoff/interaction-map.md)
- [Handoff manifest](Figma/handoff/manifest.json)

## Документация

- [Техническое задание](Документация/ТЗ_Исходящая_почта.md)
- [Список задач](Документация/Список_задач_Исходящая_почта.md)
- [Техническая документация](Документация/Техническая_документация.md)
- [README backend](backend/README.md)
