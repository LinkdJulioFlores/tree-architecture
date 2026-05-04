import { createServerFn } from '@tanstack/react-start'
import { Effect } from 'effect'
import { z } from 'zod'
import {
  runServerEffect,
  serializeDecimals,
} from '../../shared/helpers/effect-utils'
import { TodoWorkflow, TodoWorkflowLayer } from '../../workflows/todo'

export const CreateTodoSchema = z.object({
  title: z.string().min(1, 'Title is required'),
})

export type CreateTodoInputShape = z.infer<typeof CreateTodoSchema>

export const createTodoFn = createServerFn({ method: 'POST' })
  .inputValidator(CreateTodoSchema)
  .handler(async ({ data }) => {
    const program = Effect.gen(function* () {
      const workflow = yield* TodoWorkflow
      const result = yield* workflow.createTodo(data)

      return serializeDecimals({
        id: result.id,
        title: result.title,
      })
    })

    return runServerEffect(program, TodoWorkflowLayer)
  })

export type CreateTodoFnResult = Awaited<ReturnType<typeof createTodoFn>>
