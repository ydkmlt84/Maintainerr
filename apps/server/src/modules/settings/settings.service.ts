import {
  BasicResponseDto,
  JellyfinSetting,
  MaintainerrEvent,
  MediaServerType,
  OverviewAnalyticsProvider,
  SeerrSetting,
  TautulliSetting,
  TracearrSetting,
} from '@maintainerr/contracts'
import { forwardRef, Inject, Injectable } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { isValidCron } from 'cron-validator'
import { randomUUID } from 'crypto'
import { Repository } from 'typeorm'
import { InternalApiService } from '../api/internal-api/internal-api.service'
import { MediaServerFactory } from '../api/media-server/media-server.factory'
import { PlexApiService } from '../api/plex-api/plex-api.service'
import { SeerrApiService } from '../api/seerr-api/seerr-api.service'
import { ServarrService } from '../api/servarr-api/servarr.service'
import { TautulliApiService } from '../api/tautulli-api/tautulli-api.service'
import { TracearrApiService } from '../api/tracearr-api/tracearr-api.service'
import { MaintainerrLogger } from '../logging/logs.service'
import { Application } from '../rules/constants/rules.constants'
import { RuleDto } from '../rules/dtos/rule.dto'
import { Rules } from '../rules/entities/rules.entities'
import {
  DeleteRadarrSettingResponseDto,
  RadarrSettingRawDto,
  RadarrSettingResponseDto,
} from "./dto's/radarr-setting.dto"
import { SettingDto } from "./dto's/setting.dto"
import {
  DeleteSonarrSettingResponseDto,
  SonarrSettingRawDto,
  SonarrSettingResponseDto,
} from "./dto's/sonarr-setting.dto"
import { RadarrSettings } from './entities/radarr_settings.entities'
import { Settings } from './entities/settings.entities'
import { SonarrSettings } from './entities/sonarr_settings.entities'

@Injectable()
export class SettingsService implements SettingDto {
  id: number

  clientId: string

  applicationTitle: string

  applicationUrl: string

  apikey: string

  locale: string

  media_server_type?: MediaServerType

  plex_name: string

  plex_hostname: string

  plex_port: number

  plex_ssl: number

  plex_auth_token: string

  jellyfin_url?: string

  jellyfin_api_key?: string

  jellyfin_user_id?: string

  jellyfin_server_name?: string

  // Seerr settings
  seerr_url: string

  seerr_api_key: string

  tautulli_url: string

  tautulli_api_key: string

  tracearr_url?: string

  tracearr_api_key?: string

  tracearr_server_id?: string

  overview_analytics_provider: OverviewAnalyticsProvider

  trakt_client_id?: string

  trakt_client_secret?: string

  trakt_access_token?: string

  trakt_refresh_token?: string

  trakt_token_expires_at?: Date

  trakt_username?: string

  collection_handler_job_cron: string

  rules_handler_job_cron: string

  media_id_audit_job_cron: string

  plex_trash_empty_job_cron: string

  image_cache_max_gb: number

  constructor(
    @Inject(forwardRef(() => PlexApiService))
    private readonly plexApi: PlexApiService,
    @Inject(forwardRef(() => MediaServerFactory))
    private readonly mediaServerFactory: MediaServerFactory,
    @Inject(forwardRef(() => ServarrService))
    private readonly servarr: ServarrService,
    @Inject(forwardRef(() => SeerrApiService))
    private readonly seerr: SeerrApiService,
    @Inject(forwardRef(() => TautulliApiService))
    private readonly tautulli: TautulliApiService,
    @Inject(forwardRef(() => TracearrApiService))
    private readonly tracearr: TracearrApiService,
    @Inject(forwardRef(() => InternalApiService))
    private readonly internalApi: InternalApiService,
    @InjectRepository(Settings)
    private readonly settingsRepo: Repository<Settings>,
    @InjectRepository(RadarrSettings)
    private readonly radarrSettingsRepo: Repository<RadarrSettings>,
    @InjectRepository(SonarrSettings)
    private readonly sonarrSettingsRepo: Repository<SonarrSettings>,
    @InjectRepository(Rules)
    private readonly rulesRepo: Repository<Rules>,
    private readonly eventEmitter: EventEmitter2,
    private readonly logger: MaintainerrLogger,
  ) {
    logger.setContext(SettingsService.name)
  }

