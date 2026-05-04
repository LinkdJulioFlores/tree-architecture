# AI Feature Implementation Guide

## Purpose

This document is for starting a **new AI coding conversation** when the goal is to add or change a feature in the server application.

Use this alongside [server-architecture.md](/Users/nexus/Documents/senior-design/gws-procurement/docs/architecture/server-architecture.md).

`server-architecture.md` explains the architecture.

This document explains **how to actually implement a feature without breaking the architecture**.

It is intentionally procedural. Follow the order in this document.

---

## Non-Negotiable Rules

If you violate any of these, stop and restructure the implementation.

1. Handlers call workflows only.
2. Workflows call services only.
3. Services call repositories only.
4. Repositories do persistence only.
5. No layer may call a sibling layer.
6. A workflow must never call another workflow.
7. A service must never call another service unless the repo already uses that pattern intentionally and it is already established for that domain. Default rule: do not do it.
8. A handler must never call a service or repository.
9. A workflow layer must not provide repositories directly to the workflow.
10. Transactions belong to workflows, not services or repositories.
11. Handler `zod` schemas belong in handlers, not workflows.
12. Handler validators must not import runtime code from `generated/client` and use `generated/enums`.
13. Permission checks authorize mutations; role capabilities route responsibility and visibility.
14. Do not hard-code role names for notification audiences, action queues, or assignment pools when a capability describes the business responsibility.
15. Before adding joins, counts, aggregates, or extra payload to an existing handler, inspect every caller. If only one page needs heavier data, create a narrower handler for that page instead of slowing unrelated call sites.

The dependency direction is:

```txt
Handler -> Workflow -> Service -> Repository
```

Nothing else.

---

## What AI Usually Gets Wrong

These are the recurring failure modes this guide is meant to prevent.

1. It forgets to export the handler input type.
2. It puts business logic in the handler.
3. It makes a workflow call a repository directly.
4. It makes a workflow call another workflow.
5. It wires repositories into a workflow layer.
6. It skips response shaping in the handler.
7. It returns Prisma `Decimal` values directly to the frontend.
8. It mixes orchestration and domain logic in one layer.
9. It uses `as unknown as Effect.Effect<...>` to force handler or workflow types instead of fixing inference at the source.
10. It uses `yield* Effect.fail(...)` with a yieldable tagged error instead of yielding the tagged error directly.
11. It exports handler input schemas from workflow files.
12. It imports Prisma enums from `generated/client` in handler schema code.
13. It treats a role name as the business rule instead of using the role capability catalog.
14. It replaces authorization checks with capability checks.
15. It adds joins, counts, or nested payloads to a shared handler without checking all existing callers.

If your implementation does any of the above, it is incomplete.

---

## Required Build Order

When implementing a feature, build it in this order unless there is a strong reason not to.

1. Define the use case in one sentence.
2. Identify the workflow that owns the use case.
3. Identify which service owns each piece of domain logic.
4. Add or update repository methods only after the service contract is clear.
5. Add or update service methods.
6. Add or update workflow methods.
7. Add or update handler schema, types, and response mapping.
8. Wire the route or page to the handler.
9. Run type generation first if schema changed.
10. Run `pnpm types`.

Do not start by editing the route.

Do not start by editing the repository.

Start from the use case and layer ownership.

### Command Execution Rules

These commands must be run sequentially, never in parallel.

1. Do not run `pnpm types`, Prisma generate, Prisma migrate, tests, or any other stateful verification command at the same time as another command.
2. Wait for one command to fully finish before starting the next one.
3. If schema changed, the safe order is:
   1. `pnpm db:generate`
   2. Prisma migration command if the user wants to handle it now
   3. `pnpm types`
   4. tests
4. Never overlap DB commands with typecheck or tests.
5. If a command hangs, prompts for input, or fails on a DB lock, stop and handle that issue before running anything else.

This rule exists because parallel verification can create advisory lock conflicts, misleading failures, and partially generated state.

### Database Migration Rules

If Prisma schema changes are required:

1. Update `schema.prisma`.
2. Run Prisma generation/typecheck steps sequentially.
3. Never manually create or edit Prisma migration folders or `migration.sql` files to force the change through.
4. If `prisma migrate` or `pnpm db:commit` fails, stops for input, or hits a lock, stop and let the user handle the migration step.
5. Do not invent a migration by hand as a fallback.

