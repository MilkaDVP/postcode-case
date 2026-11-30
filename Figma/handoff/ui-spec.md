# UI specification — outgoing mail workstation

> Это спецификация макетов C1, а не подтверждение, что каждый экран или вариант уже существует в приложении. Фактический объём и ограничения реализации см. в [Технической документации](../../Документация/Техническая_документация.md) и [frontend README](../../frontend/README.md).

## Frame and visual system

- Frame: desktop 1920×1200; intended to scale to 1440×900 with the left navigation retained and dense side panels scrollable.
- Shell: 68 px header, 76 px navigation rail, 4-step progress, central processing area, open-container panel, shift activity timeline.
- Colors: Почта red `#E31D3B` for primary actions; navy `#152B43` for navigation; green for confirmed success; amber for attention/warning; red-tinted callouts for blocking/error. Never use color without a text label/icon.
- Type: Inter with Arial fallback. Primary body 13–15 px, metadata 10–12 px. Keep field labels visible, never placeholder-only.
- Use synthetic data only; keep the “СИНТЕТИЧЕСКИЕ ДАННЫЕ” badge in demo screenshots.

## Screens and required variants (C1)

1. **Оператор / scan** — exact barcode entry; scanner Enter and manual Find; processing stream tabs `ACCEPTANCE`, `RETURN`, `FORWARDING`; loading, initial empty, not found, duplicate, and successful lookup.
2. **Shipment card / eligibility** — barcode, mail type/group, weight in grams with kg presentation, destination index/country, processing type, last operation/date, source, current status. Show eligibility `ELIGIBLE | BLOCKED | NEEDS_REVIEW` with explicit reason(s). `NEEDS_REVIEW` is not success.
3. **Edit shipment** — editable fields from `UpdateShipmentInput`: `weightGrams`, `destinationIndex`, `destinationCountryCode`, `mailType`, `classification`, `category`, `rank`, `dispatchMethod`, `processingType`. Read-only: id, barcode, timestamps, status/result, operation history, route and assignment. Save, cancel, inline validation, saving, saved, API 409/422 error. Route-affecting changes must disclose that the route/container may need recalculation; the current PATCH rejects significant edits while assigned.
4. **Routing result** — show separate `containerDirectionId` and `invoiceDirectionId`, rule id and matched-rule count. `RESOLVED` success; `NOT_FOUND` blocks add; `AMBIGUOUS` requires review and must never silently pick first match.
5. **Container list/detail** — status, barcode, direction, type/model, computed category/attachment type/markings when available, classification diagnostic, contents, tare/content/gross weights, max weight, fill/proximity, compatibility, selected contents. Add/remove only while OPEN. Variants: loading, empty list, auto-assigned, created new, duplicate, incompatible, wrong direction, closed, weight exceeded. Show exact grams in data, format kg only for presentation. Category classification is partial; do not present unknown results as confirmed.
6. **Close confirmation** — summary and validation checklist: non-empty, all items eligible, one compatible route/type, no duplicates, gross weight within model maximum, required fields. Block close with reasons. Success freezes membership and exposes document generation.
7. **Documents** — filter/list by document type and status; label per closed container and shared Form 23-a per batch/direction; preview and print/save PDF. Show `GENERATED`, `PRINT_PENDING`, `PRINTED`, `PRINT_ERROR`, `SUPERSEDED`; print attempt number/result/time; retry does not erase the document or reopen the container. Clearly identify any form as demonstrative unless the official form source was supplied.
8. **Search/history** — search by barcode, container ID/barcode, document number, date, direction, status. Detail links to shipment, container, documents, print jobs and audit events. Include empty/loading/error states.

## Interaction states and messages

- **Loading:** keep scan field disabled only during the exact request; announce “Ищем отправление…” inline; preserve typed barcode.
- **Empty:** explain next action (“Отсканируйте ШИ или введите его вручную”).
- **Not found:** “Отправление с таким ШИ не найдено”; keep input and allow retry. Do not auto-create production data.
- **Success:** identify what changed (e.g. container ID, item count, gross weight).
- **Warning:** state operator action and consequence; e.g. ambiguous route needs review.
- **Blocked:** explicit reason, affected entity, recovery path. A blocked action is disabled and server remains source of truth.
- **Error:** inline near affected entity; preserve entered form, offer retry where safe.
- **Duplicate:** show existing container; never create another active membership.

## API contract mapping

- Lookup → `GET /api/shipments/:barcode` (implemented).
- Operations → `GET /api/shipments/:barcode/operations` (implemented).
- Edit → `PATCH /api/shipments/:id` (implemented; request Zod validation, active assignment blocks significant edits).
- Eligibility → `POST /api/shipments/:id/eligibility-check` (implemented, B3).
- Route → `POST /api/routing/resolve` (implemented, B4).
- Container list/detail/auto-assign/add/remove/close → `/api/containers...` (implemented, B5–B6). List/detail responses include model tare/max weights and compatibility rules.
- Reference lists → `GET /api/references` (customer ranks, container categories, attachment types and compatibility matrix). The compatibility matrix is currently applied at close for supported classified containers; it is not a full rule engine for every composition change.
- Documents/list/detail/print attempts → `/api/documents...` (implemented, B7). A superseded document exposes its related containers so the operator can generate a current version.
- Dispatch → `POST /api/dispatch` (implemented locally; no external system export or dedicated frontend screen).

Use the API envelope `{ success, data }` / `{ success:false, error:{code,message,details} }`. Frontend display labels can be Russian, but send canonical enum values and `camelCase` fields.