  public async init() {
    const settingsDb = await this.settingsRepo.findOne({
      where: {},
    })
    if (settingsDb) {
      this.id = settingsDb?.id
      this.clientId = settingsDb?.clientId
      this.applicationTitle = settingsDb?.applicationTitle
      this.applicationUrl = settingsDb?.applicationUrl
      this.apikey = settingsDb?.apikey
      this.locale = settingsDb?.locale
      this.media_server_type = settingsDb?.media_server_type
      this.plex_name = settingsDb?.plex_name
      this.plex_hostname = settingsDb?.plex_hostname
      this.plex_port = settingsDb?.plex_port
      this.plex_ssl = settingsDb?.plex_ssl
      this.plex_auth_token = settingsDb?.plex_auth_token
      this.jellyfin_url = settingsDb?.jellyfin_url
      this.jellyfin_api_key = settingsDb?.jellyfin_api_key
      this.jellyfin_user_id = settingsDb?.jellyfin_user_id
      this.jellyfin_server_name = settingsDb?.jellyfin_server_name
      this.seerr_url = settingsDb?.seerr_url
      this.seerr_api_key = settingsDb?.seerr_api_key
      this.tautulli_url = settingsDb?.tautulli_url
      this.tautulli_api_key = settingsDb?.tautulli_api_key
      this.tracearr_url = settingsDb?.tracearr_url
      this.tracearr_api_key = settingsDb?.tracearr_api_key
      this.tracearr_server_id = settingsDb?.tracearr_server_id
      this.overview_analytics_provider =
        settingsDb?.overview_analytics_provider ?? 'auto'
      this.trakt_client_id = settingsDb?.trakt_client_id
      this.trakt_client_secret = settingsDb?.trakt_client_secret
      this.trakt_access_token = settingsDb?.trakt_access_token
      this.trakt_refresh_token = settingsDb?.trakt_refresh_token
      this.trakt_token_expires_at = settingsDb?.trakt_token_expires_at
      this.trakt_username = settingsDb?.trakt_username
      this.collection_handler_job_cron = settingsDb?.collection_handler_job_cron
      this.rules_handler_job_cron = settingsDb?.rules_handler_job_cron
      this.media_id_audit_job_cron = settingsDb?.media_id_audit_job_cron
      this.plex_trash_empty_job_cron = settingsDb?.plex_trash_empty_job_cron
      this.image_cache_max_gb = settingsDb?.image_cache_max_gb ?? 10
      this.initTracearr()

      // Auto-detect media server type when not set but credentials exist.
      // This handles upgrades from pre-Jellyfin versions (Plex) and any future
      // scenario where media_server_type is missing but a server is configured.
      if (!this.media_server_type) {
        if (this.jellyfin_api_key) {
          this.logger.log(
            'Detected existing Jellyfin configuration without media_server_type set. Setting to jellyfin.',
          )
          this.media_server_type = MediaServerType.JELLYFIN
          await this.settingsRepo.update(
            { id: this.id },
            { media_server_type: MediaServerType.JELLYFIN },
          )
        } else if (this.plex_auth_token) {
          this.logger.log(
            'Detected existing Plex configuration without media_server_type set. Setting to plex.',
          )
          this.media_server_type = MediaServerType.PLEX
          await this.settingsRepo.update(
            { id: this.id },
            { media_server_type: MediaServerType.PLEX },
          )
        }
      }
    } else {
      this.logger.log('Settings not found.. Creating initial settings')
      await this.settingsRepo.insert({
        apikey: this.generateApiKey(),
        clientId: randomUUID(),
      })
      await this.init()
    }
  }

  /**
   * Mask a secret string by showing only the first 4 and last 4 characters.
   * Returns null if the value is empty/undefined/null.
   * Returns '****' if the value is shorter than 8 characters.
   */
  private maskSecret(value: string | null | undefined): string | null {
    if (!value) return null
    if (value.length <= 8) return '****'
    return `${value.slice(0, 4)}...${value.slice(-4)}`
  }

  public async getSettings() {
    try {
      return this.settingsRepo.findOne({ where: {} })
    } catch (err) {
      this.logger.error(
        'Something went wrong while getting settings. Is the database file locked?',
      )
      return { status: 'NOK', code: 0, message: err } as BasicResponseDto
    }
  }

  /**
   * Returns settings with sensitive fields masked.
   * Used for the public GET /settings endpoint to avoid exposing secrets.
   */
  public async getPublicSettings() {
    const settings = await this.getSettings()

    if (!settings || !(settings instanceof Settings)) {
      return settings
    }

    return {
      ...settings,
      plex_auth_token: this.maskSecret(settings.plex_auth_token),
      jellyfin_api_key: this.maskSecret(settings.jellyfin_api_key),
      seerr_api_key: this.maskSecret(settings.seerr_api_key),
      tautulli_api_key: this.maskSecret(settings.tautulli_api_key),
      tracearr_api_key: undefined,
      trakt_client_secret: this.maskSecret(settings.trakt_client_secret),
      trakt_access_token: undefined,
      trakt_refresh_token: undefined,
    }
  }

  public async getRadarrSettings() {
    try {
      return this.radarrSettingsRepo.find()
    } catch (err) {
      this.logger.error(
        'Something went wrong while getting radarr settings. Is the database file locked?',
      )
      return { status: 'NOK', code: 0, message: err } as BasicResponseDto
    }
  }

  public async getRadarrSetting(id: number) {
    try {
      return this.radarrSettingsRepo.findOne({ where: { id: id } })
    } catch (err) {
      this.logger.error(
        `Something went wrong while getting radarr setting ${id}. Is the database file locked?`,
      )
      return { status: 'NOK', code: 0, message: err } as BasicResponseDto
    }
  }

