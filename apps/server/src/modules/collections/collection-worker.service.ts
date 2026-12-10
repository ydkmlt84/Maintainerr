import {
  CollectionHandlerFinishedEventDto,
  CollectionHandlerProgressedEventDto,
  CollectionHandlerStartedEventDto,
  MaintainerrEvent,
} from '@maintainerr/contracts'
import { Injectable } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { LessThanOrEqual, Repository } from 'typeorm'
import { delay } from '../../utils/delay'
import { SeerrApiService } from '../api/seerr-api/seerr-api.service'
import { CollectionMediaHandledDto } from '../events/events.dto'
import { MaintainerrLogger } from '../logging/logs.service'
import { SettingsService } from '../settings/settings.service'
import { RulesService } from '../rules/rules.service'
import { RuleExecutorService } from '../rules/tasks/rule-executor.service'
import { ExecutionLockService } from '../tasks/execution-lock.service'
import { TaskBase } from '../tasks/task.base'
import { TasksService } from '../tasks/tasks.service'
import { CollectionHandler } from './collection-handler'
import { CollectionsService } from './collections.service'
import { Collection } from './entities/collection.entities'
import { CollectionMedia } from './entities/collection_media.entities'
import { ServarrAction } from './interfaces/collection.interface'

@Injectable()
export class CollectionWorkerService extends TaskBase {
  protected name = 'Collection Handler'
  protected cronSchedule = '' // overriden in onBootstrapHook

  constructor(
    @InjectRepository(Collection)
    private readonly collectionRepo: Repository<Collection>,
    @InjectRepository(CollectionMedia)
    private readonly collectionMediaRepo: Repository<CollectionMedia>,
    private readonly seerrApi: SeerrApiService,
    protected readonly taskService: TasksService,
    private readonly settings: SettingsService,
    private readonly eventEmitter: EventEmitter2,
    private readonly collectionHandler: CollectionHandler,
    private readonly collectionsService: CollectionsService,
    protected readonly logger: MaintainerrLogger,
    private readonly executionLock: ExecutionLockService,
    private readonly rulesService: RulesService,
    private readonly ruleExecutor: RuleExecutorService,
  ) {
    logger.setContext(CollectionWorkerService.name)
    super(taskService, logger)
  }

  protected onBootstrapHook(): void {
    this.cronSchedule = this.settings.collection_handler_job_cron
  }

