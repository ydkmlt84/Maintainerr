import { forwardRef, Module } from '@nestjs/common'
import { MediaServerModule } from '../media-server/media-server.module'
import { TracearrApiService } from './tracearr-api.service'

@Module({
  imports: [forwardRef(() => MediaServerModule)],
  providers: [TracearrApiService],
  exports: [TracearrApiService],
})
export class TracearrApiModule {}
