import z from 'zod'

export const overviewAnalyticsProviderSchema = z.enum([
  'auto',
  'tautulli',
  'tracearr',
])

export type OverviewAnalyticsProvider = z.infer<
  typeof overviewAnalyticsProviderSchema
>
