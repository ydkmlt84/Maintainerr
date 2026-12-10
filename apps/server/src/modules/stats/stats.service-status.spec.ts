import { StatsService } from './stats.service'

interface ServiceStatusHarness {
  serviceStatusCacheMs: number
  serviceStatusCache?: {
    timestamp: number
    services: { name: string; status: 'Connected' | 'Disconnected' }[]
  }
  settingsService: {
    traktConnected: jest.Mock<boolean>
  }
  getConfiguredServiceNames: jest.Mock<Promise<string[]>>
  refreshConfiguredServiceStatus: jest.Mock<void>
  getConfiguredServices(): Promise<
    { name: string; status: 'Connected' | 'Disconnected' }[]
  >
}

const createHarness = (traktConnected: boolean): ServiceStatusHarness => {
  const service = Object.create(StatsService.prototype) as ServiceStatusHarness
  service.serviceStatusCacheMs = 5 * 60 * 1000
  service.settingsService = {
    traktConnected: jest.fn(() => traktConnected),
  }
  service.getConfiguredServiceNames = jest.fn().mockResolvedValue(['Trakt'])
  service.refreshConfiguredServiceStatus = jest.fn()
  return service
}

describe('StatsService configured-service cache', () => {
  it('reuses the cache while the Trakt state is unchanged', async () => {
    const service = createHarness(true)
    const cached = [{ name: 'Trakt', status: 'Connected' as const }]
    service.serviceStatusCache = {
      timestamp: Date.now(),
      services: cached,
    }

    await expect(service.getConfiguredServices()).resolves.toEqual(cached)
    expect(service.refreshConfiguredServiceStatus).not.toHaveBeenCalled()
  })

  it('reports the current Trakt state immediately without refreshing the cache', async () => {
    const service = createHarness(true)
    service.serviceStatusCache = {
      timestamp: Date.now(),
      services: [{ name: 'Trakt', status: 'Disconnected' }],
    }

    await expect(service.getConfiguredServices()).resolves.toEqual([
      { name: 'Trakt', status: 'Connected' },
    ])
    expect(service.refreshConfiguredServiceStatus).not.toHaveBeenCalled()
  })

  it('returns stale values and starts a background refresh after expiry', async () => {
    const service = createHarness(true)
    service.serviceStatusCache = {
      timestamp: 0,
      services: [{ name: 'Plex', status: 'Disconnected' }],
    }
    service.getConfiguredServiceNames.mockResolvedValue(['Plex', 'Trakt'])

    await expect(service.getConfiguredServices()).resolves.toEqual([
      { name: 'Plex', status: 'Disconnected' },
      { name: 'Trakt', status: 'Connected' },
    ])
    expect(service.refreshConfiguredServiceStatus).toHaveBeenCalledTimes(1)
  })
})