The AI may change Prisma schema definitions in code, but database migration generation and application should be left to the user whenever tooling does not complete cleanly.

---

## Feature Planning Template

Before writing code, define this explicitly:

```txt
Use case:
Who triggers it:
Workflow owner:
Service owners:
Repository changes:
Handler input schema:
Handler response shape:
Transaction boundary:
Permission gate:
Capability routing:
```

Example:

```txt
Use case: Update an employee's allowed task locations
Who triggers it: Admin in employee edit page
Workflow owner: EmployeeWorkflow.updateEmployee
Service owners: MemberService, EmployeeService, LocationService
Repository changes: member update, employee read/update, location reads
Handler input schema: employee id, member id, allowedLocationIds, roles, editable fields
Handler response shape: updated employee DTO safe for frontend
Transaction boundary: workflow
Permission gate: organization member update permission
Capability routing: none
```

Use `Permission gate` for the explicit authorization check that protects the mutation.

Use `Capability routing` when the feature needs to find or inform the relevant people in the procurement lifecycle. Examples include notification recipients, dashboard queues, approval candidate pools, sourcing work queues, receiving queues, and inventory exception ownership.

Capability routing is not a substitute for authorization.

---

## Role Capability Checklist

Before adding a hard-coded role check, ask which question the code is answering.

If the question is "can this performer execute this protected action?", use:

```ts
yield* memberSvc.ensurePerformerPermissionsOrFail(...)
```

If the question is "who needs to know or act on this part of the flow?", use the role capability catalog:

```ts
memberHasCapability(member.role, 'ASSIGN_PR_COST_CENTERS')
getRolesForCapability('APPROVE_PURCHASE_REQUEST')
```

Current capability-owned surfaces:

1. Notification audience resolution
2. Role-specific action queues
3. Assignment candidate filtering
4. Dashboard visibility for operational queues
5. Procurement lifecycle feedback loops

Keep capability names procurement-oriented. Prefer `ASSIGN_PR_COST_CENTERS` or `REVIEW_BUDGET_CONTEXT` over accounting-system language. The product should surface finance context where procurement needs it without becoming a general accounting system.

---

## Handler Checklist

Every handler must have all of the following.

1. A `zod` schema defined in the handler file.
2. An exported input type derived from the schema.
3. A `createServerFn()` export.
4. Middleware if the route requires auth/org context.
5. A single workflow call.
6. Response shaping for frontend-safe output.
7. No business logic.

Minimum pattern:

```ts
import { createServerFn } from '@tanstack/react-start'
import { Effect } from 'effect'
import { z } from 'zod'
import { runServerEffect } from '../../shared/helpers/effect-utils'
import { SomeWorkflow, SomeWorkflowLayer } from '../../workflows/some-domain'

export const UpdateThingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
})

export type UpdateThingInputShape = z.infer<typeof UpdateThingSchema>

export const updateThingFn = createServerFn()
  .inputValidator(UpdateThingSchema)
  .handler(async ({ data, context }) => {
    const program = Effect.gen(function* () {
      const workflow = yield* SomeWorkflow

      return yield* workflow.updateThing({
        performerId: context.user.id,
        performerOrganizationId: context.activeOrganizationId,
        args: data,
      })
    })

    const result = await runServerEffect(program, SomeWorkflowLayer)

    return {
      id: result.id,
      name: result.name,
    }
  })
```

### Handler Inference Rules

1. Let the handler program infer from the workflow call and the returned object.
2. Do **not** force handler types with `as unknown as Effect.Effect<...>`.
3. If inference breaks, fix the workflow or service return types instead of casting in the handler.
4. Always export handler result types from `Awaited<ReturnType<typeof handlerFn>>` so the frontend can infer from the real server contract.
5. When the frontend needs the success payload, extract it from the handler result type instead of redefining the shape by hand.
6. Keep type corrections at the workflow boundary. Do not paper over missing workflow typings in the handler.

Preferred pattern:

```ts
export type GetRFQsFnShape = Awaited<ReturnType<typeof getRFQsFn>>

export type RFQWithRelations = Extract<
  GetRFQsFnShape,
  { ok: true }
>['data']['items'][number]
```

Frontend code should consume handler-derived types like this by default.

Correct:

```ts
const program = Effect.gen(function* () {
  const workflow = yield* SomeWorkflow

  const result = yield* workflow.updateThing({...})

  return {
    id: result.id,
    amount: result.amount.toString(),
  }
})
```

