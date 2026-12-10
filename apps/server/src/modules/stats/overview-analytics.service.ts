import { OverviewAnalyticsProvider } from '@maintainerr/contracts'
import { Injectable } from '@nestjs/common'
import {
  TautulliApiService,
  TautulliHomeStatRow,
} from '../api/tautulli-api/tautulli-api.service'
import {
  TracearrApiService,
  TracearrTopMediaResult,
} from '../api/tracearr-api/tracearr-api.service'
import { SettingsService } from '../settings/settings.service'

export interface OverviewPopularMediaItem {
  id: string
  title: string
  year?: number
  usersWatched: number
  totalPlays: number
  tmdbId?: number
  posterPath?: string
  backdropPath?: string
}

export interface OverviewAnalyticsResult {
  preference: OverviewAnalyticsProvider
  activeProvider?: Exclude<OverviewAnalyticsProvider, 'auto'>
  state: 'available' | 'unconfigured' | 'unavailable' | 'unsupported'
  message?: string
  metric: 'unique_viewers'
  movies: OverviewPopularMediaItem[]
  tv: OverviewPopularMediaItem[]
}

const emptyResult = (
  preference: OverviewAnalyticsProvider,
  state: OverviewAnalyticsResult['state'],
  message: string,
): OverviewAnalyticsResult => ({
  preference,
  state,
  message,
  metric: 'unique_viewers',
  movies: [],
  tv: [],
})

@Injectable()
export class OverviewAnalyticsService {
  constructor(
    private readonly settings: SettingsService,
    private readonly tautulli: TautulliApiService,
    private readonly tracearr: TracearrApiService,
  ) {}

  async getAnalytics(): Promise<OverviewAnalyticsResult> {
    const preference = this.settings.overview_analytics_provider ?? 'auto'

    if (preference === 'tautulli') {
      return this.settings.tautulliConfigured()
        ? this.getTautulli(preference)
        : emptyResult(
            preference,
            'unconfigured',
            'Configure Tautulli in Settings > Services.',
          )
    }

    if (preference === 'tracearr') {
      return this.settings.tracearrConfigured()
        ? this.getTracearr(preference)
        : emptyResult(
            preference,
            'unconfigured',
            'Configure Tracearr in Settings > Services.',
          )
    }

    if (this.settings.tautulliConfigured()) {
      const tautulli = await this.getTautulli(preference)
      if (tautulli.state === 'available') return tautulli
    }

    if (this.settings.tracearrConfigured()) {
      const tracearr = await this.getTracearr(preference)
      if (
        tracearr.state === 'available' &&
        this.settings.tautulliConfigured()
      ) {
        tracearr.message = 'Tautulli is unavailable; using Tracearr.'
      }
      return tracearr
    }

    return this.settings.tautulliConfigured()
      ? emptyResult(
          preference,
          'unavailable',
          'Tautulli is currently unavailable.',
        )
      : emptyResult(
          preference,
          'unconfigured',
          'Configure Tautulli or Tracearr to show popular media.',
        )
  }

  private async getTautulli(
    preference: OverviewAnalyticsProvider,
  ): Promise<OverviewAnalyticsResult> {
    try {
      const stats = await this.tautulli.getHomeStats(30, 5)
      if (!stats) {
        return emptyResult(
          preference,
          'unavailable',
          'Tautulli popular-media analytics are unavailable.',
        )
      }
      const rows = (statId: string) =>
        stats.find((stat) => stat.stat_id === statId)?.rows ?? []
      return {
        preference,
        activeProvider: 'tautulli',
        state: 'available',
        metric: 'unique_viewers',
        movies: rows('popular_movies').map((row) => this.mapTautulli(row)),
        tv: rows('popular_tv').map((row) => this.mapTautulli(row)),
      }
    } catch {
      return emptyResult(
        preference,
        'unavailable',
        'Tautulli popular-media analytics are unavailable.',
      )
    }
  }

  private async getTracearr(
    preference: OverviewAnalyticsProvider,
  ): Promise<OverviewAnalyticsResult> {
    const [movies, tv] = await Promise.all([
      this.tracearr.getTopMedia('movie'),
      this.tracearr.getTopMedia('show'),
    ])
    const failed = [movies, tv].find((result) => result.status !== 'supported')
    if (failed?.status === 'unsupported') {
      return emptyResult(
        preference,
        'unsupported',
        'This Tracearr version supports rules but not Overview popular-media analytics. Tracearr 3.2 or newer is required.',
      )
    }
    if (failed?.status === 'unavailable') {
      const message =
        failed.reason === 'authentication'
          ? 'Tracearr rejected the configured API key.'
          : failed.reason === 'invalid-response'
            ? 'Tracearr returned an unexpected popular-media response.'
            : 'Tracearr popular-media analytics are unavailable.'
      return emptyResult(preference, 'unavailable', message)
    }

    return {
      preference,
      activeProvider: 'tracearr',
      state: 'available',
      metric: 'unique_viewers',
      movies: (
        movies as Extract<TracearrTopMediaResult, { status: 'supported' }>
      ).items.map((item) => ({
        id: item.media_id,
        title: item.title,
        year: item.year ?? undefined,
        usersWatched: item.unique_users,
        totalPlays: item.plays,
        tmdbId: item.tmdb_id ?? undefined,
      })),
      tv: (
        tv as Extract<TracearrTopMediaResult, { status: 'supported' }>
      ).items.map((item) => ({
        id: item.media_id,
        title: item.title,
        year: item.year ?? undefined,
        usersWatched: item.unique_users,
        totalPlays: item.plays,
        tmdbId: item.tmdb_id ?? undefined,
      })),
    }
  }

  private mapTautulli(row: TautulliHomeStatRow): OverviewPopularMediaItem {
    return {
      id: String(row.grandparent_rating_key || row.rating_key),
      title: row.title,
      year: this.optionalNumber(row.year),
      usersWatched: this.optionalNumber(row.users_watched) ?? 0,
      totalPlays: this.optionalNumber(row.total_plays) ?? 0,
      posterPath: row.grandparent_thumb || row.thumb || undefined,
      backdropPath: row.art || undefined,
    }
  }

  private optionalNumber(value: number | string): number | undefined {
    const number = Number(value)
    return Number.isFinite(number) ? number : undefined
  }
}
