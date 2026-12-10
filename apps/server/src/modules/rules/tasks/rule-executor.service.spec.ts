import { MaintainerrEvent, MediaServerType } from '@maintainerr/contracts'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { createMockLogger } from '../../../../test/utils/data'
import { MediaServerFactory } from '../../api/media-server/media-server.factory'
import { PlexApiService } from '../../api/plex-api/plex-api.service'
import { CollectionsService } from '../../collections/collections.service'
import { SettingsService } from '../../settings/settings.service'
import { Application } from '../constants/rules.constants'
import { RuleComparatorServiceFactory } from '../helpers/rule.comparator.service'
import { RulesService } from '../rules.service'
import { RuleExecutorProgressService } from './rule-executor-progress.service'
import { RuleExecutorService } from './rule-executor.service'

describe('RuleExecutorService', () => {
  const createService = (mediaServerType: MediaServerType) => {
    const rulesService = {
      getRuleGroup: jest.fn(),
      getRuleGroupById: jest.fn(),
      resetCacheIfGroupUsesRuleThatRequiresIt: jest.fn(),
      getExclusions: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<RulesService>

    const mediaServer = {
      getCollectionChildren: jest.fn().mockResolvedValue([]),
      getLibraryContentCount: jest.fn().mockResolvedValue(0),
    }

    const mediaServerFactory = {
      getService: jest.fn().mockResolvedValue(mediaServer),
    } as unknown as jest.Mocked<MediaServerFactory>
    const plexApiService = {
      getLibraryContents: jest.fn().mockResolvedValue({
        totalSize: 0,
        items: [],
      }),
    } as unknown as jest.Mocked<PlexApiService>
    const tracearrApiService = {
      withFreshHistory: jest
        .fn()
        .mockImplementation(async (operation) => operation()),
    }

    const collectionService = {
      getCollection: jest.fn().mockResolvedValue({
        id: 1,
        title: 'Test Collection',
        mediaServerId: 'coll-1',
        manualCollection: false,
      }),
      relinkManualCollection: jest.fn().mockImplementation(async (c) => c),
      getCollectionMedia: jest.fn().mockResolvedValue([
        {
          mediaServerId: 'm1',
        },
      ]),
      addToCollection: jest.fn().mockImplementation(async (_id, items) => {
        return {
          id: 1,
          mediaServerId: 'coll-1',
          title: 'Test Collection',
          addedCount: items?.length ?? 0,
        }
      }),
      removeFromCollection: jest.fn().mockResolvedValue(undefined),
      saveCollection: jest.fn().mockResolvedValue(undefined),
      checkAutomaticMediaServerLink: jest
        .fn()
        .mockImplementation(async (c) => c),
    } as unknown as jest.Mocked<CollectionsService>

    const settings = {
      media_server_type: mediaServerType,
      testConnections: jest.fn().mockResolvedValue(true),
      testMediaServerConnection: jest.fn().mockResolvedValue(true),
      testRadarr: jest.fn().mockResolvedValue({ status: 'OK' }),
      testSonarr: jest.fn().mockResolvedValue({ status: 'OK' }),
      testSeerr: jest.fn().mockResolvedValue({ status: 'OK' }),
      testTautulli: jest.fn().mockResolvedValue({ status: 'OK' }),
      testTracearr: jest.fn().mockResolvedValue({ status: 'OK' }),
      seerrConfigured: jest.fn().mockReturnValue(true),
      tautulliConfigured: jest.fn().mockReturnValue(true),
      tracearrConfigured: jest.fn().mockReturnValue(true),
      testSetup: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<SettingsService>

    const comparatorFactory = {
      create: jest.fn().mockReturnValue({
        executeRulesWithData: jest
          .fn()
          .mockResolvedValue({ stats: [], data: [] }),
      }),
    } as unknown as jest.Mocked<RuleComparatorServiceFactory>

    const eventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>

    const progressManager = {
      initialize: jest.fn(),
      incrementProcessed: jest.fn(),
      reset: jest.fn(),
    } as unknown as jest.Mocked<RuleExecutorProgressService>

    const logger = createMockLogger()

    const service = new RuleExecutorService(
      rulesService,
      mediaServerFactory,
      plexApiService,
      tracearrApiService as never,
      collectionService,
      settings,
      comparatorFactory,
      eventEmitter,
      progressManager,
      logger,
    )

    return {
      service,
      rulesService,
      mediaServerFactory,
      plexApiService,
      mediaServer,
      collectionService,
      settings,
      eventEmitter,
      progressManager,
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('loads Plex trash IDs for rule eligibility filtering', async () => {
    const { service, plexApiService } = createService(MediaServerType.PLEX)
    plexApiService.getLibraryContents.mockResolvedValue({
      totalSize: 1,
      items: [{ ratingKey: 'trashed-1' }],
    } as never)

    const ids = await (
      service as unknown as {
        getTrashedMediaIds: (
          libraryId: string,
          abortSignal: AbortSignal,
        ) => Promise<Set<string>>
      }
    ).getTrashedMediaIds('1', new AbortController().signal)

    expect(ids).toEqual(new Set(['trashed-1']))
    expect(plexApiService.getLibraryContents).toHaveBeenCalledWith(
      '1',
      { offset: 0, size: 500, trash: true },
      undefined,
      false,
    )
  })

  it('does not remove collection items when Jellyfin returns empty children (sync delay workaround)', async () => {
    const { service, collectionService } = createService(
      MediaServerType.JELLYFIN,
    )

    await (
      service as unknown as {
        syncManualMediaServerToCollectionDB: (
          ruleGroup: {
            id: number
            collectionId: number
          },
          touchedMediaServerIds: Set<string>,
        ) => Promise<void>
      }
    ).syncManualMediaServerToCollectionDB(
      { id: 10, collectionId: 1 },
      new Set(),
    )

    expect(collectionService.removeFromCollection).not.toHaveBeenCalled()
  })

  it('removes collection items on Plex when children are empty', async () => {
    const { service, collectionService } = createService(MediaServerType.PLEX)

    await (
      service as unknown as {
        syncManualMediaServerToCollectionDB: (
          ruleGroup: {
            id: number
            collectionId: number
          },
          touchedMediaServerIds: Set<string>,
        ) => Promise<void>
      }
    ).syncManualMediaServerToCollectionDB(
      { id: 10, collectionId: 1 },
      new Set(),
    )

    expect(collectionService.removeFromCollection).toHaveBeenCalledWith(
      1,
      expect.arrayContaining([
        expect.objectContaining({
          mediaServerId: 'm1',
          reason: { type: 'media_removed_manually' },
        }),
      ]),
    )
  })

  it('skips excluded media when syncing manually added children', async () => {
    const { service, mediaServer, rulesService, collectionService } =
      createService(MediaServerType.JELLYFIN)

    mediaServer.getCollectionChildren.mockResolvedValue([
      { id: 'm-excluded' },
      { id: 'm-allowed' },
    ])
    collectionService.getCollectionMedia.mockResolvedValue([])
    rulesService.getExclusions.mockResolvedValue([
      { mediaServerId: 'm-excluded', parent: null },
    ] as any)

    await (
      service as unknown as {
        syncManualMediaServerToCollectionDB: (
          ruleGroup: {
            id: number
            collectionId: number
          },
          touchedMediaServerIds: Set<string>,
        ) => Promise<void>
      }
    ).syncManualMediaServerToCollectionDB(
      { id: 10, collectionId: 1 },
      new Set(),
    )

    expect(collectionService.addToCollection).toHaveBeenCalledTimes(1)
    expect(collectionService.addToCollection).toHaveBeenCalledWith(
      1,
      [
        {
          mediaServerId: 'm-allowed',
          reason: { type: 'media_added_manually' },
        },
      ],
      true,
    )
  })

  it('does not re-add a rule-removed item as manual when media server returns stale children', async () => {
    const { service, mediaServer, collectionService } = createService(
      MediaServerType.PLEX,
    )

    // Media server still returns the item as a child (stale / sync delay)
    mediaServer.getCollectionChildren.mockResolvedValue([{ id: 'm-stale' }])
    // DB no longer has the item (rule already removed it)
    collectionService.getCollectionMedia.mockResolvedValue([])

    await (
      service as unknown as {
        syncManualMediaServerToCollectionDB: (
          ruleGroup: {
            id: number
            collectionId: number
          },
          touchedMediaServerIds: Set<string>,
        ) => Promise<void>
      }
    ).syncManualMediaServerToCollectionDB(
      { id: 10, collectionId: 1 },
      new Set(['m-stale']), // item was touched by rule execution
    )

    // Should NOT be re-added as manual
    expect(collectionService.addToCollection).not.toHaveBeenCalled()
  })

  it('preserves existing indeterminate media and suspends deletion actions', async () => {
    const { service, collectionService } = createService(MediaServerType.PLEX)
    service.resultData = []
    service.statisticsData = []
    service.indeterminateMediaServerIds = new Set(['m1', 'unknown-new-item'])
    service.startTime = new Date()
    collectionService.removeFromCollection.mockResolvedValue({
      id: 1,
      title: 'Test Collection',
      mediaServerId: 'coll-1',
      manualCollection: false,
    } as never)

    await (
      service as unknown as {
        handleCollection: (ruleGroup: {
          id: number
          collectionId: number
        }) => Promise<Set<string>>
      }
    ).handleCollection({ id: 10, collectionId: 1 })

    expect(collectionService.addToCollection).toHaveBeenCalledWith(1, [])
    expect(collectionService.removeFromCollection).toHaveBeenCalledWith(1, [])
    expect(collectionService.saveCollection).toHaveBeenCalledWith(
      expect.objectContaining({ ruleEvaluationBlocked: true }),
    )
  })

  it('emits failed and skips execution when rule group has no library assigned', async () => {
    const { service, rulesService, eventEmitter, progressManager } =
      createService(MediaServerType.JELLYFIN)

    rulesService.getRuleGroup.mockResolvedValue({
      id: 77,
      name: 'No Library Group',
      isActive: true,
      libraryId: '',
    } as any)

    const abortController = new AbortController()

    await service.executeForRuleGroups(77, abortController.signal)

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      MaintainerrEvent.RuleHandler_Failed,
    )
    expect(progressManager.reset).not.toHaveBeenCalled()
  })

  it('only checks the selected Radarr server when executing a Radarr rule group', async () => {
    const { service, rulesService, settings } = createService(
      MediaServerType.PLEX,
    )

    rulesService.getRuleGroup.mockResolvedValue({
      id: 77,
      name: 'Movies',
      isActive: true,
      libraryId: '1',
      dataType: 'movie',
      useRules: true,
      collection: {
        radarrSettingsId: 1,
      },
      rules: [
        {
          ruleJson: JSON.stringify({
            firstVal: [1, 0],
            action: 0,
            customVal: {
              ruleTypeId: 0,
              value: 1,
            },
          }),
        },
      ],
    } as any)
    rulesService.getRuleGroupById.mockResolvedValue({
      id: 77,
      collectionId: 1,
    } as any)

    const abortController = new AbortController()

    await service.executeForRuleGroups(77, abortController.signal)

    expect(settings.testRadarr).toHaveBeenCalledTimes(1)
    expect(settings.testRadarr).toHaveBeenCalledWith(1)
    expect(settings.testSonarr).not.toHaveBeenCalled()
    expect(settings.testConnections).not.toHaveBeenCalled()
  })

  it('runs Tracearr-only rules without testing unavailable Tautulli', async () => {
    const { service, rulesService, settings } = createService(
      MediaServerType.PLEX,
    )
    settings.testTautulli.mockResolvedValue({ status: 'NOK', code: 0 })
    rulesService.getRuleGroup.mockResolvedValue({
      id: 77,
      name: 'Tracearr rules',
      isActive: true,
      libraryId: '1',
      dataType: 'movie',
      useRules: true,
      collection: {},
      rules: [
        {
          ruleJson: JSON.stringify({
            firstVal: [Application.TRACEARR, 0],
            action: 0,
          }),
        },
      ],
    } as never)
    rulesService.getRuleGroupById.mockResolvedValue({
      id: 77,
      collectionId: 1,
    } as never)

    const ruleGroup = await rulesService.getRuleGroup(77)
    const allowed = await (
      service as unknown as {
        testRuleGroupConnections: (group: unknown) => Promise<boolean>
      }
    ).testRuleGroupConnections(ruleGroup)

    expect(allowed).toBe(true)
    expect(settings.testTracearr).toHaveBeenCalledTimes(1)
    expect(settings.testTautulli).not.toHaveBeenCalled()
  })

  it('runs Tautulli-only rules without testing unavailable Tracearr', async () => {
    const { service, rulesService, settings } = createService(
      MediaServerType.PLEX,
    )
    settings.testTracearr.mockResolvedValue({ status: 'NOK', code: 0 })
    rulesService.getRuleGroup.mockResolvedValue({
      id: 77,
      name: 'Tautulli rules',
      isActive: true,
      libraryId: '1',
      dataType: 'movie',
      useRules: true,
      collection: {},
      rules: [
        {
          ruleJson: JSON.stringify({
            firstVal: [Application.TAUTULLI, 0],
            action: 0,
          }),
        },
      ],
    } as never)
    rulesService.getRuleGroupById.mockResolvedValue({
      id: 77,
      collectionId: 1,
    } as never)

    const ruleGroup = await rulesService.getRuleGroup(77)
    const allowed = await (
      service as unknown as {
        testRuleGroupConnections: (group: unknown) => Promise<boolean>
      }
    ).testRuleGroupConnections(ruleGroup)

    expect(allowed).toBe(true)
    expect(settings.testTautulli).toHaveBeenCalledTimes(1)
    expect(settings.testTracearr).not.toHaveBeenCalled()
  })

  it('fails safely when a mixed-provider rule group loses one dependency', async () => {
    const { service, rulesService, settings, collectionService } =
      createService(MediaServerType.PLEX)
    settings.testTracearr.mockResolvedValue({ status: 'NOK', code: 0 })
    rulesService.getRuleGroup.mockResolvedValue({
      id: 77,
      name: 'Mixed rules',
      isActive: true,
      libraryId: '1',
      dataType: 'movie',
      useRules: true,
      collection: {},
      rules: [
        {
          ruleJson: JSON.stringify({
            firstVal: [Application.TAUTULLI, 0],
            lastVal: [Application.TRACEARR, 0],
            action: 0,
          }),
        },
      ],
    } as never)

    const ruleGroup = await rulesService.getRuleGroup(77)
    const allowed = await (
      service as unknown as {
        testRuleGroupConnections: (group: unknown) => Promise<boolean>
      }
    ).testRuleGroupConnections(ruleGroup)

    expect(allowed).toBe(false)
    expect(settings.testTautulli).toHaveBeenCalledTimes(1)
    expect(settings.testTracearr).toHaveBeenCalledTimes(1)
    expect(collectionService.removeFromCollection).not.toHaveBeenCalled()
  })
})
