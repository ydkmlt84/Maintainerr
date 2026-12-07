import { MediaItem, TracearrHistoryItem } from '@maintainerr/contracts'
import { TracearrGetterService } from './tracearr-getter.service'

const row = (
  overrides: Partial<TracearrHistoryItem> = {},
): TracearrHistoryItem =>
  ({
    id: crypto.randomUUID(),
    server_id: '11111111-1111-4111-8111-111111111111',
    server_type: 'plex',
    media_type: 'episode',
    rating_key: 'episode-1',
    parent_rating_key: 'season-1',
    grandparent_rating_key: 'show-1',
    season_number: 1,
    episode_number: 1,
    percent_complete: 100,
    duration_ms: 60_000,
    watched: true,
    started_at: '2026-03-01T00:00:00.000Z',
    stopped_at: '2026-03-01T00:01:00.000Z',
    user: { id: '22222222-2222-4222-8222-222222222222' },
    ...overrides,
  }) as TracearrHistoryItem

const item = (overrides: Partial<MediaItem> = {}): MediaItem =>
  ({
    id: 'movie-1',
    title: 'Movie',
    type: 'movie',
    addedAt: new Date('2026-02-01T00:00:00.000Z'),
    ...overrides,
  }) as MediaItem

describe('TracearrGetterService', () => {
  const userId = '22222222-2222-4222-8222-222222222222'
  const history = [
    row({
      rating_key: 'movie-1',
      media_type: 'movie',
      percent_complete: 95,
      stopped_at: '2026-03-02T00:00:00.000Z',
    }),
    row({
      rating_key: 'movie-1',
      media_type: 'movie',
      watched: false,
      percent_complete: 20,
      stopped_at: '2026-04-01T00:00:00.000Z',
    }),
  ]
  const index = {
    rowsByRatingKey: new Map([['movie-1', history]]),
    rowsByShowRatingKey: new Map<string, TracearrHistoryItem[]>(),
    earliestStartedAt: new Date('2026-01-01T00:00:00.000Z').getTime(),
    complete: true as const,
    hasUnidentifiedRows: false,
  }
  const api = {
    getHistoryIndex: jest.fn().mockReturnValue(index),
    prefetchHistory: jest.fn(),
    getUsernamesByUserId: jest
      .fn()
      .mockReturnValue(new Map([[userId, ['Alice']]])),
    getEpisodeIds: jest.fn(),
  }
  const collections = {
    findOne: jest
      .fn()
      .mockResolvedValue({ tautulliWatchedPercentOverride: 90 }),
  }
  const logger = { setContext: jest.fn(), warn: jest.fn(), debug: jest.fn() }
  const getter = new TracearrGetterService(
    api as never,
    collections as never,
    logger as never,
  )

  it('honors watched percentage overrides while last play includes partial playback', async () => {
    const movie = item()
    const group = { collection: { id: 1 } } as never

    await expect(getter.get(3, movie, group)).resolves.toBe(1)
    await expect(getter.get(4, movie, group)).resolves.toEqual(
      new Date('2026-03-02T00:00:00.000Z'),
    )
    await expect(getter.get(12, movie, group)).resolves.toEqual(
      new Date('2026-04-01T00:00:00.000Z'),
    )
    await expect(getter.get(0, movie, group)).resolves.toEqual(['Alice'])
  })

  it('returns indeterminate instead of zero before reliable history coverage', async () => {
    await expect(
      getter.get(
        3,
        item({
          id: 'old-movie',
          addedAt: new Date('2025-01-01T00:00:00.000Z'),
        }),
        { collection: { id: 1 } } as never,
      ),
    ).resolves.toBeUndefined()
  })

  it('returns indeterminate before coverage even when some history exists', async () => {
    index.rowsByRatingKey.set('old-movie-with-a-play', [
      row({ rating_key: 'old-movie-with-a-play', media_type: 'movie' }),
    ])

    await expect(
      getter.get(
        3,
        item({
          id: 'old-movie-with-a-play',
          addedAt: new Date('2025-01-01T00:00:00.000Z'),
        }),
        { collection: { id: 1 } } as never,
      ),
    ).resolves.toBeUndefined()
  })

  it('returns indeterminate when the snapshot contains unidentified plays', async () => {
    index.hasUnidentifiedRows = true
    await expect(
      getter.get(3, item(), { collection: { id: 1 } } as never),
    ).resolves.toBeUndefined()
    index.hasUnidentifiedRows = false
  })

  it('calculates show episode totals and newest episode date', async () => {
    const episodeOne = row()
    const episodeTwo = row({
      rating_key: 'episode-2',
      episode_number: 2,
      stopped_at: '2026-03-05T00:00:00.000Z',
    })
    index.rowsByRatingKey.set('episode-1', [episodeOne])
    index.rowsByRatingKey.set('episode-2', [episodeTwo])
    index.rowsByShowRatingKey.set('show-1', [episodeOne, episodeTwo])
    api.getEpisodeIds.mockResolvedValue(['episode-1', 'episode-2'])
    const show = item({ id: 'show-1', type: 'show' })

    await expect(
      getter.get(5, show, { collection: { id: 1 } } as never),
    ).resolves.toBe(2)
    await expect(
      getter.get(6, show, { collection: { id: 1 } } as never),
    ).resolves.toBe(2)
    await expect(
      getter.get(7, show, { collection: { id: 1 } } as never),
    ).resolves.toEqual(new Date('2026-03-05T00:00:00.000Z'))
    await expect(
      getter.get(1, show, { collection: { id: 1 } } as never),
    ).resolves.toEqual(['Alice'])
  })
})
