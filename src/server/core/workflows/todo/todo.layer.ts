import { Layer } from 'effect'
import { TodoServiceLayer } from '../../domain/todo/todo.service'
import { makeTodoWorkflow, TodoWorkflow } from './todo.workflow'

export const todoWorkflowLive = Layer.effect(
  TodoWorkflow,
  makeTodoWorkflow,
).pipe(Layer.provide(TodoServiceLayer))

export const TodoWorkflowLayer = todoWorkflowLive