  public async addRadarrSetting(
    settings: Omit<RadarrSettings, 'id' | 'collections'>,
  ): Promise<RadarrSettingResponseDto> {
    try {
      settings.url = settings.url.toLowerCase()
      settings.externalUrl = this.normalizeExternalUrl(settings.externalUrl)

      const savedSetting = await this.radarrSettingsRepo.save(settings)

      this.logger.log('Radarr setting added')
      return {
        data: savedSetting,
        status: 'OK',
        code: 1,
        message: 'Success',
      }
    } catch (e) {
      this.logger.error('Error while adding Radarr setting: ', e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async updateRadarrSetting(
    settings: Omit<RadarrSettings, 'collections'>,
  ): Promise<RadarrSettingResponseDto> {
    try {
      settings.url = settings.url.toLowerCase()
      settings.externalUrl = this.normalizeExternalUrl(settings.externalUrl)

      const settingsDb = await this.radarrSettingsRepo.findOne({
        where: { id: settings.id },
      })

      const data = {
        ...settingsDb,
        ...settings,
      }

      await this.radarrSettingsRepo.save(data)

      this.servarr.deleteCachedRadarrApiClient(settings.id)
      this.logger.log('Radarr settings updated')
      return { data, status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while updating Radarr settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async deleteRadarrSetting(
    id: number,
  ): Promise<DeleteRadarrSettingResponseDto> {
    try {
      const settingsDb = await this.radarrSettingsRepo.findOne({
        where: { id: id },
        relations: {
          collections: true,
        },
      })

      if (settingsDb.collections.length > 0) {
        return {
          status: 'NOK',
          code: 0,
          message: 'Cannot delete setting with associated collections',
          data: {
            collectionsInUse: settingsDb.collections,
          },
        }
      }

      await this.radarrSettingsRepo.delete({
        id,
      })

      this.servarr.deleteCachedRadarrApiClient(id)

      this.logger.log('Radarr setting deleted')
      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while deleting Radarr setting: ', e)
      return { status: 'NOK', code: 0, message: 'Failure', data: null }
    }
  }

  public async getSonarrSettings() {
    try {
      return this.sonarrSettingsRepo.find()
    } catch (err) {
      this.logger.error(
        'Something went wrong while getting sonarr settings. Is the database file locked?',
      )
      return { status: 'NOK', code: 0, message: err } as BasicResponseDto
    }
  }

  public async getSonarrSetting(id: number) {
    try {
      return this.sonarrSettingsRepo.findOne({ where: { id: id } })
    } catch (err) {
      this.logger.error(
        `Something went wrong while getting sonarr setting ${id}. Is the database file locked?`,
      )
      return { status: 'NOK', code: 0, message: err } as BasicResponseDto
    }
  }

  public async removeTautulliSetting() {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.saveSettings({
        ...settingsDb,
        tautulli_url: null,
        tautulli_api_key: null,
      })

      this.tautulli_url = null
      this.tautulli_api_key = null
      this.tautulli.init()

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error removing Tautulli settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  public async updateTracearrSetting(
    setting: TracearrSetting,
  ): Promise<BasicResponseDto> {
    try {
      const config = this.resolveTracearrConfig(setting)
      if (!config) {
        return {
          status: 'NOK',
          code: 0,
          message: 'An API key is required for a new Tracearr URL',
        }
      }
      const connection = await this.tracearr.testConnection(config)
      if (connection.status !== 'OK') return connection

      const servers = await this.tracearr.getServers(config)
      if (!servers) {
        return {
          status: 'NOK',
          code: 0,
          message: 'Could not discover Tracearr servers',
        }
      }
      const serverId =
        setting.server_id ?? (servers.length === 1 ? servers[0].id : undefined)
      if (!serverId || !servers.some((server) => server.id === serverId)) {
        return {
          status: 'NOK',
          code: 0,
          message: 'Select the Tracearr server that tracks this media server',
        }
      }
      if ((await this.tracearr.verifyServer(config, serverId)) !== true) {
        return {
          status: 'NOK',
          code: 0,
          message:
            'The selected Tracearr server could not be verified against the managed media server',
        }
      }

      const current = await this.settingsRepo.findOne({ where: {} })
      await this.saveSettings({
        ...current,
        tracearr_url: setting.url,
        tracearr_api_key: config.apiKey,
        tracearr_server_id: serverId,
      })
      this.tracearr_url = setting.url
      this.tracearr_api_key = config.apiKey
      this.tracearr_server_id = serverId
      this.initTracearr()
      return { status: 'OK', code: 1, message: 'Success' }
    } catch (error) {
      this.logger.error('Error while updating Tracearr settings', error)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  public async removeTracearrSetting(): Promise<BasicResponseDto> {
    try {
      const dependentRules = (await this.rulesRepo.find()).filter((rule) => {
        try {
          const parsed = JSON.parse(rule.ruleJson) as RuleDto
          return (
            parsed.firstVal?.[0] === Application.TRACEARR ||
            parsed.lastVal?.[0] === Application.TRACEARR
          )
        } catch {
          return false
        }
      })
      if (dependentRules.length > 0) {
        return {
          status: 'NOK',
          code: 0,
          message: `Tracearr is used by ${dependentRules.length} configured rule${dependentRules.length === 1 ? '' : 's'}. Update those rules before removing the service.`,
        }
      }

      const current = await this.settingsRepo.findOne({ where: {} })
      await this.saveSettings({
        ...current,
        tracearr_url: null,
        tracearr_api_key: null,
        tracearr_server_id: null,
      })
      this.tracearr_url = null
      this.tracearr_api_key = null
      this.tracearr_server_id = null
      this.tracearr.init()
      return { status: 'OK', code: 1, message: 'Success' }
    } catch (error) {
      this.logger.error('Error removing Tracearr settings', error)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  private initTracearr(): void {
    this.tracearr.init(
      this.tracearr_url && this.tracearr_api_key
        ? {
            url: this.tracearr_url,
            apiKey: this.tracearr_api_key,
            serverId: this.tracearr_server_id,
          }
        : undefined,
    )
  }

  private resolveTracearrConfig(setting: TracearrSetting) {
    const apiKey =
      setting.api_key?.trim() ||
      (setting.url === this.tracearr_url ? this.tracearr_api_key : undefined)
    return apiKey
      ? {
          url: setting.url,
          apiKey,
          serverId: setting.server_id,
        }
      : undefined
  }

  public async saveTraktConfiguration(
    clientId: string,
    clientSecret?: string,
  ): Promise<void> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })
    if (!settingsDb) throw new Error('Settings could not be loaded')

    const credentialsChanged =
      settingsDb.trakt_client_id !== clientId ||
      (clientSecret && settingsDb.trakt_client_secret !== clientSecret)

    const updated = await this.saveSettings({
      ...settingsDb,
      trakt_client_id: clientId,
      trakt_client_secret: clientSecret || settingsDb.trakt_client_secret,
      ...(credentialsChanged
        ? {
            trakt_access_token: null,
            trakt_refresh_token: null,
            trakt_token_expires_at: null,
            trakt_username: null,
          }
        : {}),
    })

    this.applyTraktSettings(updated)
  }

  public async saveTraktTokens(tokens: {
    accessToken: string
    refreshToken: string
    expiresAt: Date
    username?: string
  }): Promise<void> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })
    if (!settingsDb) throw new Error('Settings could not be loaded')

    const updated = await this.saveSettings({
      ...settingsDb,
      trakt_access_token: tokens.accessToken,
      trakt_refresh_token: tokens.refreshToken,
      trakt_token_expires_at: tokens.expiresAt,
      trakt_username: tokens.username ?? settingsDb.trakt_username,
    })
    this.applyTraktSettings(updated)
  }

  public async saveTraktUsername(username: string): Promise<void> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })
    if (!settingsDb) throw new Error('Settings could not be loaded')

    const updated = await this.saveSettings({
      ...settingsDb,
      trakt_username: username,
    })
    this.applyTraktSettings(updated)
  }

  public async disconnectTrakt(): Promise<void> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })
    if (!settingsDb) throw new Error('Settings could not be loaded')