Wrong:

```ts
const program = Effect.gen(function* () {
  ...
}) as unknown as Effect.Effect<SomeShape, unknown, SomeWorkflow>
```

### Handler Rules

1. Export the schema.
2. Export the input type.
3. Export the response/result type from the handler itself using `Awaited<ReturnType<typeof handlerFn>>`.
4. Convert Prisma `Decimal` in the handler before returning. Prefer the shared `serializeDecimals` helper from [effect-utils.ts](/Users/nexus/Documents/senior-design/gws-procurement/src/server/core/shared/helpers/effect-utils.ts).
5. Never call `Service` or `Repository` from a handler.
6. Keep all handler `zod` schemas in the handler file that uses them.
7. If the schema needs Prisma enums, import them from `generated/enums`, not `generated/client`.
8. Before expanding an existing handler response, inspect all call sites. Shared handlers should stay as small as their callers require.

### Handler Payload Scope

Do not casually add joins, counts, aggregates, or nested payloads to an existing handler just because one page needs them.

Required process before changing a shared handler:

1. Search for every caller of the handler.
2. Confirm whether each caller needs the additional data.
3. If the new data is page-specific, create a narrower read handler for that page.
4. Keep the existing handler lightweight when unrelated pages only need the smaller shape.

Example:

```txt
Do not add employee counts, creator details, and unit aggregates to a generic location list if the locations table only needs hierarchy labels.

Create a dedicated location hierarchy/readiness handler for the page that needs the heavier payload.
```

This keeps route loads predictable and prevents one dashboard or table from making unrelated pages slower.

### Handler Anti-Patterns

Wrong:

```ts
const service = yield* EmployeeService
return yield* service.update(...)
```

Wrong:

```ts
const repo = yield* EmployeeRepository
return yield* repo.update(...)
```

Wrong:

```ts
// validation + orchestration + multiple service calls in handler
```

---

## Workflow Checklist

A workflow owns the use case.

Every workflow method should:

1. Accept a use-case-oriented input object.
2. Enforce permission and cross-entity rules.
3. Orchestrate calls to services only.
4. Own the transaction boundary if the operation is atomic.
5. Return a domain result for the handler to shape.

Minimum pattern:

```ts
const makeThingWorkflow = Effect.gen(function* () {
  const thingSvc = yield* ThingService
  const memberSvc = yield* MemberService

  return {
    updateThing: (args: {
      performerId: string
      performerOrganizationId: string
      headers: HeaderShape
      args: {
        id: string
        name: string
      }
    }) =>
      Effect.gen(function* () {
        yield* memberSvc.ensurePerformerPermissionsOrFail(
          { thing: ['update'] },
          args.headers,
        )

        const existing = yield* thingSvc.getByIdOrFail({
          where: {
            id: args.args.id,
            organizationId: args.performerOrganizationId,
          },
        })

        return yield* thingSvc.update({
          where: { id: existing.id },
          data: { name: args.args.name },
        })
      }),
  }
})
```

### Workflow Rules

1. A workflow may call services only.
2. A workflow may not call repositories directly.
3. A workflow may not call another workflow.
4. Shared logic belongs in a service, not another workflow.
5. Do not inject repositories into workflow layers.
6. Do not define or export handler `zod` schemas from workflow files.
7. Workflow method inputs should be explicit TypeScript types or imported type-only contracts, not runtime handler validators.

### Workflow Anti-Patterns

Wrong:

```ts
const repo = yield* ThingRepository
return yield* repo.update(...)
```

Wrong:

```ts
const otherWorkflow = yield* OtherWorkflow
return yield* otherWorkflow.doSomething(...)
```

Wrong layer wiring:

```ts
export const ThingWorkflowLayer = Layer.mergeAll(
  ThingServiceLayer,
  thingRepositoryLive,
)
```

Correct layer wiring:

```ts
export const thingWorkflowLive = Layer.effect(ThingWorkflow, makeThingWorkflow)

export const ThingWorkflowLayer = thingWorkflowLive.pipe(
  Layer.provide(ThingServiceLayer),
  Layer.provide(MemberServiceLayer),
)
```

---

## Service Checklist

A service owns domain behavior for one area.

Every service should:

1. Depend on repositories, not workflows.
2. Encapsulate domain validation and calculations.
3. Offer methods that the workflow can compose.
4. Stay focused on one domain.

