import { Cause, Data, Effect, Exit } from 'effect'
import type { Layer } from 'effect'
import type { Prisma } from '#/generated/prisma/client.js'

export type ErrorStrategy = 'log' | 'email'
export type ErrorSeverity = 'low' | 'medium' | 'high' | 'critical'
export type ErrorCategory =
  | 'validation'
  | 'authorization'
  | 'not_found'
  | 'conflict'
  | 'external'
  | 'system'

export interface DomainErrorShape {
  message?: string
  userMessage?: string
  category: ErrorCategory
  severity: ErrorSeverity
  strategy: ErrorStrategy
  details?: Record<string, string | number | boolean | null>
  traceId?: string
  code?: string
}

export class PrismaQueryFailed extends Data.TaggedError(
  'PrismaQueryFailed',
)<DomainErrorShape> {}

export class PrismaSynthesisFailed extends Data.TaggedError(
  'PrismaSynthesisFailed',
)<DomainErrorShape> {}

export class PrismaEntityNotFound extends Data.TaggedError(
  'PrismaEntityNotFound',
)<DomainErrorShape> {}

function isDomainError(error: unknown): error is DomainErrorShape {
  return (
    typeof error === 'object' &&
    error !== null &&
    ('category' in error || 'userMessage' in error)
  )
}

function defaultSystemError(message: string): DomainErrorShape {
  return {
    message,
    userMessage: 'Something went wrong.',
    category: 'system',
    severity: 'critical',
    strategy: 'log',
  }
}

function normalizeCause(cause: Cause.Cause<unknown>): DomainErrorShape {
  for (const reason of cause.reasons) {
    if (Cause.isFailReason(reason)) {
      const error = reason.error
      return isDomainError(error) ? error : defaultSystemError(String(error))
    }
  }

  for (const reason of cause.reasons) {
    if (Cause.isDieReason(reason)) {
      return defaultSystemError(String(reason.defect))
    }
  }

  return defaultSystemError('Unknown error')
}

function mapStatus(error: DomainErrorShape) {
  switch (error.category) {
    case 'validation':
      return 400
    case 'authorization':
      return 403
    case 'not_found':
      return 404
    case 'conflict':
      return 409
    default:
      return 500
  }
}

export async function runServerEffect<A, E, R>(
  program: Effect.Effect<A, E, R>,
  layer: Layer.Layer<R, unknown, never>,
) {
  const traceId = crypto.randomUUID()
  const exit = await Effect.runPromiseExit(
    program.pipe(Effect.annotateLogs({ traceId }), Effect.provide(layer)),
  )

  return Exit.match(exit, {
    onSuccess: (data) => ({
      ok: true as const,
      data,
    }),
    onFailure: (cause) => {
      const error = normalizeCause(cause)

      return {
        ok: false as const,
        error: {
          message: error.userMessage ?? 'Something went wrong.',
          code: error.code,
          traceId,
          meta: error.details,
          status: mapStatus(error),
        },
      }
    },
  })
}

export type DecimalToString<T> = T extends Prisma.Decimal
  ? string
  : T extends Date
    ? Date
    : T extends (infer U)[]
      ? DecimalToString<U>[]
      : T extends object
        ? { [K in keyof T]: DecimalToString<T[K]> }
        : T

function isDecimal(value: unknown): value is Prisma.Decimal {
  const decimalLike = value as {
    s?: unknown
    e?: unknown
    d?: unknown
    constructor?: { name?: string }
    toString?: unknown
  }

  return (
    typeof value === 'object' &&
    value !== null &&
    (decimalLike.constructor?.name === 'Decimal' ||
      decimalLike.constructor?.name === 'Decimal2' ||
      (typeof decimalLike.s === 'number' &&
        typeof decimalLike.e === 'number' &&
        Array.isArray(decimalLike.d))) &&
    typeof decimalLike.toString === 'function'
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !(value instanceof Date) &&
    !isDecimal(value)
  )
}

export function serializeDecimals<T>(input: T): DecimalToString<T> {
  if (input === null || input === undefined) {
    return input as DecimalToString<T>
  }

  if (isDecimal(input)) {
    return input.toString() as DecimalToString<T>
  }

  if (Array.isArray(input)) {
    return input.map((item) => serializeDecimals(item)) as DecimalToString<T>
  }

  if (isPlainObject(input)) {
    const result: Record<string, unknown> = {}
    const record = input as Record<string, unknown>

    for (const key in record) {
      result[key] = serializeDecimals(record[key])
    }

    return result as DecimalToString<T>
  }

  return input as DecimalToString<T>
}