    const updated = await this.saveSettings({
      ...settingsDb,
      trakt_access_token: null,
      trakt_refresh_token: null,
      trakt_token_expires_at: null,
      trakt_username: null,
    })
    this.applyTraktSettings(updated)
  }

  public async removeTraktConfiguration(): Promise<void> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })
    if (!settingsDb) throw new Error('Settings could not be loaded')

    const updated = await this.saveSettings({
      ...settingsDb,
      trakt_client_id: null,
      trakt_client_secret: null,
      trakt_access_token: null,
      trakt_refresh_token: null,
      trakt_token_expires_at: null,
      trakt_username: null,
    })
    this.applyTraktSettings(updated)
  }

  private applyTraktSettings(settings: Settings): void {
    this.trakt_client_id = settings.trakt_client_id
    this.trakt_client_secret = settings.trakt_client_secret
    this.trakt_access_token = settings.trakt_access_token
    this.trakt_refresh_token = settings.trakt_refresh_token
    this.trakt_token_expires_at = settings.trakt_token_expires_at
    this.trakt_username = settings.trakt_username
  }

  public async updateTautulliSetting(
    settings: TautulliSetting,
  ): Promise<BasicResponseDto> {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.saveSettings({
        ...settingsDb,
        tautulli_url: settings.url,
        tautulli_api_key: settings.api_key,
      })

      this.tautulli_url = settings.url
      this.tautulli_api_key = settings.api_key
      this.tautulli.init()

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while updating Tautulli settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  public async removeSeerrSetting() {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.saveSettings({
        ...settingsDb,
        seerr_url: null,
        seerr_api_key: null,
      })

      this.seerr_url = null
      this.seerr_api_key = null
      this.seerr.init()

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error removing Seerr settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  public async updateSeerrSetting(
    settings: SeerrSetting,
  ): Promise<BasicResponseDto> {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.saveSettings({
        ...settingsDb,
        seerr_url: settings.url,
        seerr_api_key: settings.api_key,
      })

      this.seerr_url = settings.url
      this.seerr_api_key = settings.api_key
      this.seerr.init()

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while updating Seerr settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  /**
   * Test connection to a Jellyfin server
   */
  public async testJellyfin(settings: JellyfinSetting): Promise<
    BasicResponseDto & {
      serverName?: string
      version?: string
      users?: Array<{ id: string; name: string }>
    }
  > {
    const result = await this.mediaServerFactory.testJellyfinConnection(
      settings.jellyfin_url,
      settings.jellyfin_api_key,
    )

    if (result.success) {
      return {
        status: 'OK',
        code: 1,
        message: `Connected to ${result.serverName}`,
        serverName: result.serverName,
        version: result.version,
        users: result.users,
      }
    } else {
      return {
        status: 'NOK',
        code: 0,
        message: result.error || 'Connection failed',
      }
    }
  }

  /**
   * Save Jellyfin settings and initialize the service
   */
  public async saveJellyfinSettings(
    settings: JellyfinSetting,
  ): Promise<BasicResponseDto> {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      // Test connection - block save on failure
      const testResult = await this.testJellyfin(settings)
      if (testResult.code !== 1) {
        return {
          status: 'NOK',
          code: 0,
          message: testResult.message || 'Connection test failed',
        }
      }

      // Auto-detect admin user if not provided
      let userId = settings.jellyfin_user_id
      if (!userId) {
        userId = await this.autoDetectJellyfinAdminUser(settings)
        if (userId) {
          this.logger.log(`Auto-detected Jellyfin admin user ID: ${userId}`)
        } else {
          this.logger.warn(
            'Could not auto-detect Jellyfin admin user. Some features may not work correctly.',
          )
        }
      }

      // Validate selected user is an admin when provided
      if (userId && testResult.users && testResult.users.length > 0) {
        const selectedUser = testResult.users.find((u) => u.id === userId)
        if (!selectedUser) {
          return {
            status: 'NOK',
            code: 0,
            message:
              'Selected Jellyfin user must be an admin. Please re-test connection and select a valid admin.',
          }
        }
      }

      await this.saveSettings({
        ...settingsDb,
        jellyfin_url: settings.jellyfin_url,
        jellyfin_api_key: settings.jellyfin_api_key,
        jellyfin_user_id: userId || null,
        jellyfin_server_name: testResult.serverName || null,
        media_server_type: MediaServerType.JELLYFIN,
      })

      // Uninitialize service so it reinitializes with new credentials on next use
      this.mediaServerFactory.uninitializeServer(MediaServerType.JELLYFIN)

      this.jellyfin_url = settings.jellyfin_url
      this.jellyfin_api_key = settings.jellyfin_api_key
      this.jellyfin_user_id = userId
      this.jellyfin_server_name = testResult.serverName
      this.media_server_type = MediaServerType.JELLYFIN

      this.logger.log('Jellyfin settings saved successfully')
      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while saving Jellyfin settings: ', e)
      const message = e instanceof Error ? e.message : 'Failed to save settings'
      return { status: 'NOK', code: 0, message }
    }
  }

  /**
   * Auto-detect an admin user from Jellyfin
   */
  private async autoDetectJellyfinAdminUser(
    settings: Pick<JellyfinSetting, 'jellyfin_url' | 'jellyfin_api_key'>,
  ): Promise<string | undefined> {
    try {
      const { Jellyfin } = await import('@jellyfin/sdk')
      const { getUserApi } =
        await import('@jellyfin/sdk/lib/utils/api/index.js')

      const jellyfin = new Jellyfin({
        clientInfo: { name: 'Maintainerr', version: '2.0.0' },
        deviceInfo: {
          name: 'Maintainerr-AutoDetect',
          id: 'maintainerr-detect',
        },
      })

      const api = jellyfin.createApi(
        settings.jellyfin_url,
        settings.jellyfin_api_key,
      )

      const response = await getUserApi(api).getUsers()
      const users = response.data || []

      // Find first admin user
      const adminUser = users.find((user) => user.Policy?.IsAdministrator)
      if (adminUser?.Id) {
        this.logger.debug(
          `Found Jellyfin admin user: ${adminUser.Name} (${adminUser.Id})`,
        )
        return adminUser.Id
      }

      return undefined
    } catch (error) {
      this.logger.error('Failed to auto-detect Jellyfin admin user: ', error)
      return undefined
    }
  }

  /**
   * Remove Jellyfin settings
   */
  public async removeJellyfinSettings(): Promise<BasicResponseDto> {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.saveSettings({
        ...settingsDb,
        jellyfin_url: null,
        jellyfin_api_key: null,
        jellyfin_user_id: null,
        jellyfin_server_name: null,
      })

      // Uninitialize service to clear credentials
      this.mediaServerFactory.uninitializeServer(MediaServerType.JELLYFIN)

      this.jellyfin_url = undefined
      this.jellyfin_api_key = undefined
      this.jellyfin_user_id = undefined
      this.jellyfin_server_name = undefined

      this.logger.log('Jellyfin settings cleared')
      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error removing Jellyfin settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  public async addSonarrSetting(
    settings: Omit<SonarrSettings, 'id' | 'collections'>,
  ): Promise<SonarrSettingResponseDto> {
    try {
      settings.url = settings.url.toLowerCase()
      settings.externalUrl = this.normalizeExternalUrl(settings.externalUrl)

      const savedSetting = await this.sonarrSettingsRepo.save(settings)

      this.logger.log('Sonarr setting added')
      return {
        data: savedSetting,
        status: 'OK',
        code: 1,
        message: 'Success',
      }
    } catch (e) {
      this.logger.error('Error while adding Sonarr setting: ', e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async updateSonarrSetting(
    settings: Omit<SonarrSettings, 'collections'>,
  ): Promise<SonarrSettingResponseDto> {
    try {
      settings.url = settings.url.toLowerCase()
      settings.externalUrl = this.normalizeExternalUrl(settings.externalUrl)

      const settingsDb = await this.sonarrSettingsRepo.findOne({
        where: { id: settings.id },
      })

      const data = {
        ...settingsDb,
        ...settings,
      }

      await this.sonarrSettingsRepo.save(data)

      this.servarr.deleteCachedSonarrApiClient(settings.id)

      this.logger.log('Sonarr settings updated')
      return { data, status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while updating Sonarr settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async deleteSonarrSetting(
    id: number,
  ): Promise<DeleteSonarrSettingResponseDto> {
    try {
      const settingsDb = await this.sonarrSettingsRepo.findOne({
        where: { id: id },
        relations: {
          collections: true,
        },
      })

      if (settingsDb.collections.length > 0) {
        return {
          status: 'NOK',
          code: 0,
          message: 'Cannot delete setting with associated collections',
          data: {
            collectionsInUse: settingsDb.collections,
          },
        }
      }

      await this.sonarrSettingsRepo.delete({
        id,
      })
      this.servarr.deleteCachedSonarrApiClient(id)

      this.logger.log('Sonarr settings deleted')
      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while deleting Sonarr setting: ', e)
      return { status: 'NOK', code: 0, message: 'Failure', data: null }
    }
  }

  public async deletePlexApiAuth(): Promise<BasicResponseDto> {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.settingsRepo.update(
        {
          id: settingsDb.id,
        },
        { plex_auth_token: null },
      )

      this.plex_auth_token = null
      this.plexApi.uninitialize()

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (err) {
      this.logger.error(
        'Something went wrong while deleting the Plex auth token',
        err,
      )
      return { status: 'NOK', code: 0, message: err }
    }
  }

  public async savePlexApiAuthToken(plex_auth_token: string) {
    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      await this.settingsRepo.update(
        {
          id: settingsDb.id,
        },
        {
          plex_auth_token: plex_auth_token,
        },
      )

      this.plex_auth_token = plex_auth_token

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while updating Plex auth token: ', e)
      return { status: 'NOK', code: 0, message: 'Failed' }
    }
  }

  public async patchSettings(
    settings: Partial<Settings>,
  ): Promise<BasicResponseDto> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })

    if (!settingsDb) {
      this.logger.error('Settings could not be loaded for partial update.')
      return {
        status: 'NOK',
        code: 0,
        message: 'No settings found to update',
      }
    }

    const mergedSettings: Settings = {
      ...settingsDb,
      ...settings,
    }

    return this.updateSettings(mergedSettings)
  }

  private async saveSettings(settings: Settings): Promise<Settings> {
    const settingsDb = await this.settingsRepo.findOne({ where: {} })

    const updatedSettings = await this.settingsRepo.save({
      ...settingsDb,
      ...settings,
    })

    this.eventEmitter.emit(MaintainerrEvent.Settings_Updated, {
      oldSettings: settingsDb,
      settings: updatedSettings,
    })

    return updatedSettings
  }

  public async updateSettings(settings: Settings): Promise<BasicResponseDto> {
    if (
      !['auto', 'tautulli', 'tracearr'].includes(
        settings.overview_analytics_provider ?? 'auto',
      )
    ) {
      return {
        status: 'NOK',
        code: 0,
        message: 'Invalid Overview analytics provider',
      }
    }
    settings.overview_analytics_provider ??= 'auto'

    if (
      !this.cronIsValid(settings.collection_handler_job_cron) ||
      !this.cronIsValid(settings.rules_handler_job_cron) ||
      !this.cronIsValid(settings.media_id_audit_job_cron) ||
      (settings.plex_trash_empty_job_cron?.trim() &&
        !this.cronIsValid(settings.plex_trash_empty_job_cron))
    ) {
      this.logger.error(
        'Invalid CRON configuration found, settings update aborted.',
      )
      return {
        status: 'NOK',
        code: 0,
        message: 'Update failed, invalid CRON value was found',
      }
    }

    try {
      const settingsDb = await this.settingsRepo.findOne({ where: {} })

      const imageCacheMaxGb = Number(settings.image_cache_max_gb)
      settings.image_cache_max_gb = Number.isFinite(imageCacheMaxGb)
        ? Math.min(1000, Math.max(1, Math.round(imageCacheMaxGb)))
        : 10

      settings.plex_hostname = settings.plex_hostname?.toLowerCase()
      settings.seerr_url = settings.seerr_url?.toLowerCase()
      settings.tautulli_url = settings.tautulli_url?.toLowerCase()
      settings.plex_ssl =
        settings.plex_hostname?.includes('https://') ||
        settings.plex_port == 443
          ? 1
          : 0
      settings.plex_hostname = settings.plex_hostname
        ?.replace('https://', '')
        ?.replace('http://', '')

      await this.saveSettings({
        ...settingsDb,
        ...settings,
      })

      await this.init()
      this.logger.log('Settings updated')
      await this.plexApi.initialize()
      this.seerr.init()
      this.tautulli.init()
      this.initTracearr()
      this.internalApi.init()

      // reload Collection handler job if changed
      if (
        settingsDb.collection_handler_job_cron !==
        settings.collection_handler_job_cron
      ) {
        this.logger.log(
          `Collection Handler cron schedule changed.. Reloading job.`,
        )
        await this.internalApi
          .getApi()
          .put(
            '/collections/schedule/update',
            `{"schedule": "${settings.collection_handler_job_cron}"}`,
          )
      }

      return { status: 'OK', code: 1, message: 'Success' }
    } catch (e) {
      this.logger.error('Error while updating settings: ', e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public generateApiKey(): string {
    return Buffer.from(`Maintainerr${Date.now()}${randomUUID()})`).toString(
      'base64',
    )
  }

  public async testSeerr(setting?: SeerrSetting): Promise<BasicResponseDto> {
    return await this.seerr.testConnection(
      setting
        ? {
            apiKey: setting.api_key,
            url: setting.url,
          }
        : undefined,
    )
  }

  public async testTautulli(
    setting?: TautulliSetting,
  ): Promise<BasicResponseDto> {
    if (setting) {
      return await this.tautulli.testConnection({
        apiKey: setting.api_key,
        url: setting.url,
      })
    }

    try {
      const resp = await this.tautulli.info()
      return resp?.response && resp?.response.result == 'success'
        ? {
            status: 'OK',
            code: 1,
            message: resp.response.data?.tautulli_version,
          }
        : { status: 'NOK', code: 0, message: 'Failure' }
    } catch (e) {
      this.logger.debug(e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async testTracearr(
    setting?: TracearrSetting,
  ): Promise<BasicResponseDto> {
    const config = setting
      ? this.resolveTracearrConfig(setting)
      : this.tracearr_url && this.tracearr_api_key
        ? {
            url: this.tracearr_url,
            apiKey: this.tracearr_api_key,
            serverId: this.tracearr_server_id,
          }
        : undefined
    if (!config) {
      return { status: 'NOK', code: 0, message: 'Tracearr is not configured' }
    }
    const connection = await this.tracearr.testConnection(config)
    if (connection.status !== 'OK' || !config.serverId) return connection
    return (await this.tracearr.verifyServer(config, config.serverId)) === true
      ? connection
      : {
          status: 'NOK',
          code: 0,
          message: 'The selected Tracearr server could not be verified',
        }
  }

  public getTracearrServers(setting: TracearrSetting) {
    const config = this.resolveTracearrConfig(setting)
    return config ? this.tracearr.getServers(config) : []
  }

  public async testRadarr(
    id: number | RadarrSettingRawDto,
  ): Promise<BasicResponseDto> {
    try {
      const apiClient = await this.servarr.getRadarrApiClient(id)

      const resp = await apiClient.info()
      //Make sure it's actually Radarr and not Sonarr
      if (resp?.appName && resp.appName.toLowerCase() !== 'radarr') {
        return {
          status: 'NOK',
          code: 0,
          message: `Unexpected application name returned: ${resp.appName}`,
        }
      }
      return resp?.version != null
        ? { status: 'OK', code: 1, message: resp.version }
        : { status: 'NOK', code: 0, message: 'Failure' }
    } catch (e) {
      this.logger.debug(e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async testSonarr(
    id: number | SonarrSettingRawDto,
  ): Promise<BasicResponseDto> {
    try {
      const apiClient = await this.servarr.getSonarrApiClient(id)

      const resp = await apiClient.info()
      //Make sure it's actually Sonarr and not Radarr
      if (resp?.appName && resp.appName.toLowerCase() !== 'sonarr') {
        return {
          status: 'NOK',
          code: 0,
          message: `Unexpected application name returned: ${resp.appName}`,
        }
      }
      return resp?.version != null
        ? { status: 'OK', code: 1, message: resp.version }
        : { status: 'NOK', code: 0, message: 'Failure' }
    } catch (e) {
      this.logger.debug(e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async testPlex(): Promise<any> {
    try {
      const resp = await this.plexApi.getStatus()
      return resp?.version != null
        ? { status: 'OK', code: 1, message: resp.version }
        : { status: 'NOK', code: 0, message: 'Failure' }
    } catch (e) {
      this.logger.debug(e)
      return { status: 'NOK', code: 0, message: 'Failure' }
    }
  }

  public async testMediaServerConnection(): Promise<boolean> {
    if (!this.media_server_type) {
      return false
    }

    switch (this.media_server_type) {
      case MediaServerType.JELLYFIN: {
        if (!this.jellyfin_url || !this.jellyfin_api_key) {
          return false
        }

        return (
          (
            await this.testJellyfin({
              jellyfin_url: this.jellyfin_url,
              jellyfin_api_key: this.jellyfin_api_key,
              jellyfin_user_id: this.jellyfin_user_id,
            })
          ).status === 'OK'
        )
      }
      case MediaServerType.PLEX:
        return (await this.testPlex()).status === 'OK'
      default:
        return false
    }
  }

  // Test if all configured applications are reachable. Media server is required.
  public async testConnections(): Promise<boolean> {
    try {
      // If no media server type is configured, connections cannot be tested
      if (!this.media_server_type) {
        return false
      }

      const mediaServerState = await this.testMediaServerConnection()

      let radarrState = true
      let sonarrState = true
      let seerrState = true
      let tautulliState = true
      let tracearrState = true

      const radarrSettings = await this.radarrSettingsRepo.find()
      for (const radarrSetting of radarrSettings) {
        radarrState =
          (await this.testRadarr(radarrSetting.id)).status === 'OK' &&
          radarrState
      }

      const sonarrSettings = await this.sonarrSettingsRepo.find()
      for (const sonarrSetting of sonarrSettings) {
        sonarrState =
          (await this.testSonarr(sonarrSetting.id)).status === 'OK' &&
          sonarrState
      }

      if (this.seerrConfigured()) {
        seerrState = (await this.testSeerr()).status === 'OK'
      }

      if (this.tautulliConfigured()) {
        tautulliState = (await this.testTautulli()).status === 'OK'
      }

      if (this.tracearrConfigured()) {
        tracearrState = (await this.testTracearr()).status === 'OK'
      }

      if (
        mediaServerState &&
        radarrState &&
        sonarrState &&
        seerrState &&
        tautulliState &&
        tracearrState
      ) {
        return true
      } else {
        return false
      }
    } catch (e) {
      this.logger.debug(e)
      return false
    }
  }

  public seerrConfigured(): boolean {
    return Boolean(this.seerr_url && this.seerr_api_key)
  }

  public tautulliConfigured(): boolean {
    return Boolean(this.tautulli_url && this.tautulli_api_key)
  }

  public tracearrConfigured(): boolean {
    return Boolean(
      this.tracearr_url && this.tracearr_api_key && this.tracearr_server_id,
    )
  }

  public traktConfigured(): boolean {
    return Boolean(this.trakt_client_id && this.trakt_client_secret)
  }

  public traktConnected(): boolean {
    return Boolean(
      this.traktConfigured() &&
      this.trakt_access_token &&
      this.trakt_refresh_token,
    )
  }

  /**
   * Get the current media server type
   */
  public getMediaServerType(): MediaServerType | null {
    return (this.media_server_type as MediaServerType) || null
  }

  /**
   * Get count of Radarr settings (for switch preview)
   */
  public async getRadarrSettingsCount(): Promise<number> {
    return this.radarrSettingsRepo.count()
  }

  /**
   * Get count of Sonarr settings (for switch preview)
   */
  public async getSonarrSettingsCount(): Promise<number> {
    return this.sonarrSettingsRepo.count()
  }

  // Test if all required settings are set.
  public async testSetup(): Promise<boolean> {
    try {
      // If no media server type is selected, setup is not complete
      if (!this.media_server_type) {
        return false
      }

      // Check based on configured media server type
      if (this.media_server_type === MediaServerType.JELLYFIN) {
        // Jellyfin requires URL and API key (user ID is optional, can be auto-detected later)
        if (this.jellyfin_url && this.jellyfin_api_key) {
          return true
        }
      } else if (this.media_server_type === MediaServerType.PLEX) {
        // Plex requires hostname, name, port, and auth token
        if (
          this.plex_hostname &&
          this.plex_name &&
          this.plex_port &&
          this.plex_auth_token
        ) {
          return true
        }
      }
      return false
    } catch (e) {
      this.logger.debug(e)
      return false
    }
  }

  public appVersion(): string {
    return process.env.npm_package_version
      ? process.env.npm_package_version
      : '0.0.0'
  }

  public cronIsValid(schedule: string) {
    if (isValidCron(schedule)) {
      return true
    }
    return false
  }

  private normalizeExternalUrl(value?: string): string {
    const normalized = value?.trim().replace(/\/+$/, '') ?? ''
    if (!normalized) return ''
    const parsed = new URL(normalized)
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('External URL must use HTTP or HTTPS')
    }
    return normalized
  }

  public async getPlexServers() {
    return await this.plexApi.getAvailableServers()
  }
}
