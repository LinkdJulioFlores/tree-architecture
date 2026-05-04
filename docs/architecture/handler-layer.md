# Handler Layer Architecture

## Overview

The **Handler Layer** is the entry and exit boundary of the server-side application. It acts as the "Controller" in our architecture, bridging the gap between external requests (HTTP/Server Functions) and internal business orchestration (Workflows).

Handlers are responsible for validating inputs, enforcing session-level security (middleware), and shaping the final response for the frontend.

Must live at: `src/server/core/app/handlers/`

---

## Naming Convention

To maintain a predictable and searchable codebase, all handlers MUST follow this naming convention:

- **Template**: `[action]-[entity].handler.ts`
- **Examples**:
    - `create-asset.handler.ts`
    - `read-purchase-request.handler.ts`
    - `update-organization.handler.ts`
    - `delete-unit-template.handler.ts`

Handlers that perform specialized dashboard reads or complex multi-entity reports should use descriptive names like `catalog-dashboard.handler.ts`.

---

## Enum Safety & Browser Bundling

To prevent server-side code (Direct database drivers, Prisma Client internals) from leaking into the browser bundle, **Enums must never be imported from `generated/client`**.

### Import Rules:
- ✅ **DO** import enums from `generated/browser` or `generated/enums`.
- ❌ **DO NOT** import enums from `generated/client` (this will cause SSR/hydration bloat and potential security leaks).

```typescript
// ✅ CORRECT
import { UnitStatus, UnitCondition } from 'generated/browser'

// ❌ INCORRECT
import { UnitStatus } from 'generated/client'
```

---

## Core Responsibilities

### 1. Input Validation
Handlers are the first line of defense. They must use **Zod** or equivalent validators to ensure the request payload matches the expected schema before any workflow is invoked.

### 2. Middleware Orchestration
Handlers manage the execution of server-side middleware for:
- Authentication (Ensuring a valid session exists).
- Organization Context (Ensuring the user has access to the requested `orgSlug`).
- Feature Flagging/Permissions.

### 3. Workflow Invocation
The primary duty of a handler is to invoke exactly **one Workflow**. It provides the internal dependencies (Layers) required by the workflow and passes the validated input.

### 4. Financial Data Sanitization (Decimal → String)
Prisma `Decimal` types do not serialize correctly across the network and can cause SSR/Hydration errors. Handlers MUST sanitize all financial data by converting `Decimal` values to `string` or `number` before returning them to the client.

---

## Prohibited Actions

Handlers are thin boundaries. They MUST NOT:
1. **Contain Business Logic**: Business decisions live in Services.
2. **Access Repositories Directly**: Orchestration lives in Workflows.
3. **Execute Side Effects**: Effects (emails, notifications) should be triggered by the Workflow layer.

---

## Structure of a Handler

A typical handler follows this structure:

```typescript
export const createXHandler = createServerFn()
  .middleware([RequireAuthMiddleware, RequireActiveOrgMiddleware])
  .inputValidator(CreateXInput)
  .handler(async ({ input, context }) => {
    const { organizationId } = context
    
    const program = Effect.gen(function* () {
      const workflow = yield* XWorkflow
      return yield* workflow.execute(input, organizationId)
    })

    return runServerEffect(program, XWorkflowLayer)
  })
```

---

## Layer Dependency Matrix

| From Layer | Call DOWN to | Call SIDEWAYS to | Call UP to |
| :--- | :--- | :--- | :--- |
| **Handler** | Workflows | **Forbidden** (No Handlers) | N/A (Top of Tree) |

---

## Summary

The **Handler Layer** ensures that every request entering our procurement system is valid, secure, and properly shaped. By strictly separating I/O concerns from business orchestration and enforcing **Enum Safety**, the Handler layer guarantees a high-performance and secure boundary for our frontend application.
