import {
  BasicResponseDto,
  MediaItem,
  MINIMUM_TRACEARR_VERSION,
  TracearrHistoryItem,
  tracearrHistoryPageSchema,
  tracearrRecentlyAddedPageSchema,
  TracearrServer,
  tracearrServersResponseSchema,
  TracearrTopMediaRecord,
  tracearrTopMediaResponseSchema,
  tracearrUsersPageSchema,
} from '@maintainerr/contracts'
import { forwardRef, Inject, Injectable } from '@nestjs/common'
import axios from 'axios'
import { ZodError } from 'zod'
import { AsyncLocalStorage } from 'node:async_hooks'
import { MediaServerFactory } from '../media-server/media-server.factory'
import cacheManager from '../lib/cache'
import { MaintainerrLogger } from '../../logging/logs.service'
import {
  TRACEARR_HISTORY_MAX_PAGES,
  TRACEARR_HISTORY_MAX_RECORDS,
  TRACEARR_PAGE_SIZE,
  TRACEARR_SERVER_MATCH_THRESHOLD,
  TRACEARR_SERVER_PROBE_MINIMUM,
  TRACEARR_SERVER_PROBE_SIZE,
} from './tracearr-api.constants'
import { TracearrApi } from './helpers/tracearr-api.helper'

export interface TracearrConfig {
  url: string
  apiKey: string
  serverId?: string
}

export interface TracearrHistoryIndex {
  rowsByRatingKey: Map<string, TracearrHistoryItem[]>
  rowsByShowRatingKey: Map<string, TracearrHistoryItem[]>
  earliestStartedAt: number
  complete: true
  hasUnidentifiedRows: boolean
}

interface TracearrEvaluationSnapshot {
  historyIndex: TracearrHistoryIndex
  usernamesByUserId: Map<string, string[]>
  episodeIds: Map<string, Promise<string[]>>
}

export type TracearrTopMediaResult =
  | { status: 'supported'; items: TracearrTopMediaRecord[] }
  | { status: 'unsupported' }
  | {
      status: 'unavailable'
      reason: 'authentication' | 'connection' | 'invalid-response' | 'upstream'
      message: string
    }

@Injectable()
export class TracearrApiService {
  private api?: TracearrApi
  private config?: TracearrConfig
  private historyIndex?: TracearrHistoryIndex
  private usernamesByUserId?: Map<string, string[]>
  private sweep?: Promise<boolean>
  private generation = 0
  private topMediaCapability?: 'supported' | 'unsupported'
  private topMediaFailureSignature?: string
  private failedGeneration?: number
  private episodeIds = new Map<string, Promise<string[]>>()
  private readonly evaluationSnapshot =
    new AsyncLocalStorage<TracearrEvaluationSnapshot>()

  constructor(
    @Inject(forwardRef(() => MediaServerFactory))
    private readonly mediaServerFactory: MediaServerFactory,
    private readonly logger: MaintainerrLogger,
  ) {
    logger.setContext(TracearrApiService.name)
  }

  init(config?: TracearrConfig): void {
    this.config = config
    this.api = config ? new TracearrApi(config, this.logger) : undefined
    this.invalidate()
  }

  invalidate(): void {
    this.historyIndex = undefined
    this.usernamesByUserId = undefined
    this.episodeIds.clear()
    this.generation += 1
    this.failedGeneration = undefined
    this.topMediaCapability = undefined
    this.topMediaFailureSignature = undefined
    cacheManager.getCache('tracearr')?.flush()
  }

  isConfigured(): boolean {
    return Boolean(this.config?.url && this.config.apiKey)
  }

  getHistoryIndex(): TracearrHistoryIndex | undefined {
    return this.evaluationSnapshot.getStore()?.historyIndex ?? this.historyIndex
  }

  getUsernamesByUserId(): Map<string, string[]> | undefined {
    return (
      this.evaluationSnapshot.getStore()?.usernamesByUserId ??
      this.usernamesByUserId
    )
  }