  protected async executeTask() {
    this.eventEmitter.emit(
      MaintainerrEvent.CollectionHandler_Started,
      new CollectionHandlerStartedEventDto(
        'Started handling of all collections',
      ),
    )

    // Acquire shared lock to avoid overlap with rule execution
    const release = await this.executionLock.acquire('rules-collections-lock')

    try {
      // Collection actions always need the managed media server, but unrelated
      // configured services must not gate the entire maintenance run.
      if (!(await this.settings.testMediaServerConnection())) {
        this.infoLogger(
          'The media server is unreachable. Skipping collection handling',
        )
        this.eventEmitter.emit(
          MaintainerrEvent.CollectionHandler_Finished,
          new CollectionHandlerFinishedEventDto('Finished collection handling'),
        )

        this.eventEmitter.emit(MaintainerrEvent.CollectionHandler_Failed)
        return
      }

      this.logger.log('Started handling of all collections')
      let handledCollectionMedia = 0

      // loop over all active collections
      const collections = await this.collectionRepo.find({
        where: { isActive: true },
      })

      const collectionsToHandle = collections.filter((collection) => {
        if (collection.arrAction === ServarrAction.DO_NOTHING) {
          this.infoLogger(
            `Skipping collection '${collection.title}' as its action is 'Do Nothing'`,
          )
          return false
        }

        return true
      })

      const collectionHandleMediaGroup: {
        collection: Collection
        mediaToHandle: CollectionMedia[]
      }[] = []

      for (const collection of collectionsToHandle) {
        const dangerDate = new Date(
          new Date().getTime() - +collection.deleteAfterDays * 86400000,
        )

        let mediaToHandle = await this.findDueMedia(collection, dangerDate)

        let currentCollection = collection
        if (mediaToHandle.length > 0) {
          if (!(await this.collectionDependenciesAvailable(collection))) {
            continue
          }

          const ruleGroup = await this.rulesService.getRuleGroupByCollectionId(
            collection.id,
          )
          if (!ruleGroup && !collection.manualCollection) {
            this.infoLogger(
              `Skipping collection '${collection.title}' because its rule group could not be loaded`,
            )
            continue
          }
          const hydratedRuleGroup = ruleGroup?.id
            ? await this.rulesService.getRuleGroup(ruleGroup.id)
            : undefined
          if (ruleGroup && !hydratedRuleGroup) {
            this.infoLogger(
              `Skipping collection '${collection.title}' because its rules could not be loaded`,
            )
            continue
          }

          if (
            hydratedRuleGroup?.useRules &&
            this.rulesService.ruleGroupUsesWatchHistoryProvider(
              hydratedRuleGroup,
            )
          ) {
            if (!hydratedRuleGroup.isActive) {
              this.infoLogger(
                `Skipping collection '${collection.title}' because its watch-history rule group is inactive`,
              )
              continue
            }
            // We already hold rules-collections-lock. Calling the executor
            // directly avoids reacquiring it while reusing the exact rule and
            // reconciliation path with a fresh Tracearr snapshot.
            await this.ruleExecutor.executeForRuleGroups(
              hydratedRuleGroup.id,
              new AbortController().signal,
            )
            const refreshed = await this.collectionRepo.findOne({
              where: { id: collection.id },
            })
            if (!refreshed) continue
            currentCollection = refreshed
            mediaToHandle = await this.findDueMedia(refreshed, dangerDate)
          }
        }

        if (currentCollection.ruleEvaluationBlocked) {
          this.infoLogger(
            `Skipping collection '${currentCollection.title}' because its latest rule evaluation was incomplete or indeterminate`,
          )
          continue
        }

        collectionHandleMediaGroup.push({
          collection: currentCollection,
          mediaToHandle,
        })
      }

      const progressedEvent = new CollectionHandlerProgressedEventDto()
      const emitProgressedEvent = () => {
        progressedEvent.time = new Date()
        this.eventEmitter.emit(
          MaintainerrEvent.CollectionHandler_Progressed,
          progressedEvent,
        )
      }
      progressedEvent.totalCollections = collectionHandleMediaGroup.length
      progressedEvent.totalMediaToHandle = collectionHandleMediaGroup.reduce(
        (acc, curr) => acc + curr.mediaToHandle.length,
        0,
      )
      emitProgressedEvent()

      for (const collectionGroup of collectionHandleMediaGroup) {
        const collection = collectionGroup.collection
        const collectionMedia = collectionGroup.mediaToHandle

        progressedEvent.processingCollection = {
          name: collection.title,
          processedMedias: 0,
          totalMedias: collectionMedia.length,
        }
        emitProgressedEvent()

        this.infoLogger(`Handling collection '${collection.title}'`)
        const handledMediaForNotification = []

        for (const media of collectionMedia) {
          await this.collectionHandler.handleMedia(collection, media)
          handledCollectionMedia++
          progressedEvent.processingCollection.processedMedias++
          progressedEvent.processedMedias++
          handledMediaForNotification.push({
            mediaServerId: media.mediaServerId,
          })
          emitProgressedEvent()
        }

        // handle notification
        if (handledMediaForNotification.length > 0) {
          this.eventEmitter.emit(
            MaintainerrEvent.CollectionMedia_Handled,
            new CollectionMediaHandledDto(
              handledMediaForNotification,
              collection.title,
              { type: 'collection', value: collection.id },
            ),
          )
        }

        progressedEvent.processedCollections++
        emitProgressedEvent()

        this.infoLogger(`Handling collection '${collection.title}' finished`)
      }

      if (handledCollectionMedia > 0) {
        if (this.settings.seerrConfigured()) {
          await delay(7000, async () => {
            try {
              await this.seerrApi.api.post(
                '/settings/jobs/availability-sync/run',
              )

              this.infoLogger(
                `All collections handled. Triggered Seerr's availability-sync because media was altered`,
              )
            } catch (err) {
              this.logger.error(
                `Failed to trigger Seerr's availability-sync`,
                err,
              )
            }
          })
        }
      } else {
        this.infoLogger(`All collections handled. No data was altered`)
      }

      // Update cached total size for all collections
      this.infoLogger('Updating collection size cache...')
      const allCollections = await this.collectionRepo.find()
      for (const collection of allCollections) {
        try {
          await this.collectionsService.updateCollectionTotalSize(collection.id)
        } catch (e) {
          this.logger.debug(
            `Failed to update size for collection '${collection.title}': ${e.message}`,
          )
        }
      }
      this.infoLogger('Collection size cache updated')
    } finally {
      release()

      this.eventEmitter.emit(
        MaintainerrEvent.CollectionHandler_Finished,
        new CollectionHandlerFinishedEventDto('Finished collection handling'),
      )
    }
  }

  private async collectionDependenciesAvailable(
    collection: Collection,
  ): Promise<boolean> {
    if (
      collection.radarrSettingsId != null &&
      (await this.settings.testRadarr(collection.radarrSettingsId)).status !==
        'OK'
    ) {
      this.infoLogger(
        `Skipping collection '${collection.title}' because its selected Radarr service is unavailable`,
      )
      return false
    }

    if (
      collection.sonarrSettingsId != null &&
      (await this.settings.testSonarr(collection.sonarrSettingsId)).status !==
        'OK'
    ) {
      this.infoLogger(
        `Skipping collection '${collection.title}' because its selected Sonarr service is unavailable`,
      )
      return false
    }

    if (
      collection.forceSeerr &&
      this.settings.seerrConfigured() &&
      (await this.settings.testSeerr()).status !== 'OK'
    ) {
      this.infoLogger(
        `Skipping collection '${collection.title}' because its required Seerr service is unavailable`,
      )
      return false
    }

    return true
  }

  private findDueMedia(collection: Collection, dangerDate: Date) {
    return this.collectionMediaRepo.find({
      where: {
        collectionId: collection.id,
        addDate: LessThanOrEqual(dangerDate),
      },
    })
  }

  private infoLogger(message: string) {
    this.logger.log(message)
  }
}
