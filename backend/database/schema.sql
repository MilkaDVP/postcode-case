PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS routingPlans (
  id TEXT PRIMARY KEY NOT NULL,
  originOffice TEXT NOT NULL,
  classification TEXT NOT NULL,
  mailType TEXT NOT NULL,
  category TEXT NOT NULL,
  rank TEXT,
  dispatchMethod TEXT NOT NULL,
  destinationCountryCode TEXT,
  destinationIndexFrom TEXT,
  destinationIndexTo TEXT,
  containerDirectionId TEXT NOT NULL,
  invoiceDirectionId TEXT NOT NULL,
  isActive INTEGER NOT NULL CHECK (isActive IN (0, 1)),
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS containerTypes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  compatibleMailGroups TEXT NOT NULL DEFAULT '[]',
  compatibleMailTypes TEXT NOT NULL DEFAULT '[]',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS containerModels (
  id TEXT PRIMARY KEY NOT NULL,
  containerTypeId TEXT NOT NULL REFERENCES containerTypes(id),
  name TEXT NOT NULL,
  tareWeightGrams INTEGER NOT NULL CHECK (tareWeightGrams >= 0),
  maxWeightGrams INTEGER NOT NULL CHECK (maxWeightGrams >= tareWeightGrams),
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  UNIQUE (id, containerTypeId)
);

CREATE TABLE IF NOT EXISTS containers (
  id TEXT PRIMARY KEY NOT NULL,
  barcode TEXT UNIQUE,
  originOffice TEXT NOT NULL,
  directionId TEXT NOT NULL,
  containerTypeId TEXT NOT NULL REFERENCES containerTypes(id),
  containerModelId TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'OPEN', 'READY_TO_CLOSE', 'CLOSED', 'DOCUMENTED', 'DISPATCHED')),
  tareWeightGrams INTEGER NOT NULL CHECK (tareWeightGrams >= 0),
  contentsWeightGrams INTEGER NOT NULL CHECK (contentsWeightGrams >= 0),
  grossWeightGrams INTEGER NOT NULL CHECK (grossWeightGrams = tareWeightGrams + contentsWeightGrams),
  containerNumber TEXT,
  sealNumber TEXT,
  createdAt TEXT NOT NULL,
  closedAt TEXT,
  updatedAt TEXT NOT NULL,
  FOREIGN KEY (containerModelId, containerTypeId) REFERENCES containerModels(id, containerTypeId)
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY NOT NULL,
  barcode TEXT NOT NULL UNIQUE,
  originOffice TEXT NOT NULL,
  sourceSystem TEXT NOT NULL,
  processingType TEXT NOT NULL CHECK (processingType IN ('ACCEPTANCE', 'RETURN', 'FORWARDING')),
  mailType TEXT NOT NULL,
  mailGroup TEXT,
  classification TEXT NOT NULL,
  category TEXT NOT NULL,
  rank TEXT,
  dispatchMethod TEXT NOT NULL,
  weightGrams INTEGER NOT NULL CHECK (weightGrams >= 0),
  actualGrossWeightGrams INTEGER CHECK (actualGrossWeightGrams >= 0),
  submitterGrossWeightGrams INTEGER CHECK (submitterGrossWeightGrams >= 0),
  destinationIndex TEXT,
  destinationCountryCode TEXT,
  returnReason TEXT,
  storageExpiryDate TEXT,
  eligibilityStatus TEXT NOT NULL CHECK (eligibilityStatus IN ('ELIGIBLE', 'BLOCKED', 'NEEDS_REVIEW')),
  status TEXT NOT NULL CHECK (status IN ('RECEIVED', 'FOUND', 'VERIFIED', 'ASSIGNED', 'BLOCKED', 'NEEDS_REVIEW', 'DISPATCHED')),
  containerDirectionId TEXT,
  invoiceDirectionId TEXT,
  activeContainerId TEXT REFERENCES containers(id),
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipmentOperations (
  id TEXT PRIMARY KEY NOT NULL,
  shipmentId TEXT NOT NULL REFERENCES shipments(id),
  operationCode TEXT NOT NULL,
  operationName TEXT NOT NULL,
  operationDate TEXT NOT NULL,
  reason TEXT,
  source TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS containerItems (
  id TEXT PRIMARY KEY NOT NULL,
  containerId TEXT NOT NULL REFERENCES containers(id),
  shipmentId TEXT REFERENCES shipments(id),
  childContainerId TEXT REFERENCES containers(id),
  addedAt TEXT NOT NULL,
  removedAt TEXT,
  operatorId TEXT,
  source TEXT NOT NULL,
  CHECK ((shipmentId IS NOT NULL AND childContainerId IS NULL) OR
         (shipmentId IS NULL AND childContainerId IS NOT NULL)),
  CHECK (childContainerId IS NULL OR childContainerId <> containerId)
);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_container_item_per_shipment
  ON containerItems(shipmentId)
  WHERE shipmentId IS NOT NULL AND removedAt IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS one_active_parent_per_child_container
  ON containerItems(childContainerId)
  WHERE childContainerId IS NOT NULL AND removedAt IS NULL;

CREATE TRIGGER IF NOT EXISTS validate_container_model_weights_on_insert
BEFORE INSERT ON containers
WHEN NEW.tareWeightGrams <> (SELECT tareWeightGrams FROM containerModels WHERE id = NEW.containerModelId)
  OR NEW.grossWeightGrams > (SELECT maxWeightGrams FROM containerModels WHERE id = NEW.containerModelId)
BEGIN
  SELECT RAISE(ABORT, 'CONTAINER_MODEL_WEIGHT_CONSTRAINT');
END;

CREATE TRIGGER IF NOT EXISTS validate_container_model_weights_on_update
BEFORE UPDATE OF containerModelId, tareWeightGrams, grossWeightGrams ON containers
WHEN NEW.tareWeightGrams <> (SELECT tareWeightGrams FROM containerModels WHERE id = NEW.containerModelId)
  OR NEW.grossWeightGrams > (SELECT maxWeightGrams FROM containerModels WHERE id = NEW.containerModelId)
BEGIN
  SELECT RAISE(ABORT, 'CONTAINER_MODEL_WEIGHT_CONSTRAINT');
END;

CREATE TRIGGER IF NOT EXISTS reject_items_in_closed_container
BEFORE INSERT ON containerItems
WHEN (SELECT status FROM containers WHERE id = NEW.containerId) IN ('CLOSED', 'DOCUMENTED', 'DISPATCHED')
BEGIN
  SELECT RAISE(ABORT, 'CONTAINER_NOT_OPEN_FOR_ITEMS');
END;

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY NOT NULL,
  documentType TEXT NOT NULL CHECK (documentType IN ('CONTAINER_LABEL', 'FORM_23A')),
  documentNumber TEXT,
  version INTEGER NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL CHECK (status IN ('NOT_CREATED', 'GENERATED', 'PRINT_PENDING', 'PRINTED', 'PRINT_ERROR', 'SUPERSEDED')),
  containerId TEXT REFERENCES containers(id),
  batchId TEXT,
  generatedAt TEXT NOT NULL,
  content TEXT,
  createdAt TEXT NOT NULL,
  CHECK (documentType <> 'CONTAINER_LABEL' OR containerId IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS documentContainers (
  documentId TEXT NOT NULL REFERENCES documents(id),
  containerId TEXT NOT NULL REFERENCES containers(id),
  PRIMARY KEY (documentId, containerId)
);

CREATE TABLE IF NOT EXISTS printJobs (
  id TEXT PRIMARY KEY NOT NULL,
  documentId TEXT NOT NULL REFERENCES documents(id),
  attemptNumber INTEGER NOT NULL CHECK (attemptNumber >= 1),
  attemptedAt TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS', 'ERROR')),
  errorMessage TEXT,
  operatorId TEXT,
  createdAt TEXT NOT NULL,
  UNIQUE (documentId, attemptNumber)
);

CREATE TABLE IF NOT EXISTS dispatches (
  id TEXT PRIMARY KEY NOT NULL,
  documentId TEXT NOT NULL UNIQUE REFERENCES documents(id),
  batchId TEXT NOT NULL UNIQUE,
  operatorId TEXT,
  dispatchedAt TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auditLogs (
  id TEXT PRIMARY KEY NOT NULL,
  eventType TEXT NOT NULL CHECK (eventType IN ('CREATED', 'UPDATED', 'STATUS_CHANGED', 'SEARCHED', 'ELIGIBILITY_CHECKED', 'DOCUMENT_GENERATED', 'PRINT_ATTEMPTED', 'DISPATCHED')),
  objectType TEXT NOT NULL,
  objectId TEXT NOT NULL,
  occurredAt TEXT NOT NULL,
  source TEXT NOT NULL,
  changes TEXT,
  description TEXT
);

-- Source rules retain conditional limits and multi-interval geography.
CREATE TABLE IF NOT EXISTS referenceZones (
  id TEXT PRIMARY KEY,
  indexRanges TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS referenceRoutes (
  sourceRow INTEGER PRIMARY KEY,
  originOffice TEXT NOT NULL, classification TEXT NOT NULL, mailType TEXT NOT NULL,
  category TEXT NOT NULL, rank TEXT NOT NULL, dispatchMethod TEXT NOT NULL,
  countryCodes TEXT NOT NULL, zoneId TEXT NOT NULL REFERENCES referenceZones(id),
  containerDirectionId TEXT NOT NULL, invoiceDirectionId TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS referenceModels (
  containerType TEXT NOT NULL, model TEXT NOT NULL, tareGrams INTEGER,
  limitRule TEXT NOT NULL, note TEXT NOT NULL,
  PRIMARY KEY(containerType, model)
);
CREATE TABLE IF NOT EXISTS referenceCompatibility (
  containerType TEXT NOT NULL, mailGroup TEXT NOT NULL, rule TEXT NOT NULL,
  PRIMARY KEY(containerType, mailGroup)
);

CREATE TABLE IF NOT EXISTS mail_ranks (
  code TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  allowedMailTypes TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS container_categories (
  code TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  attachmentGroup TEXT NOT NULL,
  rule TEXT NOT NULL,
  priority INTEGER NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS container_attachment_types (
  code TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  sourceGroup TEXT NOT NULL,
  rule TEXT NOT NULL,
  priority INTEGER NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS container_compatibility (
  categoryCode TEXT NOT NULL REFERENCES container_categories(code),
  containerType TEXT NOT NULL,
  allowed INTEGER NOT NULL CHECK (allowed IN (0, 1)),
  sourceOrder INTEGER NOT NULL,
  PRIMARY KEY(categoryCode, containerType)
);

CREATE TABLE IF NOT EXISTS operators (
  id TEXT PRIMARY KEY NOT NULL,
  login TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  passwordHash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS operator_sessions (
  tokenHash TEXT PRIMARY KEY NOT NULL,
  operatorId TEXT NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  csrfToken TEXT NOT NULL,
  expiresAt INTEGER NOT NULL
);
