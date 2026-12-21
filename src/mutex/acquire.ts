import createDebug from 'debug'
import { RedisClient } from '../types.js'
import { redisSetNXPX } from '../utils/client.js'
import { delay } from '../utils/index.js'

const debug = createDebug('redis-semaphore:mutex:acquire')

export interface Options {
  identifier: string
  lockTimeout: number
  acquireTimeout: number
  acquireAttemptsLimit: number
  retryInterval: number
}

export async function acquireMutex(
  client: RedisClient,
  key: string,
  options: Options,
  abortSignal?: AbortSignal
): Promise<boolean> {
  const {
    identifier,
    lockTimeout,
    acquireTimeout,
    acquireAttemptsLimit,
    retryInterval
  } = options
  let attempt = 0
  const end = Date.now() + acquireTimeout
  while (Date.now() < end && ++attempt <= acquireAttemptsLimit) {
    abortSignal?.throwIfAborted()
    debug(key, identifier, 'attempt', attempt)
    const result = await redisSetNXPX(client, key, identifier, lockTimeout)
    debug('result', typeof result, result)
    if (result === 'OK') {
      debug(key, identifier, 'acquired')
      return true
    } else {
      await delay(retryInterval, abortSignal)
    }
  }
  debug(key, identifier, 'timeout or reach limit')
  return false
}
