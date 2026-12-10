import z from 'zod'

const serviceUrlSchema = z
  .url('Enter a valid HTTP or HTTPS URL')
  .refine((value) => /^https?:\/\//i.test(value), {
    message: 'Must start with http:// or https://',
  })
  .transform((value) => value.replace(/\/+$/, ''))

export const tracearrConnectionSchema = z.object({
  url: serviceUrlSchema,
  // Empty/omitted keys allow edits to reuse the stored secret. The server only
  // permits that when the submitted URL still matches the saved connection.
  api_key: z.string().trim().optional(),
})

export type TracearrConnection = z.infer<typeof tracearrConnectionSchema>

// server_id is optional: Maintainerr manages one media server, so the matching
// Tracearr server is resolved on save. It is only supplied when Tracearr has
// several servers of that type and nothing can tell them apart automatically.
export const tracearrSettingSchema = tracearrConnectionSchema.extend({
  server_id: z.uuid('Tracearr server ID must be a UUID').optional(),
})

export type TracearrSetting = z.infer<typeof tracearrSettingSchema>

export const tracearrSettingFormSchema = z.object({
  url: serviceUrlSchema,
  api_key: z.string(),
  server_id: z.string().optional(),
})

export type TracearrSettingForm = z.infer<typeof tracearrSettingFormSchema>
