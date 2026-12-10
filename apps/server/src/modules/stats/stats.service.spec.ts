import { PlexLibraryItem } from '../api/plex-api/interfaces/library.interfaces'
import {
  dedupeLeavingSoonCandidates,
  excludeTrashedLeavingSoonCandidates,
  hasChoppingBlockAction,
  mapPlexLibraryRankingItem,
} from './stats.service'
import { ServarrAction } from '../collections/interfaces/collection.interface'

describe('hasChoppingBlockAction', () => {
  it('excludes collections configured to do nothing', () => {
    expect(hasChoppingBlockAction(ServarrAction.DO_NOTHING)).toBe(false)
    expect(hasChoppingBlockAction(ServarrAction.DELETE)).toBe(true)
  })
})

describe('dedupeLeavingSoonCandidates', () => {
  it('keeps one entry per media item using the earliest action date', () => {
    const later = new Date('2026-08-30T00:00:00.000Z')
    const earlier = new Date('2026-08-24T00:00:00.000Z')

    expect(
      dedupeLeavingSoonCandidates([
        { mediaServerId: '1', deleteDate: later, collectionId: 10 },
        { mediaServerId: '2', deleteDate: later, collectionId: 20 },
        { mediaServerId: '1', deleteDate: earlier, collectionId: 30 },
      ]),
    ).toEqual([
      { mediaServerId: '1', deleteDate: earlier, collectionId: 30 },
      { mediaServerId: '2', deleteDate: later, collectionId: 20 },
    ])
  })
})

describe('excludeTrashedLeavingSoonCandidates', () => {
  it('removes candidates whose media server ID is in Plex trash', () => {
    const items = [
      { mediaServerId: 'current-1', collectionId: 10 },
      { mediaServerId: 'trashed-1', collectionId: 20 },
      { mediaServerId: 'current-2', collectionId: 30 },
    ]

    expect(
      excludeTrashedLeavingSoonCandidates(items, new Set(['trashed-1'])),
    ).toEqual([items[0], items[2]])
  })
})

describe('mapPlexLibraryRankingItem', () => {
  it('totals all files and formats an episode context', () => {
    const item = {
      ratingKey: '122161',
      type: 'episode',
      title: 'Hardhome',
      grandparentTitle: 'Game of Thrones',
      parentIndex: 5,
      index: 8,
      addedAt: 1765096477,
      grandparentThumb: '/library/metadata/122152/thumb/1783503145',
      art: '/library/metadata/122152/art/1783503145',
      Media: [
        { Part: [{ size: 100 }, { size: 50 }] },
        { Part: [{ size: 25 }] },
      ],
    } as PlexLibraryItem

    expect(mapPlexLibraryRankingItem(item)).toEqual({
      title: 'Game of Thrones - S05E08',
      ratingKey: '122161',
      addedAt: new Date(1765096477 * 1000).toISOString(),
      sizeBytes: 175,
      posterPath: '/library/metadata/122152/thumb/1783503145',
      backdropPath: '/library/metadata/122152/art/1783503145',
    })
  })
})