  async testConnection(config: TracearrConfig): Promise<BasicResponseDto> {
    try {
      if (!config.apiKey.trim()) throw new Error('API key is required')
      const response = await this.fetchServers(
        new TracearrApi(config, this.logger),
      )
      if (
        !this.isAtLeast(response.tracearr_version, MINIMUM_TRACEARR_VERSION)
      ) {
        throw new Error(
          `Tracearr ${MINIMUM_TRACEARR_VERSION} or newer is required (found ${response.tracearr_version})`,
        )
      }
      return { status: 'OK', code: 1, message: response.tracearr_version }
    } catch (error) {
      this.logger.warn(
        `Tracearr connection test failed: ${this.safeMessage(error)}`,
      )
      return {
        status: 'NOK',
        code: 0,
        message: this.safeMessage(error),
      }
    }
  }

  async getServers(
    config: TracearrConfig,
  ): Promise<TracearrServer[] | undefined> {
    try {
      const response = await this.fetchServers(
        new TracearrApi(config, this.logger),
      )
      const type = await this.mediaServerFactory.getConfiguredServerType()
      return response.data
        .filter((server) => !type || server.server_type === type)
        .map((server) => ({ id: server.server_id, name: server.server_name }))
    } catch (error) {
      this.logger.warn(
        `Tracearr server discovery failed: ${this.safeMessage(error)}`,
      )
      return undefined
    }
  }

  async verifyServer(
    config: TracearrConfig,
    serverId: string,
  ): Promise<boolean | undefined> {
    try {
      const api = new TracearrApi(config, this.logger)
      const raw = await api.getRawWithoutCache<unknown>('/recently-added', {
        params: { server_id: serverId, pageSize: TRACEARR_SERVER_PROBE_SIZE },
      })
      const parsed = tracearrRecentlyAddedPageSchema.parse(raw.data)
      if (parsed.data.length === 0) return undefined

      const mediaServer = await this.mediaServerFactory.getService()
      let matches = 0
      let contradictions = 0
      for (const item of parsed.data) {
        if (!item.rating_key) continue
        const local = await mediaServer.getMetadata(item.rating_key)
        if (!local) {
          contradictions += 1
          continue
        }
        const localTime = local.addedAt?.getTime()
        const remoteTime = Date.parse(item.added_at)
        if (
          local.title === item.title &&
          Number.isFinite(localTime) &&
          Number.isFinite(remoteTime) &&
          Math.floor(localTime / 1000) === Math.floor(remoteTime / 1000)
        ) {
          matches += 1
          if (matches >= TRACEARR_SERVER_MATCH_THRESHOLD) return true
        } else {
          contradictions += 1
        }
      }
      return matches === 0 && contradictions >= TRACEARR_SERVER_PROBE_MINIMUM
        ? false
        : undefined
    } catch (error) {
      this.logger.warn(
        `Tracearr server verification failed: ${this.safeMessage(error)}`,
      )
      return undefined
    }
  }

  async prefetchHistory(): Promise<boolean> {
    if (this.sweep !== undefined) return this.sweep
    if (this.failedGeneration === this.generation) return false
    this.sweep = this.prefetchHistoryInternal().finally(
      () => (this.sweep = undefined),
    )
    return this.sweep
  }

  async getTopMedia(
    mediaType: 'movie' | 'show',
  ): Promise<TracearrTopMediaResult> {
    if (!this.api || !this.config?.serverId) {
      return {
        status: 'unavailable',
        reason: 'connection',
        message: 'Tracearr is not configured with a managed server',
      }
    }
    if (this.topMediaCapability === 'unsupported') {
      return { status: 'unsupported' }
    }

    try {
      const response = await this.api.getRawWithoutCache<unknown>(
        '/top-media',
        {
          params: {
            media_type: mediaType,
            days: 30,
            server_id: this.config.serverId,
            sort: 'viewers',
            pageSize: 5,
          },
        },
      )
      const parsed = tracearrTopMediaResponseSchema.parse(response.data)
      this.topMediaCapability = 'supported'
      this.topMediaFailureSignature = undefined
      return { status: 'supported', items: parsed.data }
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined
      if (status === 404) {
        this.topMediaCapability = 'unsupported'
        return { status: 'unsupported' }
      }

      const reason =
        status === 401 || status === 403
          ? 'authentication'
          : error instanceof ZodError
            ? 'invalid-response'
            : axios.isAxiosError(error) && !error.response
              ? 'connection'
              : 'upstream'
      const message = this.safeMessage(error)
      const signature = `${reason}:${status ?? ''}:${message}`
      if (signature !== this.topMediaFailureSignature) {
        this.logger.warn(`Tracearr popular media unavailable: ${message}`)
        this.topMediaFailureSignature = signature
      }
      return { status: 'unavailable', reason, message }
    }
  }

