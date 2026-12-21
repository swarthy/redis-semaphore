import Redis from 'ioredis'
import type RedisMockCtor from 'ioredis-mock'
import { once } from 'node:events'
import { createClient as createNodeRedisClient } from 'redis'
import { getConnectionName } from '../src/utils/index.js'

/**
 * Which client library the whole suite runs against. Defaults to ioredis;
 * `TEST_REDIS_CLIENT=node-redis` (see `yarn test:node-redis`) switches every test to node-redis.
 */
if (process.env.TEST_REDIS_CLIENT && !['ioredis', 'node-redis'].includes(process.env.TEST_REDIS_CLIENT) ) {
  throw new Error(
    `Unknown TEST_REDIS_CLIENT "${process.env.TEST_REDIS_CLIENT}", expected "ioredis" or "node-redis"`
  )
}
export const useNodeRedis = process.env.TEST_REDIS_CLIENT === 'node-redis'

function serverURL(num: number) {
  return process.env[`REDIS_URI${num}`] || `redis://127.0.0.1:${6000 + num}`
}

function createIORedisClient(num: number | undefined) {
  const client = new Redis(serverURL(num ?? 0), {
    ...(num && { connectionName: `client${num}` }),
    lazyConnect: true,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false, // dont queue commands while server is offline (dont break test logic)
    maxRetriesPerRequest: 0, // dont retry, fail faster (default is 20)

    // https://github.com/luin/ioredis#auto-reconnect
    // retryStrategy is a function that will be called when the connection is lost.
    // The argument times means this is the nth reconnection being made and the return value represents how long (in ms) to wait to reconnect.
    retryStrategy() {
      return 100 // for tests we disable increasing timeout
    }
  })
  client.on('error', err => {
    console.log('Redis client error:', err.message)
  })
  return client
}

function createNodeRedisTestClient(num: number | undefined) {
  const client = createNodeRedisClient({
    url: serverURL(num ?? 0),
    ...(num && { name: `client${num}` }),
    disableOfflineQueue: true, // dont queue commands while server is offline (dont break test logic)
    socket: {
      reconnectStrategy: () => 100 // for tests we disable increasing timeout
    }
  })
  client.on('error', err => {
    console.log('Redis client error:', err.message)
  })
  // The tests were written against ioredis' API. Expose the handful of commands they use
  // under their ioredis names/shapes *on the node-redis instance itself*, so the library
  // under test still receives an unmodified node-redis client.
  return Object.assign(client, {
    zadd(key: string, ...scoresAndMembers: Array<string | number>) {
      const members = []
      for (let i = 0; i < scoresAndMembers.length; i += 2) {
        members.push({
          score: Number(scoresAndMembers[i]),
          value: String(scoresAndMembers[i + 1])
        })
      }
      return client.zAdd(key, members)
    },
    async zrange(
      key: string,
      start: number,
      stop: number,
      withScores?: 'WITHSCORES'
    ) {
      if (!withScores) {
        return client.zRange(key, start, stop)
      }
      const entries = await client.zRangeWithScores(key, start, stop)
      return entries.flatMap(({ value, score }) => [value, String(score)])
    },
    zcard: (key: string) => client.zCard(key),
    pttl: (key: string) => client.pTTL(key),
    flushdb: () => client.flushDb()
  })
}

// The test files are typed against the ioredis client. In node-redis mode the helper methods
// above make the node-redis client structurally usable the same way, hence the cast.
function createClient(num: number): Redis {
  return useNodeRedis
    ? (createNodeRedisTestClient(num) as unknown as Redis)
    : createIORedisClient(num)
}

/** A client with no connection name configured. */
export function createUnnamedClient(): Redis {
  return useNodeRedis
    ? (createNodeRedisTestClient(undefined) as unknown as Redis)
    : createIORedisClient(undefined)
}

export const client1 = createClient(1)
export const client2 = createClient(2)
export const client3 = createClient(3)

export const allClients = [client1, client2, client3]

// ioredis-mock deep-imports ioredis' internals (e.g. `ioredis/built/Command`), which only
// exist in the ioredis 5/6 package layout. Under the ioredis-version CI matrix (ioredis@4)
// that import throws, so it's done dynamically and the "ioredis-mock support" describe
// blocks are skipped when it's unavailable, instead of failing every test file that imports
// this module.
// ioredis-mock only makes sense when the suite runs against ioredis.
export let ioredisMockAvailable = !useNodeRedis
let RedisMock: typeof RedisMockCtor | undefined

if (ioredisMockAvailable) {
  try {
    RedisMock = (await import('ioredis-mock')).default
    await import('./ioredisMockCompat.js')
  } catch {
    ioredisMockAvailable = false
  }
}

function createClientMock(num: number) {
  return new RedisMock!(`redis://mock:${4200 + num}`, {
    connectionName: `client-mock${num}`,
    lazyConnect: true,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false, // dont queue commands while server is offline (dont break test logic)
    maxRetriesPerRequest: 0, // dont retry, fail faster (default is 20)

    // https://github.com/luin/ioredis#auto-reconnect
    // retryStrategy is a function that will be called when the connection is lost.
    // The argument times means this is the nth reconnection being made and the return value represents how long (in ms) to wait to reconnect.
    retryStrategy() {
      return 100 // for tests we disable increasing timeout
    }
  })
}

export const clientMock1 = ioredisMockAvailable ? createClientMock(1) : undefined
export const clientMock2 = ioredisMockAvailable ? createClientMock(2) : undefined
export const clientMock3 = ioredisMockAvailable ? createClientMock(3) : undefined

export const allClientMocks = [clientMock1, clientMock2, clientMock3].filter(
  c => c !== undefined
)

beforeAll(async () => {
  await Promise.all(allClients.map(c => c.connect()))
  await Promise.all(allClientMocks.map(c => c.connect()))
})

function isReady(client: Redis): boolean {
  return useNodeRedis
    ? (client as unknown as { isReady: boolean }).isReady
    : client.status === 'ready'
}

beforeEach(async () => {
  await Promise.all(
    allClients.map(c => {
      if (!isReady(c)) {
        console.warn(
          `client ${getConnectionName(c)} is not ready. Wait for ready.`
        )
        return once(c, 'ready')
      }
      return null
    })
  )
  await Promise.all(allClients.map(c => c.flushdb()))
  await Promise.all(allClientMocks.map(c => c.flushdb()))
})

afterAll(async () => {
  await Promise.all(allClients.map(c => c.quit()))
  await Promise.all(allClientMocks.map(c => c.quit()))
  // allClients.forEach(c => c.disconnect())
})