Minimum pattern:

```ts
const makeThingService = Effect.gen(function* () {
  const thingRepo = yield* ThingRepository

  return {
    getByIdOrFail: (args: Prisma.ThingFindUniqueArgs) =>
      Effect.gen(function* () {
        const thing = yield* thingRepo.getThing(args)

        if (!thing) {
          return yield* new ThingNotFound(...)
        }

        return thing
      }),

    update: (args: Prisma.ThingUpdateArgs) => thingRepo.update(args),
  }
})
```

### Service Rules

1. A service does not call handlers.
2. A service does not call workflows.
3. A service should not orchestrate multi-domain processes.
4. A service can call repositories and apply domain rules around them.

---

## Repository Checklist

Repositories are the persistence boundary.

Every repository should:

1. Read and write data.
2. Contain state transition persistence rules if the domain already uses that pattern.
3. Stay free of business orchestration.

Repositories do not know about:

1. handlers
2. workflows
3. permissions
4. request headers
5. page behavior

---

## Required Types AI Must Create

When adding or changing a handler, create the schema and input types deliberately. Do not manually cast the handler `Effect` program just to satisfy TypeScript.

Minimum required types:

1. `FeatureSchema`
2. `FeatureInputShape`
3. `FeatureFnShape = Awaited<ReturnType<typeof featureFn>>`
4. Extracted success payload or item types for frontend use when applicable

Example:

```ts
export const CreateWidgetSchema = z.object({
  name: z.string().min(1),
})

export type CreateWidgetInputShape = z.infer<typeof CreateWidgetSchema>
export type CreateWidgetFnShape = Awaited<ReturnType<typeof createWidgetFn>>
export type CreateWidgetResult = Extract<
  CreateWidgetFnShape,
  { ok: true }
>['data']
```

If the handler returns a paginated list or nested payload, also export the extracted item type the frontend actually uses:

```ts
export type GetWidgetsFnShape = Awaited<ReturnType<typeof getWidgetsFn>>
export type WidgetListItem = Extract<
  GetWidgetsFnShape,
  { ok: true }
>['data']['items'][number]
```

Do not hand-maintain duplicate frontend DTOs when the handler already defines the contract.

Do **not** use `as unknown as Effect.Effect<...>` in the handler to manufacture a response type.

---

## Response Shaping Rules

Handlers are responsible for API-safe output.

Always shape before returning if the result includes:

1. `Decimal`
2. internal-only fields
3. nested Prisma payloads that the UI does not need
4. mixed domain objects that need flattening

Preferred default for `Decimal` conversion:

```ts
import { serializeDecimals } from '../../shared/helpers/effect-utils'

return serializeDecimals(result)
```

Use manual mapping only when the handler also needs to remove fields, rename fields, or flatten the response.

Example:

```ts
return {
  id: result.id,
  cost: result.cost.toString(),
  price: result.price.toString(),
  department: result.department
    ? {
        id: result.department.id,
        name: result.department.name,
      }
    : null,
}
```

Do not return raw Prisma graphs just because the type checker allows it.

---

## Browser-Safe Handler Imports

Handlers often run input schemas in environments where browser-safe generated imports matter.

Rules:

1. Define handler `zod` schemas in the handler file that calls `.inputValidator(...)`.
2. Do not export handler schemas from workflow files.
3. If a handler `zod` schema needs Prisma enums, import them from `generated/enums`.
4. If a handler needs Prisma types for browser-visible schema/input code, prefer `generated/browser` where possible.
5. Do not import runtime values from `generated/client` in handler schema code.
6. `import type { Prisma } from 'generated/client'` is acceptable only when it is type-only and not used by runtime schema code.
7. If a handler starts throwing runtime errors like `Buffer is not defined`, `fileURLToPath is not a function`, or other Node API errors in the browser, inspect generated import sources first.

Correct:

```ts
import { ContractStatus, ContractType } from 'generated/enums'
import { Prisma } from 'generated/browser'
```

Risky:

```ts
import { Prisma, ContractStatus } from 'generated/client'
```

The safe default is:

1. `generated/enums` for enums used in `z.enum(...)`
2. `generated/browser` for Prisma namespace types used near handler schema/input code
3. `generated/client` only where runtime client behavior is actually needed

### Handler Schema Ownership

