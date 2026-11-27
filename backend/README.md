# Deadline Radar backend

Backend foundation for the outgoing mail prototype. It is a Node.js/TypeScript/Express MVP using the built-in Node.js SQLite API. The SQL schema enforces relations and data constraints without requiring an ORM.

## Requirements

- Node.js 24 LTS or newer
- npm

## Installation

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run seed
npm run dev
```

The default URL is `http://127.0.0.1:3000`.

## Scripts

- `npm run dev` - development server with file watching
- `npm run build` - compile TypeScript to `dist`
- `npm start` - run the compiled server
- `npm run seed` - replace the local runtime database with reproducible seed data
- `npm test` - run focused integration/unit tests

## Environment

| Variable | Default | Meaning |
|---|---:|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` | HTTP bind address |
| `DATABASE_FILE` | `./data/runtime/database.sqlite` | Local SQLite database path |
| `SCHEMA_FILE` | `./database/schema.sql` | SQLite schema path |

Invalid `PORT` values stop configuration instead of being silently accepted.

## Structure

```text
src/
  app.ts
  server.ts
  config/
  modules/
  repositories/
  routes/
  shared/
database/schema.sql
data/seed.json
docs/api-contract.md
tests/
```

HTTP handlers are separated from repository access and entity types. Business algorithms remain intentionally unimplemented in B1.

## Models

The shared entity types are in `src/modules`:

- `Shipment`, `UpdateShipmentInput`
- `ShipmentOperation`
- `RoutingPlan`, `RoutingResolution`
- `Container`, `ContainerType`, `ContainerModel`, `ContainerItem`
- `Document`, `DocumentContainer`, `PrintJob`
- `AuditLog`

Common statuses and types are in `src/shared/types/common.types.ts`.

## Storage

The SQLite schema is in `database/schema.sql`. It defines foreign keys between shipments, operations, containers, items, container types/models, documents, document-container associations, and print jobs. Database constraints enforce unique barcodes, non-negative integer weights, matching gross-weight arithmetic, model tare and max weights, exclusive item targets, one active container assignment per shipment/container, additions being blocked for closed/documented/dispatched containers, and unique print attempt numbers per document.

`containerTypes` and `containerModels` are supporting lookup tables needed for the container's foreign keys and model-level max/tare weights. Seed values are synthetic demonstration values, not normative postal reference data. `auditLogs` keeps polymorphic target IDs without a foreign key; `batchId` is a string until a Batch model is agreed. Running `npm run seed` replaces runtime records in a transaction with the reproducible seed snapshot.

The database uses `node:sqlite` and requires Node.js 24 LTS or newer. `npm install` does not install an ORM or native SQLite addon.

## Relationships and validation

- `Shipment` has many `ShipmentOperation` records and at most one active container membership.
- `Container` has many historical `ContainerItem` records. Exactly one of `shipmentId` and `childContainerId` is required; one shipment cannot have multiple active items.
- `Container` references a type and a model belonging to that same type.
- `Document` may reference one container directly; `documentContainers` associates a form with one or more containers.
- `Document` has many immutable `PrintJob` records.
- `PATCH /api/shipments/:id` validates its request body with Zod. It blocks changes while actively assigned, as B1 does not implement removing an item or recalculating the route.

## Implemented endpoints

- `GET /api/health`
- `GET /api/shipments/:barcode`
- `GET /api/shipments/:barcode/operations`
- `PATCH /api/shipments/:id`

The complete endpoint plan and request/response types are in [docs/api-contract.md](docs/api-contract.md).

## Verification

```powershell
npm run seed
npm run build
npm test
npm run dev
```

Then:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
Invoke-RestMethod http://127.0.0.1:3000/api/shipments/80001234567890
Invoke-RestMethod -Method Get -Uri http://127.0.0.1:3000/api/shipments/not-found
```

## B1 boundaries

Not implemented in this foundation: eligibility and routing algorithms, container allocation and closing, document generation and printing, dispatch confirmation, and full audit logging. The repository interface and contracts are structured so these can be added in B2-B9 without replacing the HTTP response model.

The seed contains synthetic routing records covering one, zero, and multiple candidate cases; a container with an active item; and success/error/retry print history. These are stored examples only and do not imply that business algorithms or print endpoints are implemented.
