# Procurement System Architecture Patterns (AI Agent Reference)

## Purpose

This document describes the **internal architecture patterns** used in the procurement application. It is written primarily for **AI agents and developers generating or modifying code** so they understand how logic must be structured.

The goal is architectural consistency. Every feature should follow the same structural flow and separation of responsibilities.

This document intentionally **excludes infrastructure and deployment concerns**. It only describes **internal application architecture**.

The system follows a layered architecture using **Effect-based workflows and services**.

For an implementation-first checklist aimed at AI coding sessions, also read [ai-feature-implementation-guide.md](/Users/nexus/Documents/senior-design/gws-procurement/docs/architecture/ai-feature-implementation-guide.md).

High‑level execution flow:

```
Handler
  → Workflow
      → Service
          → Repository
```

Each layer has a strictly defined responsibility.

### The Tree Structure Principle

The architecture is structured as a **Tree Data Structure** where the **Workflow is the Root**:

1.  **Nodes only call DOWN**: A node can only invoke logic in the layer directly below it (Workflow -> Service -> Repository).
2.  **NO Sibling Calls**: Nodes on the same level must never call each other. A Workflow cannot call another Workflow; a Service cannot call another Service.
3.  **Strictly Acyclic**: Circular dependencies are physically impossible in this model.

Logic must not leak between layers.

---

# Core Architectural Rules

AI agents and developers must follow these rules when implementing features.

---

## Rule 1 — Handlers define the application boundary

Handlers are the **entry and exit point of the application**.

Handlers are responsible for:

• receiving incoming data
• validating input
• invoking workflows
• shaping outgoing data

Handlers may transform domain objects into **API-safe response structures**.

Example transformations include:

• converting `Decimal` values into strings
• removing internal fields
• reshaping entities into response DTOs

Handlers **must not contain business logic**.

Handlers **must not access repositories directly**.

Handlers **must not orchestrate multiple services**.

Handlers should let their `Effect` programs infer from the workflow call and returned object.

Handlers must **not** use casts such as `as unknown as Effect.Effect<...>` to force a program type. If inference breaks, fix the workflow or service return types instead of patching the handler.

Correct pattern:

```
Handler
  → call Workflow
  → map domain result to response shape
  → return response
```

---

## Rule 2 — Handlers MUST sanitize financial data

Handlers are responsible for preparing domain types for frontend serialization (Seroval).

Any `Decimal` value returned from Prisma (e.g., costs, prices) **must be converted to a `string` or `number`** in the Handler. Failing to do this will cause SSR failures on the client.

Correct pattern:

```typescript
// Inside Handler mapping logic
cost: unit.cost.toString(),
price: unit.price.toNumber()
```

---

## Rule 3 — Workflows orchestrate application operations

Workflows represent **application use cases**.

Examples:

• submit purchase request
• approve purchase request
• create RFQ
• generate purchase order

Workflows coordinate domain services to complete a full operation.

Workflows are responsible for:

• orchestrating service calls
• defining operation ordering
• enforcing cross-entity rules
• controlling transactions

### Important rule

**Workflows may only call services.**

• Workflows must not call repositories directly.
• **Workflows must not call other workflows.** If you need logic from another workflow, that logic should be moved into a shared **Domain Service**.

Correct pattern:

```
Workflow
  → call Service
  → call Service
  → call Service
```

### Forbidden Dependencies

**Workflows must NOT have Repository dependencies in their Effect layers.**

A Workflow's `Effect.gen` and `Layer` should only provide access to Domain Services and infrastructure such as `PrismaLive`. If a Workflow needs data, it must ask a Service, not a Repository.

Incorrect pattern (Forbidden):

```typescript
// ❌ WRONG: Passing Repo to Workflow layer
export const AssetWorkflowLayer = Layer.mergeAll(
  AssetService,
  InventoryTransactionRepositoryTag, // DO NOT DO THIS
)
```

Correct composition pattern:

