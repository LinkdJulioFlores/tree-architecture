# Tree Architecture Demo

A small TanStack Start app that shows one way to structure server code with
Effect, Prisma, and clear feature layers.

The app includes a working Todo example. It is intentionally simple so you can
run it, create a few todos, and then inspect how the request moves through the
server architecture.

## Quick Start

Install dependencies:

```bash
pnpm install
```

Generate Prisma code:

```bash
pnpm db:generate
```

Create or update the local SQLite database:

```bash
pnpm db:push
```

Run the app:

```bash
pnpm dev
```

Open the local URL printed by Vite, usually:

```txt
http://localhost:3000
```

## What to Try

Start with the home page. Add a todo and refresh the page. The app stores todos
in the local SQLite database defined by `DATABASE_URL` in `.env`.

If you want sample data, run:

```bash
pnpm db:seed
```

## Project Stack

- TanStack Start and TanStack Router
- React 19
- Effect v4 beta.25 with `ServiceMap`
- Prisma 7 with SQLite
- Better Auth
- shadcn/ui
- pnpm

## How the Todo Feature Works

The Todo feature follows the same request path every time:

```txt
Route
  -> Handler
  -> Workflow
  -> Service
  -> Repository
  -> Prisma
```

Files to read in order:

1. `src/routes/index.tsx`
2. `src/server/core/app/handlers/create-todo.handler.ts`
3. `src/server/core/workflows/todo/todo.workflow.ts`
4. `src/server/core/domain/todo/todo.service.ts`
5. `src/server/core/repositories/todo.repository.ts`

The important idea is that each layer has one job:

- The route renders UI and calls server functions.
- The handler validates input and runs an Effect program with `runServerEffect`.
- The workflow coordinates the use case and owns transactions.
- The service contains business rules.
- The repository talks to Prisma.

## Transactions

The Todo create flow uses a transaction even though the operation is small. This
keeps the demo close to how larger features should work.

In `src/server/core/workflows/todo/todo.workflow.ts`, `createTodo` wraps the
service call with:

```ts
prisma.$transaction(
  Effect.gen(function* () {
    return yield* todoSvc.createTodo(args)
  }),
)
```

That means future multi-step workflows can add more service calls inside the
same transaction without changing the handler or route.

## Prisma and Effect

Prisma code is generated from `prisma/schema.prisma`.

This project generates two things:

- The normal Prisma client in `src/generated/prisma`
- An Effect-friendly Prisma service in `src/generated/prisma/effect`

The Effect Prisma service is what repositories use. It provides model methods
like `prisma.todo.create(...)` and transaction helpers like
`prisma.$transaction(...)`.

When you change the Prisma schema, run:

```bash
pnpm db:generate
pnpm db:push
```

## Auth

Better Auth is wired up and backed by Prisma. The auth tables are already in
`prisma/schema.prisma`:

- `User`
- `Session`
- `Account`
- `Verification`

The auth API route lives at:

```txt
src/routes/api/auth/$.ts
```

## Useful Commands

```bash
pnpm dev
pnpm types
pnpm lint
pnpm test
pnpm build
pnpm db:generate
pnpm db:push
pnpm db:seed
```

## Adding Another Feature

Use Todo as the template:

1. Add repository methods in `src/server/core/repositories`.
2. Add service logic in `src/server/core/domain/<feature>`.
3. Add workflow orchestration in `src/server/core/workflows/<feature>`.
4. Compose the workflow layer in `src/server/core/workflows/<feature>`.
5. Add one handler file per server action in `src/server/core/app/handlers`.
6. Call the handler from a route or component.

Keep database calls in repositories. Keep transactions in workflows. Keep
handlers focused on validation, DTO shaping, and `runServerEffect`.

## Developing with AI

When you want an AI coding agent to add a feature, start by giving it the
architecture rules and asking it to create a roadmap before implementation.

Copy this into your AI chat:

```txt
Read the implementation rules and server architecture under docs/.
Then proceed with <feature>.

Before coding:
- Use web search to research the feature area and current market patterns.
- Create a roadmap folder under docs/.
- Add a roadmap document that explains the feature, entities, user flows,
  architecture slice, implementation phases, and open questions.
- Follow the handler -> workflow -> service -> repository architecture.
- Keep transactions in workflows and database access in repositories.
```

Replace `<feature>` with the thing you want to build, for example:

```txt
Read the implementation rules and server architecture under docs/.
Then proceed with inventory transfers.
```

## Architecture Docs

For the full rules and examples, read:

- `docs/architecture/ai-feature-implementation-guide.md`
- `docs/architecture/server-architecture.md`
- `docs/architecture/handler-layer.md`
- `docs/architecture/workflow-layer.md`
- `docs/architecture/service-layer.md`
- `docs/architecture/repository-layer.md`
