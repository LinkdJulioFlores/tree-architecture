import { prisma } from '#/db'
import { Effect, Layer, ServiceMap } from 'effect'
import type { Prisma } from '#/generated/prisma/client.js'
import {
  PrismaQueryFailed,
  PrismaSynthesisFailed,
} from '../shared/helpers/effect-utils'

export interface TodoRepositoryShape {
  readonly create: <T extends Prisma.TodoCreateArgs>(
    args: T,
  ) => Effect.Effect<Prisma.TodoGetPayload<T>, PrismaSynthesisFailed>
  readonly readMany: <T extends Prisma.TodoFindManyArgs>(
    args: T,
  ) => Effect.Effect<Prisma.TodoGetPayload<T>[], PrismaQueryFailed>
}

export class TodoRepository extends ServiceMap.Service<
  TodoRepository,
  TodoRepositoryShape
>()('TodoRepository') {}

const makeTodoRepository = Effect.gen(function* () {
  return {
    create: <T extends Prisma.TodoCreateArgs>(args: T) =>
      Effect.tryPromise({
        try: () => prisma.todo.create(args) as Promise<Prisma.TodoGetPayload<T>>,
        catch: (error) =>
          new PrismaSynthesisFailed({
            message: `Failed to create todo: ${String(error)}`,
            userMessage: 'Could not create the todo.',
            category: 'system',
            severity: 'high',
            strategy: 'log',
          }),
      }),

    readMany: <T extends Prisma.TodoFindManyArgs>(args: T) =>
      Effect.tryPromise({
        try: () =>
          prisma.todo.findMany(args) as Promise<Prisma.TodoGetPayload<T>[]>,
        catch: (error) =>
          new PrismaQueryFailed({
            message: `Failed to read todos: ${String(error)}`,
            userMessage: 'Could not read todos.',
            category: 'system',
            severity: 'high',
            strategy: 'log',
          }),
      }),
  } satisfies TodoRepositoryShape
})

export const todoRepositoryLive = Layer.effect(
  TodoRepository,
  makeTodoRepository,
)

export const TodoRepositoryLayer = todoRepositoryLive