```typescript
export const assetWorkflowLive = Layer.effect(AssetWorkflow, makeAssetWorkflow)

export const AssetWorkflowLayer = assetWorkflowLive.pipe(
  Layer.provide(AssetServiceLayer),
  Layer.provide(MemberServiceLayer),
  Layer.provide(PrismaLive),
)
```

Do not use handler casts to compensate for poorly typed workflow methods. Fix workflow method return types at the workflow boundary.

---

## Rule 3a — Permissions authorize actions; capabilities route responsibility

Organization permissions and role capabilities are related, but they answer different questions.

Permissions answer:

• Is this performer allowed to execute this protected action?

Capabilities answer:

• Which people are responsible for this part of the procurement flow?

Use permission checks for authorization at workflow entry points:

```typescript
const member =
  yield *
  memberSvc.ensurePerformerPermissionsOrFail(
    { purchaseRequest: ['create'] },
    args.headers,
  )
```

Use role capabilities for routing, visibility, assignment pools, notification audiences, and role-specific dashboard queues.

Examples:

• `ASSIGN_PR_COST_CENTERS` for submitted purchase requests waiting on cost center assignment
• `REVIEW_BUDGET_CONTEXT` for finance-context review during procurement approval
• `APPROVE_PURCHASE_REQUEST` and `APPROVE_PURCHASE_ORDER` for approval-related queues
• `EXECUTE_SOURCING` for RFQ and sourcing work
• `RECEIVE_PURCHASE_ORDER` for receiving work
• `MANAGE_INVENTORY_MOVEMENT` for inventory exceptions and movement operations

Do not hard-code role names inside workflow routing logic when the real question is capability ownership.

Incorrect:

```typescript
const isFinanceReviewer =
  roles.includes('Accountant') || roles.includes('FinanceManager')
```

Correct:

```typescript
const isFinanceReviewer = memberHasCapability(
  member.role,
  'REVIEW_BUDGET_CONTEXT',
)
```

This keeps the behavior composable. The role catalog can decide which roles carry a capability without forcing every workflow, notification resolver, and dashboard handler to know every role name.

Capabilities must not replace permission checks. A capability may make a member a relevant recipient or visible queue owner, but mutation paths still need explicit permission enforcement through the member service.

---

## Rule 4 — Workflows own transactions

Transactions belong exclusively to the **workflow layer**.

No other layer may start or control a transaction.

Reason:

Transactions define the atomic boundary of an application operation, which corresponds directly to a workflow.

Example conceptual flow:

```
Workflow

  start transaction

  service operation
  service operation
  service operation

  commit
```

Services and repositories may execute within the transaction context, but they **must never create transactions themselves**.

---

## Rule 4 — Services implement domain logic

Services contain **business rules and domain behavior**.

Services operate on a specific domain concept.

Examples:

• PurchaseRequestService
• VendorService
• ApprovalPolicyService

Service responsibilities include:

• validating domain invariants
• enforcing business rules
• performing domain calculations
• delegating persistence to repositories

Services should **not orchestrate large multi‑step processes**.

That responsibility belongs to workflows.

---

## Rule 5 — Repositories handle persistence only

Repositories are the **data access layer**.

Repositories are responsible for:

• reading data
• inserting records
• updating records
• deleting records
• **Containing state machines for statuses**: All logic governing valid status transitions (e.g., `PENDING` -> `APPROVED`) belongs here to ensure data integrity.
• **Generating Specialized Identifiers**: Generating sequential or formatted numbers (e.g., `PR-2024-00001`) that provide the final "completed" state for Services.

Repositories must remain thin and focused.

Repositories must **not contain business logic** (except for status state transitions).

Repositories must **not orchestrate operations**.

They simply translate between the domain layer and the database.

---

| Layer      | Responsibility                             | Forbidden Dependencies |
| ---------- | ------------------------------------------ | ---------------------- |
| Handler    | Input/output boundary and response shaping | Repositories, Services |
| Workflow   | Application orchestration and transactions | Repositories           |
| Service    | Domain rules and behavior                  | Workflows, Handlers    |
| Repository | Persistence, **States**, & **IDs**         | Everything             |

---

