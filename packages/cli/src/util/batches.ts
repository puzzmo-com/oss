// The API's /graphql route takes 1MiB bodies, leave room for the query and JSON escaping
export const maxBatchBytes = 900_000

/** Splits items, in order, into batches which stay under both a count and the API's request size limit */
export const toBatches = <T>(items: readonly T[], maxCount: number): T[][] => {
  const batches: T[][] = []
  let current: T[] = []
  let currentBytes = 0
  for (const item of items) {
    const bytes = payloadBytes(item)
    if (current.length && (current.length >= maxCount || currentBytes + bytes > maxBatchBytes)) {
      batches.push(current)
      current = []
      currentBytes = 0
    }
    current.push(item)
    currentBytes += bytes
  }
  if (current.length) batches.push(current)
  return batches
}

/** The size an item takes up in a request */
export const payloadBytes = (item: unknown) => Buffer.byteLength(JSON.stringify(item), "utf-8")
