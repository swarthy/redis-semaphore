import createDebug from 'debug'

import type { RedisClient } from '../types.js'
import { redisZRem } from '../utils/client.js'

const debug = createDebug('redis-semaphore:redlock-mutex:release')

export async function releaseRedlockSemaphore(
  clients: RedisClient[],
  key: string,
  identifier: string
): Promise<void> {
  debug(key, identifier)
  const promises = clients.map(client =>
    redisZRem(client, key, identifier).catch(() => 0)
  )
  const results = await Promise.all(promises)
  debug('results', results)
}
