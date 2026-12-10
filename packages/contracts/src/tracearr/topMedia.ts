import z from 'zod'

export const tracearrTopMediaRecordSchema = z.object({
  media_id: z.uuid(),
  media_type: z.enum(['movie', 'show']),
  title: z.string(),
  year: z.number().int().nullable(),
  imdb_id: z.string().nullable(),
  tmdb_id: z.number().int().nullable(),
  tvdb_id: z.number().int().nullable(),
  plays: z.number().int(),
  watch_time_ms: z.number().int(),
  unique_users: z.number().int(),
  last_watched_day: z.string(),
})

export const tracearrTopMediaResponseSchema = z.object({
  data: z.array(tracearrTopMediaRecordSchema),
  meta: z.object({
    nextCursor: z.string().nullable(),
    pageSize: z.number().int(),
  }),
})

export type TracearrTopMediaRecord = z.infer<
  typeof tracearrTopMediaRecordSchema
>
