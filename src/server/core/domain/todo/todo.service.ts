import { Data, Effect, Layer, ServiceMap } from 'effect'
import type { Prisma } from '#/generated/prisma/client.js'
import {
  TodoRepository,
  TodoRepositoryLayer,
} from '../../repositories/todo.repository'
import type { DomainErrorShape } from '../../shared/helpers/effect-utils'

export class TodoValidationError extends Data.TaggedError(
  'TodoValidationError',
)<DomainErrorShape> {}

export class TodoService extends ServiceMap.Service<
  TodoService,
  TodoServiceShape
>()('TodoService') {}

export type TodoServiceShape = Effect.Success<typeof makeTodoService>

const makeTodoService = Effect.gen(function* () {
  const todoRepo = yield* TodoRepository

  return {
    createTodo: (args: { title: string }) =>
      Effect.gen(function* () {
        const title = args.title.trim()

        if (!title) {
          return yield* new TodoValidationError({
            message: 'Todo title is required',
            userMessage: 'Enter a title before creating a todo.',
            category: 'validation',
            severity: 'low',
            strategy: 'log',
          })
        }

        return yield* todoRepo.create({
          data: { title },
        })
      }),

    readTodos: <T extends Prisma.TodoFindManyArgs>(args: T) =>
      todoRepo.readMany(args),
  }
})

export const todoServiceLive = Layer.effect(TodoService, makeTodoService)

export const TodoServiceLayer = todoServiceLive.pipe(
  Layer.provide(TodoRepositoryLayer),
)
