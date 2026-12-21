import createDebug from 'debug'
import { RedisClient } from '../types.js'
import { redisZRem } from '../utils/client.js'

const debug = createDebug('redis-semaphore:semaphore:release')

export async function releaseSemaphore(
  client: RedisClient,
  key: string,
  identifier: string
): Promise<void> {
  debug(key, identifier)
  const result = await redisZRem(client, key, identifier)
  debug('result', typeof result, result)
}
