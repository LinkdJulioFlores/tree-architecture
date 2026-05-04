import { Effect, ServiceMap } from 'effect'
import { TodoService } from '../../domain/todo/todo.service'

export class TodoWorkflow extends ServiceMap.Service<
  TodoWorkflow,
  TodoWorkflowShape
>()('TodoWorkflow') {}

export type TodoWorkflowShape = Effect.Success<typeof makeTodoWorkflow>

export const makeTodoWorkflow = Effect.gen(function* () {
  const todoSvc = yield* TodoService

  return {
    createTodo: (args: { title: string }) =>
      Effect.gen(function* () {
        return yield* todoSvc.createTodo(args)
      }),

    readTodos: () =>
      todoSvc.readTodos({
        orderBy: { createdAt: 'desc' },
      }),
  }
})
