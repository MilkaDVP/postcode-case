# Interaction map and screen inventory

## Happy path

1. Open `Обработка`; focus is in ШИ field. Scan exact barcode or type and press Enter.
2. Show loading, then shipment card and operation context.
3. Run eligibility check. Show `ELIGIBLE`, `BLOCKED`, or `NEEDS_REVIEW` and reasons. Only `ELIGIBLE` can continue.
4. Resolve route. Exactly one rule shows both container and invoice direction IDs. Zero rules blocks; multiple rules routes to manual review.
5. Auto-assign to a compatible open container or create one. Show why it was selected, then update contents/weight immediately.
6. Continue scanning. On repeat barcode, show “Уже включено” with container link; do not duplicate.
7. Select container → inspect contents and weight → close. Confirmation lists all checks; any failed check blocks close.
8. Generate container label and Form 23-a. Preview, print/save PDF. Record each attempt independently.
9. Search/history resolves shipment/container/document and exposes events. Driver handover is a separate optional action after documents.

## Exception paths from the current backend seed

- `80001234567890` — `shipment-001`, ACCEPTANCE, letter/PO, 85 g, assigned to open `CNT-DEMO-001`; eligibility marked `ELIGIBLE`. Use to demonstrate a found, already assigned record and prevent duplicate inclusion.
- `80001234567891` — `shipment-002`, RETURN, parcel/PK, 1250 g, `NEEDS_REVIEW`, no route and no container. Show review state; do not claim eligible.
- `80001234567892` — `shipment-003`, FORWARDING, parcel/PK, 2300 g, `ELIGIBLE`, no container. Seed route records have zero/two candidates (depending on record) to exercise no-match/ambiguous UX. Routing algorithm is not yet implemented.
- Unknown barcode — 404 `SHIPMENT_NOT_FOUND`.

## Needed linked Figma frames beyond the SVG hero frame

Create these as separate Figma frames using the same shell/components before frontend polish:

- `02 — Shipment / NEEDS_REVIEW`: 80001234567891, reason area, editable form and save/cancel.
- `03 — Routing / NOT_FOUND`: shipment-003; explicit no-match and no auto-assign.
- `04 — Routing / AMBIGUOUS`: show candidate rule IDs and “Передать на проверку”.
- `05 — Containers / detail + overweight`: contents table, gross calculation, incompatible/overweight banner and disabled close.
- `06 — Container / close confirmation`: validation checklist and final close action.
- `07 — Documents / list + preview`: container label and Form 23-a preview, print status, attempt log and retry.
- `08 — History / search results`: barcode/container/document filters, event detail, linked records.
- Add variants for initial empty, loading, not found, success toast, blocked, warning, API error, print error and retry.

The committed SVG is the main operator workstation reference; this map is the remaining C1 frame checklist and interaction prototype spec.
