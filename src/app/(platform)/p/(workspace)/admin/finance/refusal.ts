export type Refusal = { text: string; conflict: boolean }

/** What the client throws carries the words of the server; a lost connection has none for a reader. */
export function refusalOf(error: unknown, fallback: string): Refusal {
  const { statusCode, message } = (error ?? {}) as { statusCode?: number; message?: string }
  return {
    text: statusCode !== undefined && message ? message.replace(/ \(EARS-\d+\)/g, '') : fallback,
    conflict: statusCode === 409,
  }
}
