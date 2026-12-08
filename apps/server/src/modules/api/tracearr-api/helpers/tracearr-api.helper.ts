import { MaintainerrLogger } from '../../../logging/logs.service'
import { ExternalApiService } from '../../external-api/external-api.service'
import cacheManager from '../../lib/cache'

export class TracearrApi extends ExternalApiService {
  constructor(
    { url, apiKey }: { url: string; apiKey: string },
    logger: MaintainerrLogger,
  ) {
    super(`${url.replace(/\/+$/, '')}/api/v2/public`, {}, logger, {
      headers: { Authorization: `Bearer ${apiKey}` },
      nodeCache: cacheManager.getCache('tracearr')?.data,
    })
  }
}
