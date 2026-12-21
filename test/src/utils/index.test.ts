import { getConnectionName } from '../../../src/utils/index'
import { client1, createUnnamedClient } from '../../redisClient'

describe('utils getConnectionName', () => {
  it('should return connection name', async () => {
    expect(getConnectionName(client1)).toEqual('<client1>')
  })
  it('should return unknown if connection name not configured', () => {
    const client = createUnnamedClient()
    expect(getConnectionName(client)).toEqual('<unknown client>')
  })
})
