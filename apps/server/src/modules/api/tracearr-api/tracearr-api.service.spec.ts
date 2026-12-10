import { ExternalApiService } from '../external-api/external-api.service'
import { TracearrApiService } from './tracearr-api.service'

const SERVER_ID = '11111111-1111-4111-8111-111111111111'
const USER_ID = '22222222-2222-4222-8222-222222222222'
const PLAY_ID = '33333333-3333-4333-8333-333333333333'

describe('TracearrApiService', () => {
  const logger = { setContext: jest.fn(), warn: jest.fn(), debug: jest.fn() }
  const mediaServer = {
    getMetadata: jest.fn().mockResolvedValue({
      id: '10',
      title: 'Movie',
      addedAt: new Date('2026-01-01T00:00:00.000Z'),
    }),
    getUsers: jest.fn().mockResolvedValue([{ id: 'plex-user', name: 'Alice' }]),
  }
  const factory = {
    getConfiguredServerType: jest.fn().mockResolvedValue('plex'),
    getService: jest.fn().mockResolvedValue(mediaServer),
  }

  beforeEach(() => jest.restoreAllMocks())

  it('validates version and builds one complete paginated history index', async () => {
    let historyRequests = 0
    jest
      .spyOn(ExternalApiService.prototype, 'getRawWithoutCache')
      .mockImplementation(
        async (endpoint: string, config?: { params?: { cursor?: string } }) => {
          if (endpoint === '/servers') {
            return {
              data: {
                data: [
                  {
                    server_id: SERVER_ID,
                    server_name: 'Plex',
                    server_type: 'plex',
                  },
                ],
                tracearr_version: '3.2.1',
              },
            } as never
          }
          if (endpoint === '/recently-added') {
            return {
              data: {
                data: Array.from({ length: 2 }, () => ({
                  rating_key: '10',
                  title: 'Movie',
                  added_at: '2026-01-01T00:00:00.000Z',
                })),
              },
            } as never
          }
          if (endpoint === '/history') {
            historyRequests += 1
            return {
              data: {
                data: config?.params?.cursor
                  ? []
                  : [
                      {
                        id: PLAY_ID,
                        server_id: SERVER_ID,
                        server_type: 'plex',
                        media_type: 'movie',
                        rating_key: '10',
                        parent_rating_key: null,
                        grandparent_rating_key: null,
                        season_number: null,
                        episode_number: null,
                        percent_complete: 100,
                        duration_ms: 60000,
                        watched: true,
                        started_at: '2026-02-01T00:00:00.000Z',
                        stopped_at: '2026-02-01T00:01:00.000Z',
                        user: { id: USER_ID },
                      },
                      ...(historyRequests >= 3
                        ? [
                            {
                              id: '44444444-4444-4444-8444-444444444444',
                              server_id: SERVER_ID,
                              server_type: 'plex',
                              media_type: 'movie',
                              rating_key: '10',
                              parent_rating_key: null,
                              grandparent_rating_key: null,
                              season_number: null,
                              episode_number: null,
                              percent_complete: 100,
                              duration_ms: 60000,
                              watched: true,
                              started_at: '2026-03-01T00:00:00.000Z',
                              stopped_at: '2026-03-01T00:01:00.000Z',
                              user: { id: USER_ID },
                            },
                          ]
                        : []),
                    ],
                meta: {
                  nextCursor: config?.params?.cursor ? null : 'page-2',
                  pageSize: 100,
                },
              },
            } as never
          }
          if (endpoint === '/users') {
            return {
              data: {
                data: [
                  {
                    id: USER_ID,
                    accounts: [
                      {
                        server_id: SERVER_ID,
                        server_type: 'plex',
                        external_user_id: 'plex-user',
                        username: 'alice-old-name',
                        removed_at: null,
                      },
                    ],
                  },
                ],
                meta: { nextCursor: null, pageSize: 100 },
              },
            } as never
          }
          throw new Error(`Unexpected endpoint ${endpoint}`)
        },
      )

    const service = new TracearrApiService(factory as never, logger as never)
    const config = {
      url: 'http://tracearr:3000',
      apiKey: 'secret',
      serverId: SERVER_ID,
    }
    expect(await service.testConnection(config)).toMatchObject({
      code: 1,
      message: '3.2.1',
    })
    service.init(config)

    expect(await service.prefetchHistory()).toBe(true)
    expect(service.getHistoryIndex()?.rowsByRatingKey.get('10')).toHaveLength(1)
    expect(service.getUsernamesByUserId()?.get(USER_ID)).toEqual(['Alice'])

    await expect(
      service.withFreshHistory(
        async () =>
          service.getHistoryIndex()?.rowsByRatingKey.get('10')?.length,
      ),
    ).resolves.toBe(2)
    expect(historyRequests).toBe(4)
  })

  it('fails closed when pagination repeats a cursor', async () => {
    jest
      .spyOn(ExternalApiService.prototype, 'getRawWithoutCache')
      .mockImplementation(async (endpoint: string) => {
        if (endpoint === '/servers') {
          return {
            data: {
              data: [
                {
                  server_id: SERVER_ID,
                  server_name: 'Plex',
                  server_type: 'plex',
                },
              ],
              tracearr_version: '3.2.1',
            },
          } as never
        }
        if (endpoint === '/recently-added') {
          return {
            data: {
              data: Array.from({ length: 2 }, () => ({
                rating_key: '10',
                title: 'Movie',
                added_at: '2026-01-01T00:00:00.000Z',
              })),
            },
          } as never
        }
        return {
          data: { data: [], meta: { nextCursor: 'same', pageSize: 100 } },
        } as never
      })
    const service = new TracearrApiService(factory as never, logger as never)
    service.init({
      url: 'http://tracearr',
      apiKey: 'secret',
      serverId: SERVER_ID,
    })

    expect(await service.prefetchHistory()).toBe(false)
    expect(service.getHistoryIndex()).toBeUndefined()
  })

  it('requests managed-server top media with the documented viewer ranking', async () => {
    const request = jest
      .spyOn(ExternalApiService.prototype, 'getRawWithoutCache')
      .mockResolvedValue({
        data: {
          data: [
            {
              media_id: '55555555-5555-4555-8555-555555555555',
              media_type: 'movie',
              title: 'Movie',
              year: 2026,
              imdb_id: null,
              tmdb_id: 123,
              tvdb_id: null,
              plays: 5,
              watch_time_ms: 60000,
              unique_users: 3,
              last_watched_day: '2026-12-01',
            },
          ],
          meta: { nextCursor: null, pageSize: 5 },
        },
      } as never)
    const service = new TracearrApiService(factory as never, logger as never)
    service.init({
      url: 'http://tracearr',
      apiKey: 'secret',
      serverId: SERVER_ID,
    })

    await expect(service.getTopMedia('movie')).resolves.toMatchObject({
      status: 'supported',
      items: [{ tmdb_id: 123, unique_users: 3 }],
    })
    expect(request).toHaveBeenCalledWith('/top-media', {
      params: {
        media_type: 'movie',
        days: 30,
        server_id: SERVER_ID,
        sort: 'viewers',
        pageSize: 5,
      },
    })
  })

  it('caches only a direct 404 as unsupported and invalidates it on config change', async () => {
    const unsupported = Object.assign(new Error('Not found'), {
      isAxiosError: true,
      response: { status: 404 },
    })
    const request = jest
      .spyOn(ExternalApiService.prototype, 'getRawWithoutCache')
      .mockRejectedValue(unsupported)
    const service = new TracearrApiService(factory as never, logger as never)
    const config = {
      url: 'http://tracearr',
      apiKey: 'secret',
      serverId: SERVER_ID,
    }
    service.init(config)

    await expect(service.getTopMedia('movie')).resolves.toEqual({
      status: 'unsupported',
    })
    await expect(service.getTopMedia('show')).resolves.toEqual({
      status: 'unsupported',
    })
    expect(request).toHaveBeenCalledTimes(1)

    service.init(config)
    await service.getTopMedia('movie')
    expect(request).toHaveBeenCalledTimes(2)
  })
})
