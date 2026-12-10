import { OverviewAnalyticsService } from './overview-analytics.service'

describe('OverviewAnalyticsService', () => {
  const tautulli = { getHomeStats: jest.fn() }
  const tracearr = { getTopMedia: jest.fn() }
  const settings = {
    overview_analytics_provider: 'auto',
    tautulliConfigured: jest.fn(),
    tracearrConfigured: jest.fn(),
  }

  const service = () =>
    new OverviewAnalyticsService(
      settings as never,
      tautulli as never,
      tracearr as never,
    )

  beforeEach(() => {
    jest.resetAllMocks()
    settings.overview_analytics_provider = 'auto'
    settings.tautulliConfigured.mockReturnValue(false)
    settings.tracearrConfigured.mockReturnValue(false)
  })

  it('reports an unconfigured state when neither provider is configured', async () => {
    await expect(service().getAnalytics()).resolves.toMatchObject({
      preference: 'auto',
      state: 'unconfigured',
      movies: [],
      tv: [],
    })
  })

  it('prefers a successful Tautulli response in Auto, including empty data', async () => {
    settings.tautulliConfigured.mockReturnValue(true)
    settings.tracearrConfigured.mockReturnValue(true)
    tautulli.getHomeStats.mockResolvedValue([])

    await expect(service().getAnalytics()).resolves.toMatchObject({
      activeProvider: 'tautulli',
      state: 'available',
    })
    expect(tracearr.getTopMedia).not.toHaveBeenCalled()
  })

  it('falls back to Tracearr in Auto when Tautulli is unavailable', async () => {
    settings.tautulliConfigured.mockReturnValue(true)
    settings.tracearrConfigured.mockReturnValue(true)
    tautulli.getHomeStats.mockResolvedValue(null)
    tracearr.getTopMedia.mockResolvedValue({
      status: 'supported',
      items: [],
    })

    await expect(service().getAnalytics()).resolves.toMatchObject({
      activeProvider: 'tracearr',
      state: 'available',
      message: 'Tautulli is unavailable; using Tracearr.',
    })
  })

  it('does not fall back from an explicitly selected unavailable provider', async () => {
    settings.overview_analytics_provider = 'tautulli'
    settings.tautulliConfigured.mockReturnValue(true)
    settings.tracearrConfigured.mockReturnValue(true)
    tautulli.getHomeStats.mockResolvedValue(null)

    const result = await service().getAnalytics()
    expect(result).toMatchObject({
      preference: 'tautulli',
      state: 'unavailable',
    })
    expect(result).not.toHaveProperty('activeProvider')
    expect(tracearr.getTopMedia).not.toHaveBeenCalled()
  })

  it('normalizes Tracearr viewers, plays, and TMDB IDs without fabricating artwork', async () => {
    settings.overview_analytics_provider = 'tracearr'
    settings.tracearrConfigured.mockReturnValue(true)
    tracearr.getTopMedia
      .mockResolvedValueOnce({
        status: 'supported',
        items: [
          {
            media_id: '11111111-1111-4111-8111-111111111111',
            title: 'Movie',
            year: 2026,
            unique_users: 4,
            plays: 7,
            tmdb_id: 123,
          },
        ],
      })
      .mockResolvedValueOnce({ status: 'supported', items: [] })

    await expect(service().getAnalytics()).resolves.toMatchObject({
      activeProvider: 'tracearr',
      state: 'available',
      movies: [
        {
          title: 'Movie',
          usersWatched: 4,
          totalPlays: 7,
          tmdbId: 123,
        },
      ],
    })
  })

  it('distinguishes an unsupported Tracearr capability', async () => {
    settings.overview_analytics_provider = 'tracearr'
    settings.tracearrConfigured.mockReturnValue(true)
    tracearr.getTopMedia.mockResolvedValue({ status: 'unsupported' })

    const result = await service().getAnalytics()
    expect(result).toMatchObject({
      state: 'unsupported',
    })
    expect(result).not.toHaveProperty('activeProvider')
  })

  it('distinguishes Tracearr authentication failures from unsupported versions', async () => {
    settings.overview_analytics_provider = 'tracearr'
    settings.tracearrConfigured.mockReturnValue(true)
    tracearr.getTopMedia.mockResolvedValue({
      status: 'unavailable',
      reason: 'authentication',
      message: 'Request failed',
    })

    await expect(service().getAnalytics()).resolves.toMatchObject({
      state: 'unavailable',
      message: 'Tracearr rejected the configured API key.',
    })
  })
})
