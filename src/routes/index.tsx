import { createFileRoute } from '@tanstack/react-router'
import { AlertCircleIcon, ClipboardListIcon, PlusIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Separator } from '#/components/ui/separator'
import { createTodoFn } from '#/server/core/app/handlers/create-todo.handler'
import {
  readTodosFn,
  type TodoListItem,
} from '#/server/core/app/handlers/read-todo.handler'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  const [title, setTitle] = useState('')
  const [todos, setTodos] = useState<TodoListItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function loadTodos() {
    const result = await readTodosFn()

    if (result.ok) {
      setTodos(result.data)
      setError(null)
      return
    }

    setError(result.error.message)
  }

  useEffect(() => {
    void loadTodos()
  }, [])

  async function handleCreateTodo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setIsSubmitting(true)
    const result = await createTodoFn({ data: { title } })
    setIsSubmitting(false)

    if (!result.ok) {
      setError(result.error.message)
      return
    }

    setTitle('')
    await loadTodos()
  }

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col justify-center gap-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle>Tree Architecture Starter</CardTitle>
          <CardDescription>
            A small Todo app wired through handler, workflow, service, and
            repository layers.
          </CardDescription>
          <CardAction>
            <Badge variant="secondary">{todos.length} todos</Badge>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          <form onSubmit={handleCreateTodo}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="todo-title">Todo</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="todo-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Add a todo"
                  />
                  <Button
                    disabled={isSubmitting || title.trim().length === 0}
                    type="submit"
                  >
                    <PlusIcon data-icon="inline-start" />
                    Add
                  </Button>
                </div>
                <FieldDescription>
                  New items are persisted through the server architecture slice.
                </FieldDescription>
              </Field>
            </FieldGroup>
          </form>

          {error && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Request failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col">
            {todos.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center">
                <ClipboardListIcon className="text-muted-foreground" />
                <p className="text-sm font-medium">No todos yet</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Add the first item to test the full Tree Architecture path.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col rounded-lg border">
                {todos.map((todo, index) => (
                  <li className="flex flex-col" key={todo.id}>
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="truncate text-sm">{todo.title}</span>
                      <Badge variant="outline">#{todo.id}</Badge>
                    </div>
                    {index < todos.length - 1 && <Separator />}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>

        <CardFooter>
          <p className="text-sm text-muted-foreground">
            Handler response types drive the client list shape.
          </p>
        </CardFooter>
      </Card>
    </div>
  )
}