Workflow files are server orchestration modules. Do not put handler validators
there, even if it feels convenient to share `z.infer` types.

Wrong:

```ts
// workflow.ts
export const CreateThingSchema = z.object({ ... })
export type CreateThingInput = z.infer<typeof CreateThingSchema>

// handler.ts
import { CreateThingSchema } from '../../workflows/things'
```

Correct:

```ts
// handler.ts
import { ThingStatus } from 'generated/enums'
import { z } from 'zod'

export const CreateThingSchema = z.object({
  name: z.string().min(1),
  status: z.enum(ThingStatus),
})

export type CreateThingInputShape = z.infer<typeof CreateThingSchema>
```

Then the workflow accepts an explicit use-case input type:

```ts
// workflow.ts
export type CreateThingInput = {
  name: string
  status: ThingStatus
}
```

This prevents client-visible server-function modules from pulling workflow
dependencies that eventually import server-only generated Prisma runtime code.

---

## Paginated List Pattern

When a feature needs an index/list page, do not invent a one-off table flow.

Use the standard pattern:

1. Add a handler that accepts `SearchEntitySchema`
2. Use the owning workflow's `readManyWithCount` path
3. Serialize all `Decimal` values in the handler
4. Return:

```ts
{
  items: ...,
  pagination: {
    page,
    limit,
    total,
    pages,
  },
}
```

5. Build the page with `EntityTablePage`
6. Keep column definitions in a separate `columns.tsx`
7. Add breadcrumb/navigation entry when the route is part of the app structure

Do not start by building the route and manually hand-rolling pagination state.

Reference:

1. [ui-entity-table-pattern.md](/Users/nexus/Documents/senior-design/gws-procurement/docs/ui-entity-table-pattern.md)
2. [entity-table-page.tsx](/Users/nexus/Documents/senior-design/gws-procurement/src/components/entity-table-page.tsx)

---

## Shared Read-Model Logic

If multiple pages need the same derived operational state, do not duplicate the calculation in each route.

Examples:

1. invoice match status
2. contract health / expiry / utilization state
3. service invoiceability summaries

Preferred pattern:

1. Put the pure calculation in `src/lib/...`
2. Reuse it in handlers, list pages, detail pages, and dashboard surfaces
3. Keep it free of framework concerns and database access

Good:

```ts
// src/lib/vendors/contract-health.ts
export function getContractHealth(...) { ... }
```

Then reuse it in:

1. list handlers
2. detail handlers
3. dashboard handlers
4. UI pages that need consistent display state

This prevents drift where list/detail/dashboard all compute slightly different statuses.

---

## Transaction Rules

If an operation must succeed or fail as one unit, the workflow owns that boundary.

1. Start the transaction in the workflow.
2. Call services inside the transaction context.
3. Do not start transactions in a service.
4. Do not start transactions in a repository.

If you are unsure whether a transaction is needed, ask:

```txt
Will partial success corrupt business state?
```

If yes, the workflow should own a transaction.

---

## File Creation Recipe

For a new feature, use this sequence.

1. Update or add repository methods.
2. Update or add service methods.
3. Update or add workflow methods.
4. Update or add handler schema and types.
5. Update route/page usage.
6. Run verification.

Typical file touch points:

```txt
src/server/core/repositories/<domain>.repository.ts
src/server/core/domain/<domain>/<domain>.service.ts
src/server/core/domain/<domain>/<domain>.layer.ts
src/server/core/workflows/<domain>/<domain>.workflow.ts
src/server/core/workflows/<domain>/<domain>.layer.ts
src/server/core/app/handlers/<feature>.handler.ts
src/routes/... if needed
```

Do not skip the handler type export step.

---

## Workflow Layer Composition Rules

Workflow layers should follow the procurement pattern:

1. export the live workflow layer with `Layer.effect(...)`
2. export the public workflow layer by piping the live layer through repeated `Layer.provide(...)`
3. provide only service layers and infrastructure such as `PrismaLive`
4. keep the dependency stack explicit

Workflow layers should expose the live workflow layer separately, then compose dependencies with `Layer.provide(...)`.

If a handler genuinely needs access to more than one workflow, do not widen shared helpers or compose the layers inline in the handler. Create a dedicated combined layer file close to the owning workflow domain and export that layer explicitly.

Good:

