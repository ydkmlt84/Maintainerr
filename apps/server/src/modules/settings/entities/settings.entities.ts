import {
  MediaServerType,
  OverviewAnalyticsProvider,
} from '@maintainerr/contracts'
import { CronExpression } from '@nestjs/schedule'
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm'
import { SettingDto } from "../dto's/setting.dto"

@Entity()
export class Settings implements SettingDto {
  @PrimaryGeneratedColumn()
  id: number

  // clientId is set explicitly via randomUUID() in SettingsService.init()
  @Column({ nullable: true })
  clientId: string

  @Column({ nullable: false, default: 'Maintainerr' })
  applicationTitle: string

  @Column({ nullable: false, default: 'localhost' })
  applicationUrl: string

  @Column({ nullable: true })
  apikey: string

  // Seerr integration
  @Column({ nullable: true })
  seerr_url: string

  @Column({ nullable: false, default: 'en' })
  locale: string

  // Media server type selection - null until user chooses
  @Column({ type: 'varchar', nullable: true, default: null })
  media_server_type?: MediaServerType | null

  // Plex settings
  @Column({ nullable: true })
  plex_name: string

  @Column({ nullable: true })
  plex_hostname: string

  @Column({ nullable: true, default: 32400 })
  plex_port: number

  @Column({ nullable: true })
  plex_ssl: number

  @Column({ nullable: true })
  plex_auth_token: string

  // Jellyfin settings
  @Column({ nullable: true })
  jellyfin_url?: string

  @Column({ nullable: true })
  jellyfin_api_key?: string

  @Column({ nullable: true })
  jellyfin_user_id?: string

  @Column({ nullable: true })
  jellyfin_server_name?: string

  // Seerr integration
  @Column({ nullable: true })
  seerr_api_key: string

  @Column({ nullable: true })
  tautulli_url: string

  @Column({ nullable: true })
  tautulli_api_key: string

  @Column({ nullable: true })
  tracearr_url?: string

  @Column({ nullable: true })
  tracearr_api_key?: string

  @Column({ nullable: true })
  tracearr_server_id?: string

  @Column({ type: 'varchar', nullable: false, default: 'auto' })
  overview_analytics_provider: OverviewAnalyticsProvider

  // Trakt integration
  @Column({ nullable: true })
  trakt_client_id?: string

  @Column({ nullable: true })
  trakt_client_secret?: string

  @Column({ nullable: true })
  trakt_access_token?: string

  @Column({ nullable: true })
  trakt_refresh_token?: string

  @Column({ type: 'datetime', nullable: true })
  trakt_token_expires_at?: Date

  @Column({ nullable: true })
  trakt_username?: string

  @Column({ nullable: false, default: CronExpression.EVERY_12_HOURS })
  collection_handler_job_cron: string

  @Column({ nullable: false, default: CronExpression.EVERY_8_HOURS })
  rules_handler_job_cron: string

  @Column({ nullable: false, default: '0 9 * * *' })
  media_id_audit_job_cron: string

  @Column({ nullable: false, default: '' })
  plex_trash_empty_job_cron: string

  @Column({ nullable: false, default: 10 })
  image_cache_max_gb: number
}
