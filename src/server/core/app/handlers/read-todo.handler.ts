import { createServerFn } from '@tanstack/react-start'
import { Effect } from 'effect'
import {
  runServerEffect,
  serializeDecimals,
} from '../../shared/helpers/effect-utils'
import { TodoWorkflow, TodoWorkflowLayer } from '../../workflows/todo'

export const readTodosFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const program = Effect.gen(function* () {
      const workflow = yield* TodoWorkflow
      const result = yield* workflow.readTodos()

      return serializeDecimals(
        result.map((todo: { id: number; title: string }) => ({
          id: todo.id,
          title: todo.title,
        })),
      )
    })

    return runServerEffect(program, TodoWorkflowLayer)
  },
)

export type ReadTodosFnResult = Awaited<ReturnType<typeof readTodosFn>>
export type TodoListItem = Extract<
  ReadTodosFnResult,
  { ok: true }
>['data'][number]
