# Service Layer Architecture

## Overview

The **Service Layer** is responsible for enforcing domain rules and invariants for entities within the procurement system. 

It acts as the middle-manager in our **Tree Data Structure** architecture:
- **Parent**: Workflows (orchestrate services)
- **Node**: Service (implements business logic)
- **Child**: Repository (handles persistence and integrity)

Services coordinate repository access, validate business constraints, and implement domain-specific operations. 

Must live at: `src/server/core/domain/[domain-name]/`

---

# Responsibilities of the Service Layer

Services enforce the **domain logic** of the procurement system.

Primary responsibilities include:

## 1. Domain Validation

Services ensure all business rules are satisfied before mutations occur.

Examples:

- RFQ must have vendors before submission
- Awarded quantities cannot exceed requested quantities
- Vendor products must belong to the correct organization
- Entities must exist before modification

Example:

```
if (!rfq) {
  return yield* new PrismaEntityNotFound({
    message: 'RFQ not found'
  })
}
```

---

## 2. Lifecycle Orchestration

Entities follow **strict lifecycle state machines**.

While services request the transition (e.g., `submitRFQ`), the **actual enforcement and validation of the transition MUST be defined in the Repository Layer**. This ensures that lifecycle rules remain at the persistence boundary and cannot be bypassed.

Services are responsible for the **domain decision** to transition (e.g., "Is this RFQ ready to be sent?") while Repositories handle the **state machine mechanics**.

Example RFQ lifecycle:

```
DRAFT → SENT → PARTIALLY_RESPONDED → FULLY_RESPONDED → CLOSED
```

Illegal transitions throw domain errors.

Example:

```
assertRFQTransition(rfq.status, RFQStatus.SENT)
```

Transition validation prevents invalid mutations such as:

```
CLOSED → SENT
RESPONDED → DRAFT
```

---

## 3. Aggregate Integrity

Services maintain **aggregate consistency** across related records.

Example:

Closing an RFQ requires:

- validating award allocations
- executing vendor product strategies
- updating purchase request items
- recalculating totals

This ensures the aggregate remains **internally consistent**.

---

## 4. Domain Computation

Services implement calculations that belong to the domain.

Examples:

- recalculating RFQ status based on vendor responses
- calculating awarded quantities
- computing purchase request totals
- mapping RFQ awards to vendor products

Example:

```
const allResponded = vendors.every(
  v => v.status === RFQVendorStatus.RESPONDED
)
```

---

## 5. Guarding Domain Invariants

Services enforce invariants such as:

- RFQ cannot close if items are not fully sourced
- Award quantities cannot exceed requested quantity
- Vendor product linkage must match organization/vendor/product

Example invariant:

```
if (newTotal.gt(prItem.quantity)) {
  return yield* new RFQAwardValidationError(...)
}
```

---

# What Services Are NOT Responsible For

Services **do not**:

## 1. Handle HTTP Requests

Handlers perform request parsing and response shaping.

Services only operate on **domain data**.

---

## 2. Manage Transactions

Transactions are owned by **Workflows**.

Services must remain **transaction agnostic**.

---

## 3. Perform Cross-Domain Orchestration

Complex orchestration across multiple domains belongs in **Workflows**.

Example workflow responsibilities:

- notifications
- automation triggers
- approval flows
- multi-service orchestration

---

## 4. Generate Specialized Sequences/IDs

Generating human-readable, sequential, or formatted numbers (e.g., `PR-2024-00001`) is a **Repository responsibility**. Services consume these IDs from the repository to complete the record.

## 5. Orchestrate Sibling Services

In our **Tree Architecture**, a service MUST NOT call another service. If logic is shared, it should be moved to a more granular, shared service or the orchestration should be moved up to a **Workflow**.

## 6. Format External Output

Handlers shape response DTOs. Services return **domain objects or primitives**.

---

# Service Design Pattern

All services follow the **Effect ServiceMap pattern**.

Example:

```ts
export class RFQService extends ServiceMap.Service<
  RFQService,
  RFQServiceShape
>()('RFQService') {}
```

Services are constructed using:

```
Effect.gen(...)
```

Dependencies are injected via **Effect layers**.

---

# Dependency Model

Services follow a strict **Downward-Only** dependency rule:

- **May Depend On**: Repositories (Children).
- **MUST NOT Depend On**: Other Services (Siblings).
- **MUST NOT Depend On**: Workflows or Handlers (Parents).

Example:
```typescript
const rfqRepo = yield* RFQRepositoryTag // ✅ Allowed child
const vendorProductSvc = yield* VendorProductService // ❌ Forbidden sibling call
```

If a Service needs logic from another domain, the operation should be orchestrated at the **Workflow layer**.

---

# Service Error Model

Services use **domain-specific error types**.

Errors extend `Data.TaggedError`.

Example:

```
export class RFQIllegalTransitionError extends Data.TaggedError(
  'RFQIllegalTransitionError'
)<DomainErrorShape> {}
```

Errors should represent **business rule violations**, not infrastructure failures.

Examples:

| Error                     | Meaning                        |
| ------------------------- | ------------------------------ |
| RFQIllegalTransitionError | Invalid lifecycle change       |
| RFQMissingVendorsError    | RFQ submission without vendors |
| RFQAwardValidationError   | Award allocation invalid       |
| RFQValidationError        | General RFQ domain validation  |

---

# Service Public Interface

Services expose **domain-safe operations**.

Examples from `RFQService`:

```
createRFQ
submitRFQ
cancelRFQ
closeRFQ
expireRFQ
markVendorViewed
markVendorResponded
markVendorDeclined
markVendorRejected
awardRFQItem
applyRFQLineItemToVendorProduct
createFromPurchaseRequest
```

These operations represent **valid domain actions**.

They replace generic CRUD operations that could violate domain rules.

---

# Internal vs Public Logic

Services may define **internal helper logic**.

Example:

```
recalculateRFQStatus
```

These functions:

- enforce domain consistency
- are not necessarily exposed to callers

Internal logic is used to keep service methods clean.

---

# Layer Construction

Services are exposed through **Effect Layers**.

Example:

```
export const RFQServiceLayer = rfqServiceLive.pipe(
  Layer.provide(rfqRepositoryLive),
  Layer.provide(rfqVendorRepositoryLive),
  Layer.provide(rfqVendorLineItemRepositoryLive),
  Layer.provide(purchaseRequestRepositoryLive),
  Layer.provide(productRepositoryLive),
  Layer.provide(VendorProductServiceLayer)
)
```

This allows services to be composed into the runtime dependency graph.

---

# Example Service Flow

Example: `submitRFQ`

Steps:

1. Retrieve RFQ
2. Validate RFQ exists
3. Validate lifecycle transition
4. Validate vendors exist
5. Update RFQ status
6. Update vendor statuses

```
RFQ(DRAFT)
   ↓
submitRFQ()
   ↓
RFQ(SENT)
```

---

# Design Principles

Services follow these architectural principles:

## Explicit Domain Operations

Operations represent business actions, not CRUD.

Example:

```
submitRFQ()
awardRFQItem()
closeRFQ()
```

Not:

```
updateRFQ()
```

---

## Lifecycle Safety

All mutations must respect lifecycle transitions.

---

## Repository Isolation

Repositories provide persistence.

Services provide behavior.

---

## Deterministic Domain Logic

Service methods should behave deterministically given the same inputs.

---

# Summary

The **Service Layer** is the core domain enforcement layer of the procurement system.

It provides:

- lifecycle management
- domain validation
- aggregate consistency
- domain computations
- safe mutation operations

Services guarantee that **all entity mutations preserve business invariants**.
