import { Layer } from 'effect'
import { PrismaLive } from '#/db'
import { TodoServiceLayer } from '../../domain/todo/todo.service'
import { makeTodoWorkflow, TodoWorkflow } from './todo.workflow'

export const todoWorkflowLive = Layer.effect(
  TodoWorkflow,
  makeTodoWorkflow,
).pipe(Layer.provide(TodoServiceLayer), Layer.provide(PrismaLive))

export const TodoWorkflowLayer = todoWorkflowLive
