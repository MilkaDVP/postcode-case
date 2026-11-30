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
9. Search/history resolves shipment/container/document and exposes events. Local driver handover is available through the backend API after documents; the frontend does not yet provide a dedicated handover screen.

## Exception paths from the current backend seed

- `80001234567890` — `shipment-001`, ACCEPTANCE, letter/PO, 85 g, assigned to open `CNT-DEMO-001`. Although the seed stores `ELIGIBLE`, a fresh eligibility check returns `BLOCKED`/`ALREADY_ASSIGNED`; use it to demonstrate a found, already assigned record and prevent duplicate inclusion.
- `80001234567891` — `shipment-002`, RETURN, parcel/PK, 1250 g, `NEEDS_REVIEW`, no route and no container. Show review state; do not claim eligible.
- `80001234567892` — `shipment-003`, FORWARDING, parcel/PK, 2300 g, `ELIGIBLE`, no container. Seed rules exercise the ambiguous-route state; the routing API returns all matching rule IDs without choosing one.
- Unknown barcode — 404 `SHIPMENT_NOT_FOUND`.

## Supplemental frames

`02-workflow-states.svg` adds review/edit, route failures, container weight/close checks, documents/printing, search/history, and common UI states. Import it alongside `01-operator-workstation.svg` into Figma. These are Figma-importable mockups, not an exact representation of all current states; no hosted Figma project URL is included in this repository.