```ts
export const ProcurementAttachmentWorkflowLayer = Layer.mergeAll(
  ProcurementWorkflowLayer,
  AttachmentManagementWorkflowLayer,
)
```

Then in the handler:

```ts
return runServerEffect(program, ProcurementAttachmentWorkflowLayer)
```

Bad:

```ts
return runServerEffect(
  program,
  Layer.mergeAll(ProcurementWorkflowLayer, AttachmentManagementWorkflowLayer),
)
```

Bad:

```ts
Effect.provide(layer as Layer.Layer<any, unknown, never>)
```

Good:

```ts
export const employeeWorkflowLive = Layer.effect(
  EmployeeWorkflow,
  makeEmployeeWorkflow,
)

export const EmployeeWorkflowLayer = employeeWorkflowLive.pipe(
  Layer.provide(EmployeeServiceLayer),
  Layer.provide(MemberServiceLayer),
  Layer.provide(LocationServiceLayer),
  Layer.provide(PrismaLive),
)
```

Bad:

```ts
export const EmployeeWorkflowLayer = Layer.effect(
  EmployeeWorkflow,
  makeEmployeeWorkflow,
).pipe(
  Layer.provideMerge(EmployeeServiceLayer),
  Layer.provideMerge(MemberServiceLayer),
)
```

If a workflow needs repository data, add or extend a service method.

Do not use `Layer.provideMerge(...)` as the default workflow composition pattern when a standard `workflowLive.pipe(Layer.provide(...))` chain is sufficient. Keep the dependency stack explicit and easy to read.

If a workflow method needs explicit `Effect` return types for permission or service errors, define those on the workflow method itself. Do not push that typing problem into the handler.

---

## Error Creation Rules

When failing with a tagged error that already extends `Data.TaggedError`, yield the error directly.

Rules:

1. Do not use plain `Error` in the Effect failure channel.
2. If the error is already a yieldable tagged error, use `yield* new SomeTaggedError(...)`.
3. Do **not** wrap yieldable tagged errors in `Effect.fail(...)`.
4. If you are converting an unknown error, wrap it in a tagged error with structured `details` or `cause`.

Correct:

```ts
if (!entity) {
  return (
    yield *
    new ThingNotFoundError({
      message: 'Thing not found',
      userMessage: 'The requested thing could not be found.',
      category: 'not_found',
      severity: 'low',
      strategy: 'log',
    })
  )
}
```

Wrong:

```ts
if (!entity) {
  return yield* Effect.fail(
    new ThingNotFoundError({
      ...
    }),
  )
}
```

If the failure is still a plain `Error`, convert it to a tagged domain error instead of keeping an untyped failure channel.

---

## Pre-Commit Self-Review For AI

Before finishing, verify all of these.

1. Did I export the handler schema?
2. Did I export the handler input type?
3. Did I add a response type if I reshaped the response?
4. Does the handler call exactly one workflow entry point?
5. Does the workflow call services only?
6. Does the service call repositories only?
7. Did I avoid sibling layer calls?
8. Did I keep transactions in the workflow?
9. Did I convert all `Decimal` values in the handler, preferably with `serializeDecimals`?
10. Did I run `pnpm db:generate` before `pnpm types` if Prisma schema changed?
11. Did I use `generated/enums` or `generated/browser` for handler schema-safe imports where needed?
12. If I added a list route, did I use the standard `SearchEntitySchema -> readManyWithCount -> EntityTablePage` pattern?
13. If the table uses select filters, did the handler schema and filter normalization accept the `EntityTablePage` sentinel value `ALL` and convert it to `undefined` before building Prisma filters?
14. If I derived operational status in more than one place, did I extract a shared pure helper instead of duplicating it?

If any answer is no, the feature is not complete.

---

## Concrete Reference Example

Use these files as a reference implementation:

1. [update-employee.handler.ts](/Users/nexus/Documents/senior-design/gws-procurement/src/server/core/app/handlers/update-employee.handler.ts)
2. [employee.workflow.ts](/Users/nexus/Documents/senior-design/gws-procurement/src/server/core/workflows/employee/employee.workflow.ts)
3. [employee.service.ts](/Users/nexus/Documents/senior-design/gws-procurement/src/server/core/domain/employee/employee.service.ts)

That path shows:

1. exported handler schema and input type
2. handler calling a workflow only
3. workflow calling services only
4. service depending on repository only

Use it as the default pattern unless the feature has a strong reason to differ.