## Rule 6 — Use Specialized Read Handlers

Avoid creating monolithic read handlers that "fetch everything" for a model. Instead, split handlers based on the **intent of the page**:

1.  **Balance Reads**: Optimized for aggregate quantities and inventory tracking (e.g., `read-unit.handler.ts`).
2.  **Identity Reads**: Optimized for equipment lifecycle, ownership history, and chain-of-custody (e.g., `read-asset.handler.ts`).

If a page only cares about what is in stock, use a balance handler. If it cares about _who_ has an item, use an identity handler.

Before adding joins, counts, aggregates, or extra nested payload to an existing
handler, inspect every caller of that handler.

If only one page needs the heavier data, create a narrower page-specific read
handler instead of expanding the shared handler. Shared handlers should stay as
small as their actual callers require.

This prevents one page from slowing down unrelated pages by pulling data they do
not consume.

---

# Effect Usage Model

All application logic is expressed as **Effect programs**.

This provides:

• composable asynchronous operations
• structured error handling
• predictable execution
• testable workflows

Typical structure:

```
Effect.gen(function* () {

  const result = yield* service.operation(...)

  return result

})
```

All side effects must occur **within Effects**.

---

# Error Handling Standards

Strict adherence to Effect-based error handling is required. Traditional `throw new Error` or untyped `Promise.reject` are **strictly prohibited** in the server.

This provides:

- Typed errors in the Effect signature (E).
- Forced handling or propagation by the compiler.
- Consistent error shapes for the client.

## Standard Pattern

All custom errors must be defined using `Data.TaggedError` with a standard `DomainErrorShape`.

```typescript
export interface DomainErrorShape {
  message: string
  details?: Record<string, unknown>
}

/**
 * Example: Used when a prisma query throws an error
 */
export class PrismaQueryFailed extends Data.TaggedError(
  'PrismaQueryFailed',
)<DomainErrorShape> {}
```

Additional rules:

1. Do not use plain `Error` in an Effect failure channel.
2. If the error already extends `Data.TaggedError`, yield it directly.
3. Do **not** wrap yieldable tagged errors in `Effect.fail(...)`.
4. If you catch an unknown error, convert it to a tagged domain error and preserve useful `details` or `cause`.

Correct:

```typescript
if (!invoice) {
  return (
    yield *
    new InvoiceNotFound({
      message: 'Invoice not found',
      details: { invoiceId },
    })
  )
}
```

Incorrect:

```typescript
if (!invoice) {
  return (
    yield *
    Effect.fail(
      new InvoiceNotFound({
        message: 'Invoice not found',
        details: { invoiceId },
      }),
    )
  )
}
```

## Error Categories

| Category         | Usage                                | Pattern                                                |
| ---------------- | ------------------------------------ | ------------------------------------------------------ |
| **Data Errors**  | Prisma or database failures          | Use `PrismaQueryFailed` or similar                     |
| **Logic Errors** | Invariant / Business rule violations | Use specific tagged errors (e.g., `InsufficientStock`) |
| **Auth Errors**  | Middleware or permission failures    | Use `Unauthorized` or `Forbidden`                      |

---

# Example Execution Flow

Example: submitting a purchase request.

```
Handler

  submitPurchaseRequestHandler

      ↓

Workflow

  submitPurchaseRequestWorkflow

      ↓

Services

  PurchaseRequestService
  ApprovalPolicyService

      ↓

Repositories

  PurchaseRequestRepository
  ApprovalRepository
```

Handlers shape the response.

Workflows orchestrate the operation and manage transactions.

Services enforce business rules.

Repositories persist data.

---

# Architectural Benefits

This architecture provides:

• strict separation of responsibilities
• predictable structure for AI‑generated code
• clear transaction boundaries
• maintainable domain logic
• scalable feature development

When these rules are followed consistently, the procurement system remains understandable and maintainable even as it grows in complexity.

---

## Further Reading

- [Real-Time Architecture (Durable Objects)](file:///Users/nexus/Documents/senior-design/gws-procurement/docs/architecture/real-time-architecture.md)