  async withFreshHistory<T>(operation: () => Promise<T>): Promise<T> {
    // Calls that overlap intentionally share one verified sweep. Calls that
    // begin after it completes invalidate and fetch a new snapshot.
    if (this.sweep === undefined) this.invalidate()
    if (!(await this.prefetchHistory())) {
      throw new Error('Tracearr history is unavailable')
    }
    const historyIndex = this.historyIndex
    const usernamesByUserId = this.usernamesByUserId
    if (!historyIndex || !usernamesByUserId) {
      throw new Error('Tracearr history snapshot is incomplete')
    }
    return this.evaluationSnapshot.run(
      {
        historyIndex,
        usernamesByUserId,
        episodeIds: new Map<string, Promise<string[]>>(),
      },
      operation,
    )
  }

  private async prefetchHistoryInternal(): Promise<boolean> {
    const generation = this.generation
    try {
      if (!this.api || !this.config?.serverId) return false
      const servers = await this.fetchServers(this.api)
      if (
        !this.isAtLeast(servers.tracearr_version, MINIMUM_TRACEARR_VERSION) ||
        !servers.data.some(
          (server) => server.server_id === this.config.serverId,
        )
      ) {
        throw new Error(
          'Tracearr API version or selected server is incompatible',
        )
      }
      if (
        (await this.verifyServer(this.config, this.config.serverId)) !== true
      ) {
        throw new Error('Selected Tracearr server could not be verified')
      }

      const rows: TracearrHistoryItem[] = []
      const seenRowIds = new Set<string>()
      const seenCursors = new Set<string>()
      let cursor: string | undefined
      for (let page = 0; page < TRACEARR_HISTORY_MAX_PAGES; page += 1) {
        const response = await this.api.getRawWithoutCache<unknown>(
          '/history',
          {
            params: {
              server_id: this.config.serverId,
              pageSize: TRACEARR_PAGE_SIZE,
              ...(cursor ? { cursor } : {}),
            },
          },
        )
        const parsed = tracearrHistoryPageSchema.parse(response.data)
        for (const row of parsed.data) {
          if (row.server_id !== this.config.serverId) {
            throw new Error('Tracearr returned history for another server')
          }
          if (!seenRowIds.has(row.id)) {
            seenRowIds.add(row.id)
            rows.push(row)
          }
        }
        if (rows.length > TRACEARR_HISTORY_MAX_RECORDS) {
          throw new Error('Tracearr history exceeds the safe snapshot limit')
        }
        const next = parsed.meta.nextCursor ?? undefined
        if (!next) {
          await this.loadUsers(generation)
          if (generation !== this.generation) return false
          this.historyIndex = this.buildIndex(rows)
          return true
        }
        if (seenCursors.has(next))
          throw new Error('Tracearr repeated a history cursor')
        seenCursors.add(next)
        cursor = next
      }
      throw new Error('Tracearr history pagination did not complete')
    } catch (error) {
      if (generation === this.generation) {
        this.historyIndex = undefined
        this.usernamesByUserId = undefined
        this.failedGeneration = generation
      }
      this.logger.warn(
        `Tracearr history unavailable: ${this.safeMessage(error)}`,
      )
      return false
    }
  }

