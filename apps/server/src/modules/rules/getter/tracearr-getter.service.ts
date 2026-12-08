import { MediaItem, TracearrHistoryItem } from '@maintainerr/contracts'
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  TracearrApiService,
  TracearrHistoryIndex,
} from '../../api/tracearr-api/tracearr-api.service'
import { Collection } from '../../collections/entities/collection.entities'
import { MaintainerrLogger } from '../../logging/logs.service'
import { RulesDto } from '../dtos/rules.dto'

@Injectable()
export class TracearrGetterService {
  constructor(
    private readonly tracearr: TracearrApiService,
    @InjectRepository(Collection)
    private readonly collections: Repository<Collection>,
    private readonly logger: MaintainerrLogger,
  ) {
    logger.setContext(TracearrGetterService.name)
  }

  async get(id: number, item: MediaItem, ruleGroup?: RulesDto) {
    try {
      let index = this.tracearr.getHistoryIndex()
      if (!index && !(await this.tracearr.prefetchHistory())) return undefined
      index = this.tracearr.getHistoryIndex()
      if (!index) return undefined

      const history = this.historyFor(index, item)
      if (!history) return undefined
      // A matching row proves only that one play is known. It does not prove
      // that counts, viewers, or dates are complete before snapshot coverage.
      if (this.beforeCoverage(item, index) || index.hasUnidentifiedRows) {
        return undefined
      }
      const collection = ruleGroup?.collection?.id
        ? await this.collections.findOne({
            where: { id: ruleGroup.collection.id },
          })
        : undefined
      const threshold = collection?.tautulliWatchedPercentOverride ?? null
      const watched = history.filter((row) =>
        threshold == null
          ? row.watched
          : row.percent_complete != null && row.percent_complete >= threshold,
      )

      switch (id) {
        case 0:
        case 8:
          return this.usernames(watched)
        case 1:
          return await this.allEpisodesSeenBy(index, item, threshold)
        case 3:
        case 5:
          return watched.length
        case 4:
          return this.latest(watched)
        case 6:
          return new Set(watched.map((row) => row.rating_key).filter(Boolean))
            .size
        case 7:
          return this.newestEpisodeDate(watched)
        case 12:
          return this.latest(history)
        default:
          return null
      }
    } catch {
      this.logger.warn(
        `Tracearr getter failed for '${item.title}' (${item.id}); evaluation is indeterminate`,
      )
      return undefined
    }
  }

  private historyFor(index: TracearrHistoryIndex, item: MediaItem) {
    if (item.type === 'movie' || item.type === 'episode') {
      return index.rowsByRatingKey.get(item.id) ?? []
    }
    const showId = item.type === 'show' ? item.id : item.parentId
    if (!showId || (item.type === 'season' && item.index == null))
      return undefined
    return (index.rowsByShowRatingKey.get(showId) ?? []).filter(
      (row) => item.type === 'show' || row.season_number === item.index,
    )
  }

  private beforeCoverage(
    item: MediaItem,
    index: TracearrHistoryIndex,
  ): boolean {
    const added = item.addedAt?.getTime()
    return !Number.isFinite(added) || added < index.earliestStartedAt
  }

  private usernames(rows: TracearrHistoryItem[]): string[] | undefined {
    if (rows.length === 0) return []
    const map = this.tracearr.getUsernamesByUserId()
    if (!map) return undefined
    const ids = [...new Set(rows.map((row) => row.user.id))]
    if (ids.some((id) => !map.has(id) || map.get(id).length === 0)) {
      return undefined
    }
    return [...new Set(ids.flatMap((id) => map.get(id) ?? []))]
  }

  private async allEpisodesSeenBy(
    index: TracearrHistoryIndex,
    item: MediaItem,
    threshold: number | null,
  ): Promise<string[] | undefined> {
    const episodeIds = await this.tracearr.getEpisodeIds(item)
    if (!episodeIds) return undefined
    if (episodeIds.length === 0) return []
    let intersection: Set<string> | undefined
    for (const episodeId of episodeIds) {
      const viewers = new Set(
        (index.rowsByRatingKey.get(episodeId) ?? [])
          .filter((row) =>
            threshold == null
              ? row.watched
              : row.percent_complete != null &&
                row.percent_complete >= threshold,
          )
          .map((row) => row.user.id),
      )
      intersection = intersection
        ? new Set([...intersection].filter((id) => viewers.has(id)))
        : viewers
      if (intersection.size === 0) return []
    }
    return this.usernames(
      [...intersection].map((id) => ({ user: { id } }) as TracearrHistoryItem),
    )
  }

  private latest(rows: TracearrHistoryItem[]): Date | null {
    const times = rows
      .map((row) => row.stopped_at ?? row.started_at)
      .map(Date.parse)
      .filter(Number.isFinite)
    return times.length ? new Date(Math.max(...times)) : null
  }

  private newestEpisodeDate(
    rows: TracearrHistoryItem[],
  ): Date | null | undefined {
    if (rows.length === 0) return null
    const numbered = rows.filter(
      (row) => row.season_number != null && row.episode_number != null,
    )
    if (numbered.length === 0) return undefined
    numbered.sort(
      (left, right) =>
        right.season_number - left.season_number ||
        right.episode_number - left.episode_number,
    )
    const newest = numbered[0]
    return this.latest(
      numbered.filter(
        (row) =>
          row.season_number === newest.season_number &&
          row.episode_number === newest.episode_number,
      ),
    )
  }
}
