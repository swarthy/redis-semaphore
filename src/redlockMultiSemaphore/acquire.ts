import createDebug from 'debug'
import { acquireLua } from '../multiSemaphore/acquire/lua.js'
import { RedisClient } from '../types.js'
import { redisZRem } from '../utils/client.js'
import { delay } from '../utils/index.js'
import { getQuorum, smartSum } from '../utils/redlock.js'

const debug = createDebug('redis-semaphore:redlock-multi-semaphore:acquire')

export interface Options {
  identifier: string
  lockTimeout: number
  acquireTimeout: number
  acquireAttemptsLimit: number
  retryInterval: number
}

export async function acquireRedlockMultiSemaphore(
  clients: RedisClient[],
  key: string,
  limit: number,
  permits: number,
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
  const quorum = getQuorum(clients.length)
  let now: number
  while ((now = Date.now()) < end && ++attempt <= acquireAttemptsLimit) {
    abortSignal?.throwIfAborted()
    debug(key, identifier, 'attempt', attempt)
    const promises = clients.map(client =>
      acquireLua(client, [key, limit, permits, identifier, lockTimeout, now])
        .then(result => +result)
        .catch(() => 0)
    )
    const results = await Promise.all(promises)
    if (results.reduce(smartSum, 0) >= quorum) {
      debug(key, identifier, 'acquired')
      return true
    } else {
      const promises = clients.map(client =>
        redisZRem(client, key, identifier).catch(() => 0)
      )
      await Promise.all(promises)
      await delay(retryInterval, abortSignal)
    }
  }
  debug(key, identifier, 'timeout or reach limit')
  return false
}
