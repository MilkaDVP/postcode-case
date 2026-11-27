# API contract: Deadline Radar backend

## Base URL

All endpoints start with `/api`.

## Response format

Success:

```json
{
  "success": true,
  "data": {}
}
```

Error:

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

## Implemented in B1

| Method | Endpoint | Status |
|---|---|---|
| GET | `/api/health` | Implemented |
| GET | `/api/shipments/:barcode` | Implemented |
| GET | `/api/shipments/:barcode/operations` | Implemented |
| PATCH | `/api/shipments/:id` | Implemented |

### GET `/api/shipments/:barcode`

Returns a shipment for an exact barcode. Unknown barcodes return HTTP 404 with `SHIPMENT_NOT_FOUND`.

### GET `/api/shipments/:barcode/operations`

Returns the shipment's operation history, ordered by `operationDate` ascending. An unknown barcode returns HTTP 404 with `SHIPMENT_NOT_FOUND`.

### PATCH `/api/shipments/:id`

Accepts only the fields declared in `UpdateShipmentInput`; request bodies are validated with Zod and unknown fields return HTTP 422. `weightGrams` must be a non-negative integer. Significant changes are rejected with HTTP 409 while the shipment is actively assigned to a container; B1 does not implement container removal or route recalculation.

Example:

```json
{
  "weightGrams": 120,
  "destinationIndex": "101000"
}
```

### Shared data model

The canonical TypeScript fields and SQL columns use `camelCase`. The SQLite schema is `database/schema.sql`. It defines real foreign keys and constraints for unique shipment barcodes, non-negative integer weights, gross-weight consistency, model tare/max weights, exclusive container-item target, a single active container membership per shipment/container, document/print history, and model/type compatibility.

Nullable model fields are represented as `T | null` and stored as SQL `NULL`. Route records preserve destination index boundaries as strings; B1 does not implement range matching.

`GET /api/shipments/:barcode/operations` exposes the `Shipment 1:N ShipmentOperation` relation. Remaining entity relations are stored as SQL foreign keys, with `documentContainers` as a junction table for documents associated with multiple containers. `batchId` and audit object references are intentionally scalar because no Batch model exists and audit targets are polymorphic.

The synthetic seed includes one route candidate for `shipment-001`, none for `shipment-002`, and two for `shipment-003`; an open container with an active shipment item; and documents with successful, failed, and retry print records. Seed rows demonstrate input cases only; no routing or printing algorithm is executed.

## Contracted for later tasks

The following endpoints are part of the shared frontend/backend contract but are not implemented in B1:

| Method | Endpoint | Future task |
|---|---|---|
| POST | `/api/shipments/:id/eligibility-check` | B3 |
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

Types for all entities and these contracts are exported from `src/modules` and `src/shared/types/contract.types.ts`.