  private async loadUsers(generation: number): Promise<void> {
    const users = new Map<string, string[]>()
    const mediaUsers = await (
      await this.mediaServerFactory.getService()
    ).getUsers()
    const mediaNames = new Map(mediaUsers.map((user) => [user.id, user.name]))
    const seenCursors = new Set<string>()
    let cursor: string | undefined
    for (let page = 0; page < TRACEARR_HISTORY_MAX_PAGES; page += 1) {
      const response = await this.api.getRawWithoutCache<unknown>('/users', {
        params: { pageSize: TRACEARR_PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      })
      const parsed = tracearrUsersPageSchema.parse(response.data)
      for (const user of parsed.data) {
        const names = user.accounts
          .filter(
            (account) =>
              account.server_id === this.config.serverId &&
              !account.removed_at &&
              mediaNames.has(account.external_user_id),
          )
          .map((account) => mediaNames.get(account.external_user_id))
          .filter((name): name is string => Boolean(name))
        users.set(user.id, [...new Set(names)])
      }
      const next = parsed.meta.nextCursor ?? undefined
      if (!next) {
        if (generation !== this.generation)
          throw new Error('Tracearr settings changed')
        this.usernamesByUserId = users
        return
      }
      if (seenCursors.has(next))
        throw new Error('Tracearr repeated a users cursor')
      seenCursors.add(next)
      cursor = next
    }
    throw new Error('Tracearr user pagination did not complete')
  }

  async getEpisodeIds(item: MediaItem): Promise<string[] | undefined> {
    if (!['show', 'season'].includes(item.type)) return undefined
    const episodeIds =
      this.evaluationSnapshot.getStore()?.episodeIds ?? this.episodeIds
    const cached = episodeIds.get(item.id)
    if (cached !== undefined) return cached
    const promise = this.fetchEpisodeIds(item)
    episodeIds.set(item.id, promise)
    try {
      return await promise
    } catch (error) {
      episodeIds.delete(item.id)
      this.logger.warn(
        `Tracearr episode traversal failed: ${this.safeMessage(error)}`,
      )
      return undefined
    }
  }

  private async fetchEpisodeIds(item: MediaItem): Promise<string[]> {
    const mediaServer = await this.mediaServerFactory.getService()
    const seasons =
      item.type === 'season'
        ? [item]
        : await mediaServer.getChildrenMetadata(item.id)
    const episodes = await Promise.all(
      seasons.map((season) => mediaServer.getChildrenMetadata(season.id)),
    )
    return episodes.flat().map((episode) => episode.id)
  }

  private buildIndex(rows: TracearrHistoryItem[]): TracearrHistoryIndex {
    const rowsByRatingKey = new Map<string, TracearrHistoryItem[]>()
    const rowsByShowRatingKey = new Map<string, TracearrHistoryItem[]>()
    let earliestStartedAt = Number.POSITIVE_INFINITY
    let hasUnidentifiedRows = false
    for (const row of rows) {
      earliestStartedAt = Math.min(
        earliestStartedAt,
        Date.parse(row.started_at),
      )
      if (row.rating_key) this.push(rowsByRatingKey, row.rating_key, row)
      else hasUnidentifiedRows = true
      if (row.grandparent_rating_key) {
        this.push(rowsByShowRatingKey, row.grandparent_rating_key, row)
      }
    }
    return {
      rowsByRatingKey,
      rowsByShowRatingKey,
      earliestStartedAt,
      complete: true,
      hasUnidentifiedRows,
    }
  }

  private push(
    map: Map<string, TracearrHistoryItem[]>,
    key: string,
    row: TracearrHistoryItem,
  ) {
    const existing = map.get(key)
    if (existing) existing.push(row)
    else map.set(key, [row])
  }

  private async fetchServers(api: TracearrApi) {
    const response = await api.getRawWithoutCache<unknown>('/servers')
    return tracearrServersResponseSchema.parse(response.data)
  }

  private isAtLeast(actual: string, minimum: string): boolean {
    const parse = (value: string) =>
      value.replace(/^v/, '').split('.').map(Number)
    const left = parse(actual)
    const right = parse(minimum)
    if (left.some(Number.isNaN)) return false
    for (let index = 0; index < 3; index += 1) {
      if ((left[index] ?? 0) !== (right[index] ?? 0)) {
        return (left[index] ?? 0) > (right[index] ?? 0)
      }
    }
    return true
  }

  private safeMessage(error: unknown): string {
    if (!(error instanceof Error)) return 'Unknown Tracearr error'
    return error.message.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
  }
}
