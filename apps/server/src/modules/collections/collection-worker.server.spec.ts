import { getRepositoryToken } from '@nestjs/typeorm'
import type { Mocked } from '@suites/doubles.jest'
import { TestBed } from '@suites/unit'
import { Repository } from 'typeorm'
import {
  createCollection,
  createCollectionMedia,
} from '../../../test/utils/data'
import { SeerrApiService } from '../api/seerr-api/seerr-api.service'
import { SettingsService } from '../settings/settings.service'
import { RulesService } from '../rules/rules.service'
import { RuleExecutorService } from '../rules/tasks/rule-executor.service'
import { ExecutionLockService } from '../tasks/execution-lock.service'
import { TasksService } from '../tasks/tasks.service'
import { CollectionHandler } from './collection-handler'
import { CollectionWorkerService } from './collection-worker.service'
import { Collection } from './entities/collection.entities'
import { CollectionMedia } from './entities/collection_media.entities'
import { ServarrAction } from './interfaces/collection.interface'

jest.mock('../../utils/delay')

describe('CollectionWorkerService', () => {
  let collectionWorkerService: CollectionWorkerService
  let taskService: Mocked<TasksService>
  let settings: Mocked<SettingsService>
  let collectionRepository: Mocked<Repository<Collection>>
  let collectionMediaRepository: Mocked<Repository<CollectionMedia>>
  let seerrApi: Mocked<SeerrApiService>
  let collectionHandler: Mocked<CollectionHandler>
  let executionLock: Mocked<ExecutionLockService>
  let rulesService: Mocked<RulesService>
  let ruleExecutor: Mocked<RuleExecutorService>

  beforeEach(async () => {
    const { unit, unitRef } = await TestBed.solitary(
      CollectionWorkerService,
    ).compile()

    collectionWorkerService = unit
    taskService = unitRef.get(TasksService)
    settings = unitRef.get(SettingsService)
    collectionRepository = unitRef.get(getRepositoryToken(Collection) as string)
    collectionMediaRepository = unitRef.get(
      getRepositoryToken(CollectionMedia) as string,
    )
    seerrApi = unitRef.get(SeerrApiService)
    collectionHandler = unitRef.get(CollectionHandler)
    executionLock = unitRef.get(ExecutionLockService)
    rulesService = unitRef.get(RulesService)
    ruleExecutor = unitRef.get(RuleExecutorService)

    executionLock.acquire.mockResolvedValue(jest.fn())
    settings.testMediaServerConnection.mockResolvedValue(true)
    collectionMediaRepository.find.mockResolvedValue([])
    rulesService.getRuleGroupByCollectionId.mockResolvedValue({
      id: 10,
    } as never)
    rulesService.getRuleGroup.mockResolvedValue({
      id: 10,
      isActive: true,
      useRules: true,
      rules: [],
    } as never)
    rulesService.ruleGroupUsesTracearr.mockReturnValue(false)
    rulesService.ruleGroupUsesWatchHistoryProvider.mockReturnValue(false)
  })

  it('should abort if another instance is running', async () => {
    taskService.isRunning.mockReturnValue(true)

    await collectionWorkerService.execute()

    expect(executionLock.acquire).not.toHaveBeenCalled()
  })

  it('should abort if the required media server connection fails', async () => {
    settings.testMediaServerConnection.mockResolvedValue(false)

    await collectionWorkerService.execute()

    expect(executionLock.acquire).toHaveBeenCalled()
    expect(collectionRepository.find).not.toHaveBeenCalled()
  })

  it('should not handle media for Do Nothing collections', async () => {
    const collection = createCollection({
      arrAction: ServarrAction.DO_NOTHING,
    })

    collectionRepository.find.mockResolvedValue([collection])
    collectionMediaRepository.find.mockResolvedValue([])

    await collectionWorkerService.execute()

    expect(executionLock.acquire).toHaveBeenCalled()
    expect(collectionRepository.find).toHaveBeenCalled()
    expect(collectionHandler.handleMedia).not.toHaveBeenCalled()
  })

  it('recovers a blocked Tracearr collection after successful revalidation', async () => {
    const collection = createCollection({ ruleEvaluationBlocked: true })
    const refreshedCollection = createCollection({
      ...collection,
      ruleEvaluationBlocked: false,
    })
    const dueMedia = createCollectionMedia(collection, { isManual: true })
    collectionRepository.find.mockResolvedValue([collection])
    collectionRepository.findOne.mockResolvedValue(refreshedCollection)
    collectionMediaRepository.find.mockResolvedValue([dueMedia])
    rulesService.getRuleGroupByCollectionId.mockResolvedValue({
      id: 10,
    } as never)
    rulesService.getRuleGroup.mockResolvedValue({
      id: 10,
      isActive: true,
      useRules: true,
      rules: [],
    } as never)
    rulesService.ruleGroupUsesTracearr.mockReturnValue(true)
    rulesService.ruleGroupUsesWatchHistoryProvider.mockReturnValue(true)

    await collectionWorkerService.execute()

    expect(ruleExecutor.executeForRuleGroups).toHaveBeenCalledTimes(1)
    expect(collectionHandler.handleMedia).toHaveBeenCalledWith(
      refreshedCollection,
      dueMedia,
    )
  })

  it('does not act when fresh evaluation fails or becomes indeterminate', async () => {
    const collection = createCollection({ ruleEvaluationBlocked: false })
    const blocked = createCollection({
      ...collection,
      ruleEvaluationBlocked: true,
    })
    const dueMedia = createCollectionMedia(collection)
    collectionRepository.find.mockResolvedValue([collection])
    collectionRepository.findOne.mockResolvedValue(blocked)
    collectionMediaRepository.find.mockResolvedValue([dueMedia])
    rulesService.getRuleGroupByCollectionId.mockResolvedValue({
      id: 10,
    } as never)
    rulesService.getRuleGroup.mockResolvedValue({
      id: 10,
      isActive: true,
      useRules: true,
      rules: [],
    } as never)
    rulesService.ruleGroupUsesTracearr.mockReturnValue(true)
    rulesService.ruleGroupUsesWatchHistoryProvider.mockReturnValue(true)

    await collectionWorkerService.execute()

    expect(ruleExecutor.executeForRuleGroups).toHaveBeenCalledTimes(1)
    expect(collectionHandler.handleMedia).not.toHaveBeenCalled()
  })

  it('uses reconciled membership after new playback is observed', async () => {
    const collection = createCollection({ ruleEvaluationBlocked: false })
    const dueMedia = createCollectionMedia(collection)
    collectionRepository.find.mockResolvedValue([collection])
    collectionRepository.findOne.mockResolvedValue(collection)
    collectionMediaRepository.find
      .mockResolvedValueOnce([dueMedia])
      .mockResolvedValueOnce([])
    rulesService.getRuleGroupByCollectionId.mockResolvedValue({
      id: 10,
    } as never)
    rulesService.getRuleGroup.mockResolvedValue({
      id: 10,
      isActive: true,
      useRules: true,
      rules: [],
    } as never)
    rulesService.ruleGroupUsesTracearr.mockReturnValue(true)
    rulesService.ruleGroupUsesWatchHistoryProvider.mockReturnValue(true)

    await collectionWorkerService.execute()

    expect(ruleExecutor.executeForRuleGroups).toHaveBeenCalledTimes(1)
    expect(collectionHandler.handleMedia).not.toHaveBeenCalled()
  })

  it('does not re-evaluate existing non-Tracearr collections', async () => {
    const collection = createCollection({ ruleEvaluationBlocked: false })
    const dueMedia = createCollectionMedia(collection)
    collectionRepository.find.mockResolvedValue([collection])
    collectionMediaRepository.find.mockResolvedValue([dueMedia])
    rulesService.getRuleGroupByCollectionId.mockResolvedValue({
      id: 10,
    } as never)
    rulesService.getRuleGroup.mockResolvedValue({
      id: 10,
      isActive: true,
      useRules: true,
      rules: [],
    } as never)
    rulesService.ruleGroupUsesTracearr.mockReturnValue(false)
    rulesService.ruleGroupUsesWatchHistoryProvider.mockReturnValue(false)

    await collectionWorkerService.execute()

    expect(ruleExecutor.executeForRuleGroups).not.toHaveBeenCalled()
    expect(collectionHandler.handleMedia).toHaveBeenCalledWith(
      collection,
      dueMedia,
    )
  })

  it('should suspend destructive actions after an indeterminate rule evaluation', async () => {
    const collection = createCollection({
      arrAction: ServarrAction.DELETE,
      ruleEvaluationBlocked: true,
    })
    collectionRepository.find.mockResolvedValue([collection])

    await collectionWorkerService.execute()

    expect(collectionMediaRepository.find).toHaveBeenCalledTimes(1)
    expect(rulesService.getRuleGroupByCollectionId).not.toHaveBeenCalled()
    expect(ruleExecutor.executeForRuleGroups).not.toHaveBeenCalled()
    expect(collectionHandler.handleMedia).not.toHaveBeenCalled()
  })

  it('should handle media for collection and trigger availability syncs', async () => {
    settings.seerrConfigured.mockReturnValue(true)

    const collection = createCollection({
      arrAction: ServarrAction.DELETE,
      type: 'show',
    })
    const collectionMedia = createCollectionMedia(collection)

    collectionRepository.find.mockResolvedValue([collection])
    collectionMediaRepository.find.mockResolvedValue([collectionMedia])

    await collectionWorkerService.execute()

    expect(executionLock.acquire).toHaveBeenCalled()
    expect(collectionHandler.handleMedia).toHaveBeenCalled()
    expect(seerrApi.api.post).toHaveBeenCalled()
  })

  it('does not let an unrelated analytics outage block collection actions', async () => {
    const collection = createCollection({ arrAction: ServarrAction.DELETE })
    const collectionMedia = createCollectionMedia(collection)
    collectionRepository.find.mockResolvedValue([collection])
    collectionMediaRepository.find.mockResolvedValue([collectionMedia])

    await collectionWorkerService.execute()

    expect(settings.testConnections).not.toHaveBeenCalled()
    expect(settings.testTautulli).not.toHaveBeenCalled()
    expect(settings.testTracearr).not.toHaveBeenCalled()
    expect(collectionHandler.handleMedia).toHaveBeenCalledWith(
      collection,
      collectionMedia,
    )
  })

  it('skips only a collection whose selected Radarr service is unavailable', async () => {
    const blockedCollection = createCollection({ radarrSettingsId: 7 })
    const healthyCollection = createCollection()
    collectionRepository.find.mockResolvedValue([
      blockedCollection,
      healthyCollection,
    ])
    collectionMediaRepository.find
      .mockResolvedValueOnce([createCollectionMedia(blockedCollection)])
      .mockResolvedValueOnce([createCollectionMedia(healthyCollection)])
    settings.testRadarr.mockResolvedValue({
      status: 'NOK',
      code: 0,
      message: 'Unavailable',
    })

    await collectionWorkerService.execute()

    expect(collectionHandler.handleMedia).toHaveBeenCalledTimes(1)
    expect(collectionHandler.handleMedia).toHaveBeenCalledWith(
      healthyCollection,
      expect.anything(),
    )
  })
})
