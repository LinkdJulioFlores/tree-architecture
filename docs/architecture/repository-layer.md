# Repository Layer – Procurement Application

## Purpose

The repository layer is responsible for **all database interaction** in the procurement application. Repositories encapsulate access to Prisma and expose typed operations that return `Effect` values. They do not contain business logic. Their sole responsibility is reading and writing domain entities.

This layer exists to provide:

- A consistent abstraction over Prisma queries
- Typed access to database entities
- Error normalization
- Dependency injection through Effect services

Repositories are consumed by **domain services and workflows**, never directly by handlers.

Must only live at: src/server/core/repositories/

---

## Core Principles

### 1. Repositories Only Access the Database

Repositories contain **no business logic**.

Allowed:

- `create`
- `read`
- `update`
- `delete`
- simple aggregations

Not allowed:

- validation rules
- approval logic
- workflow decisions
- cross-entity orchestration

Exceptions:

Repositories may facilitate **Lifecycle and Identity Integrity**:

1.  **State Machine Constraints**: Repositories enforce valid status transitions (e.g., updates may include conditions that ensure the entity is currently `DRAFT` before allowing a mutation). This is implemented through database `where` clauses or guarded updates.
2.  **Specialized Identifier Generation**: Human-readable, sequential, or formatted numbers (e.g., `PR-2024-00001`) are generated here. This often requires atomic database operations (like `upsert` and `increment`) to ensure uniqueness and order.
3.  **Persistence-Type Integrity**: Repository contracts must preserve the Prisma payload shape requested by callers. If a service passes `include` or `select`, the repository method must be generic enough to return the corresponding `Prisma.*GetPayload<T>` rather than erasing relations from the type.
4.  **Storage-Type Fidelity for Aggregates**: Aggregate methods should expose the actual persistence type returned by Prisma. For decimal-backed quantity/value fields, repositories should return `Decimal` consistently instead of loosely coercing to `number`.

These constraints ensure lifecycle and identity integrity but do not represent domain decisions. Domain logic (e.g., *when* to approve) remains in the **Service** or **Workflow** layers.

---

### 2. Sequence and Identifier Generation

The repository is the authority for generating human-readable identifiers. 

Example: `PurchaseRequestRepository.getNextPurchaseRequestSequence()`

This logic belongs in the repository because it requires:
- Atomic database operations (increments)
- Organizational/Yearly scoping (metadata checks)
- Ensuring uniqueness at the persistence layer

Services consume these generated IDs to provide a "Complete" domain entity back to the Workflow.

---

### 3. All Operations Return Effect Values

Every repository method returns an `Effect`.

Example shape:

```
Effect<SuccessType, ErrorType>
```

This ensures:

- explicit error handling
- composability with other effects
- compatibility with workflows and services

Repositories never return raw promises.

---

### 3. Prisma is Wrapped

Repositories wrap Prisma calls so that:

- errors are normalized
- the rest of the system does not depend on Prisma

Example:

```
prisma.rFQ.create(args)
```

is wrapped in an Effect and mapped to a domain error type.

---

### 4. Error Types are Normalized

Prisma errors are converted into structured error types.

Typical repository errors:

- `PrismaQueryFailed`
- `PrismaSynthesisFailed`

This prevents infrastructure errors from leaking into higher layers.

When a repository adds lifecycle guards inside an `update` method, the emitted error type must still match the repository contract. For example, if the repository promises `PrismaUpdateFailed`, then pre-update reads used only to validate a transition should also be mapped into `PrismaUpdateFailed` rather than widening the method to unrelated error tags.

---

### 5. Repositories Are Injected as Services

Repositories are exposed using `ServiceMap.Service` and provided through an Effect `Layer`.

Example:

```
export class RFQRepositoryTag extends ServiceMap.Service<
  RFQRepositoryTag,
  RFQRepository
>()('RFQRepository') {}
```

This allows workflows and services to depend on repositories without manual construction.

---

## Repository Structure

Each repository file follows a consistent structure.

```
Repository Interface
Repository Tag
Implementation Factory
Live Layer
```

### 1. Repository Interface

Defines all operations the repository supports.

Example:

```
export interface RFQRepository {
  createRFQ(...)
  getRFQ(...)
  readMany(...)
  updateRFQ(...)
}
```

This interface represents the contract used by the rest of the system.

For Prisma-backed repositories, CRUD methods should usually be generic:

```
readonly readMany: <T extends Prisma.EntityFindManyArgs>(
  args: T,
) => Effect.Effect<Prisma.EntityGetPayload<T>[], PrismaQueryFailed>
```

This preserves typed relation access for service-layer callers that use `include` or `select`.

---

### 2. Service Tag

The repository is registered as an Effect service.

```
export class RFQRepositoryTag extends ServiceMap.Service<
  RFQRepositoryTag,
  RFQRepository
>()('RFQRepository') {}
```

This tag enables dependency injection.

---

### 3. Implementation Factory

The repository implementation is created using `Effect.gen`.

Example:

```
const makeRepository = Effect.gen(function* () {
  const prisma = yield* PrismaEffect

  const repo: RFQRepository = {
    createRFQ: (args) => prisma.rFQ.create(args),
  }

  return repo
})
```

Inside the factory:

- Prisma is obtained from `PrismaEffect`
- methods are implemented
- errors are mapped

---

### 4. Live Layer

The repository is exposed as an Effect layer.

```
export const rfqRepositoryLive = Layer.effect(
  RFQRepositoryTag,
  makeRepository,
)
```

This layer is later composed into the application runtime.

---

## Example Repository Method

Example implementation pattern:

```
createRFQ: <T extends Prisma.RFQCreateArgs>(args: T) =>
  prisma.rFQ.create(args).pipe(
    Effect.mapError(
      (error) =>
        new PrismaSynthesisFailed({
          message: `Failed to create the RFQ: ${error}`,
        }),
    ),
  )
```

Pattern:

1. Call Prisma
2. Wrap in Effect
3. Map the error

For guarded lifecycle updates, the pattern is:

1. Read the current persisted lifecycle state
2. Enforce the allowed transition map in the repository
3. Perform the update
4. Map all failures to the declared repository error type for that method

For aggregate methods over decimal schema fields, normalize fallback values with `new Prisma.Decimal(0)` rather than `0` so the repository contract remains consistently decimal-typed.

---

## Typical Repository Operations

Most repositories implement a similar set of operations:

```
create
readOne
readMany
readManyWithCount
update
```

Some repositories may also implement:

- `delete`
- `count`
- `aggregate`

But repositories should avoid complex query logic whenever possible.

---

## Interaction with Other Layers

Layer interaction flow:

```
Handler
   ↓
Workflow
   ↓
Domain Service
   ↓
Repository
   ↓
Database
```

Repositories are the **lowest layer in the application architecture**.

They should not depend on any domain services or workflows.

---

## Repository Design Rules

To maintain architectural consistency:

1. Repositories must only access Prisma.
2. Repository methods must return `Effect`.
3. Repositories must normalize errors.
4. Repositories must not implement business rules.
5. Repositories must be exposed through `ServiceMap.Service`.

Following these rules ensures repositories remain simple, testable, and predictable.
