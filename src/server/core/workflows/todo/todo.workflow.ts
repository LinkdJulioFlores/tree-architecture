import { Effect, ServiceMap } from 'effect'
import { Prisma } from '#/generated/prisma/effect'
import { TodoService } from '../../domain/todo/todo.service'

export class TodoWorkflow extends ServiceMap.Service<
  TodoWorkflow,
  TodoWorkflowShape
>()('TodoWorkflow') {}

export type TodoWorkflowShape = Effect.Success<typeof makeTodoWorkflow>

export const makeTodoWorkflow = Effect.gen(function* () {
  const prisma = yield* Prisma
  const todoSvc = yield* TodoService

  return {
    createTodo: (args: { title: string }) =>
      prisma.$transaction(
        Effect.gen(function* () {
          return yield* todoSvc.createTodo(args)
        }),
      ),

    readTodos: () =>
      todoSvc.readTodos({
        orderBy: { createdAt: 'desc' },
      }),
  }
})
