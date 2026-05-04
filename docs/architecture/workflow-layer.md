# Workflow Layer Architecture

## Overview

The **Workflow Layer** is the "Root" of the application's **Tree Data Structure**. It represents the primary **Application Use Cases** (e.g., "Submit Purchase Request", "Assign Asset to Employee", "Receive Shipment").

Workflows are responsible for orchestrating multiple Domain Services to complete a single, high-level business operation. They define the "What" happens in the system, while Services and Repositories handle the "How".

Must live at: `src/server/core/workflows/[domain]/`

---

## Core Responsibilities

Workflows govern the orchestration and atomic execution of the application:

### 1. Orchestration of Domain Services
Workflows coordinate calls between different domain services. 

*Example:* An `AssetWorkflow` might call:
1. `AssetService` to create the equipment record.
2. `EmployeeService` to verify the assignee.
3. `InventoryTransactionService` to log the audit trail.

### 2. Transaction Ownership
**Workflows are the ONLY layer permitted to start, commit, or rollback database transactions.** Because a workflow represents a complete operation, it defines the atomic boundary. Neither Services nor Repositories should ever manage transactions.

### 3. Automated Transaction Propagation
Our architecture leverages **Effect Context** to handle transaction plumbing automatically. 
- When a Workflow calls `prisma.$transaction(...)`, it injects a `PrismaTransactionClientService` into the context.
- All children (Services and Repositories) automatically detect this service via a `clientOrTx` helper.
- This allows for **Zero-Leak transactions**: Services remain completely unaware of the transaction while still being governed by its atomic boundary.

### 3. Cross-Domain Integrity
While a Service is an expert in its specific field (e.g., `EmployeeService`), a Workflow ensures that operations involving multiple domains (e.g., `Employee` + `Asset` + `Location`) are handled correctly and consistently.

### 4. Application-Level Error Shaping
Workflows handle errors from multiple services and may map them into a more general "Application Error" or specialized response for the Handler.

---

## The "Tree Structure" Isolation Rules

To maintain a clean and scalable codebase, Workflows MUST follow these strict isolation rules:

### Rule 1: NO Sibling Calls
**A Workflow MUST NOT call another Workflow.** If you need to reuse logic from one workflow in another, that logic MUST be moved into a shared **Domain Service** that both workflows can consume.

### Rule 2: NO Repository Access
**A Workflow MUST NOT call a Repository directly.** Workflows must only interact with children (Services). 

*Note:* While Workflows use the `Prisma` service to initiate `$transaction`, they do not perform CRUD. They provide the **transaction context** that Repositories then use to perform the work.

### Rule 3: Single Entry-Point
Each business use case should have a single, clearly defined workflow method. Handlers should only call one workflow to perform an action.

---

## Structure & Dependency Injection

Workflows follow the **Effect ServiceMap pattern** and use a specific **Piped Layer** structure for dependency injection.

### 1. Workflow Interface
Defines the public application-level operations.

```typescript
export interface AssetWorkflow {
  readonly createAndAssignAsset: (args: CreateAssetArgs) => Effect.Effect<Unit, DomainError>
}
```

### 2. The Piped Effect Layer (Mandatory Pattern)
Workflows provide their dependencies (Services and Infrastructure) using the `.pipe(Layer.provide(...))` pattern. This makes dependencies explicit and avoids "Merging All" into a single bloated layer.

**Correct Pattern:**
```typescript
import { PrismaLive } from '@/db'
import { Layer } from 'effect'
import { AssetServiceLayer } from '../../domain/asset/asset.service'
import { assetWorkflowLive } from './asset.workflow'

export const AssetWorkflowLayer = assetWorkflowLive.pipe(
  Layer.provide(AssetServiceLayer),
  Layer.provide(MemberServiceLayer),
  Layer.provide(EmployeeServiceLayer),
  Layer.provide(LocationServiceLayer),
  Layer.provide(InventoryTransactionServiceLayer),
  Layer.provide(PrismaLive),
)
```

---

## Example Workflow Flow

Example: `assignAssetWorkflow`

1. **Start Transaction**: Wrap the entire operation in `prisma.$transaction(Effect.gen(function* () { ... }))`.
2. **Authorize Action**: Ensure the performer has the right permissions.
3. **Service Logic**: Call `EmployeeService.getEmployee(...)`.
4. **Service Logic**: Call `AssetService.assignToEmployee(...)`.
5. **Service Logic**: Call `InventoryTransactionService.recordAssignment(...)`.
6. **Automatic Cleanup**: If any step fails, the global `$transaction` automatically rolls back all service operations.

---

## Layer Dependency Matrix

| From Layer | Call DOWN to | Call SIDEWAYS to | Call UP to |
| :--- | :--- | :--- | :--- |
| **Workflow** | Services | **Forbidden** (No Workflows) | **Forbidden** (No Handlers) |

---

## Summary

The **Workflow Layer** is the brain of the procurement application. It manages our large-scale operations and ensures that our business data remains atomically consistent across domain boundaries. By enforcing **Sibling Isolation** and **Transaction Ownership**, the Workflow layer guarantees a predictable and maintainable system architecture.
