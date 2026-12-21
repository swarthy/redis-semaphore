import type { NodeRedisLike, RedisClient } from '../types.js'

function isNodeRedis(client: RedisClient): client is NodeRedisLike {
  // node-redis uses camelCase command names (`evalSha`, `zRem`); ioredis uses lowercase
  return 'evalSha' in client
}

export function getConnectionName(client: RedisClient): string {
  const name = isNodeRedis(client)
    ? client.options?.name
    : client.options?.connectionName
  return name ? `<${name}>` : '<unknown client>'
}

/**
 * Run `EVALSHA`. `args` is `[...keys, ...argv]`, `keysCount` splits them.
 */
export async function redisEvalSha(
  client: RedisClient,
  sha1: string,
  keysCount: number,
  args: Array<string | number>
): Promise<unknown> {
  if (isNodeRedis(client)) {
    return client.evalSha(sha1, nodeRedisScriptOptions(keysCount, args))
  }
  return client.evalsha(sha1, keysCount, ...args)
}

export async function redisEval(
  client: RedisClient,
  script: string,
  keysCount: number,
  args: Array<string | number>
): Promise<unknown> {
  if (isNodeRedis(client)) {
    return client.eval(script, nodeRedisScriptOptions(keysCount, args))
  }
  return client.eval(script, keysCount, ...args)
}

/**
 * `SET key value PX ttl NX`. Resolves `'OK'` when the key was set, `null` otherwise.
 */
export async function redisSetNXPX(
  client: RedisClient,
  key: string,
  value: string,
  ttlMs: number
): Promise<string | null> {
  return isNodeRedis(client)
    ? client.set(key, value, { PX: ttlMs, NX: true })
    : client.set(key, value, 'PX', ttlMs, 'NX')
}

export function redisZRem(
  client: RedisClient,
  key: string,
  member: string
): Promise<number> {
  return isNodeRedis(client)
    ? client.zRem(key, member)
    : client.zrem(key, member)
}

// node-redis only accepts strings as command arguments
function nodeRedisScriptOptions(
  keysCount: number,
  args: Array<string | number>
): { keys: string[]; arguments: string[] } {
  const strings = args.map(String)
  return { keys: strings.slice(0, keysCount), arguments: strings.slice(keysCount) }
}
