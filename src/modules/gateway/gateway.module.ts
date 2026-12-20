import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { GatewayController } from './gateway.controller.js';
import { GatewayService } from './gateway.service.js';

@Module({
  imports: [ProvidersModule, ApiKeysModule],
  controllers: [GatewayController],
  providers: [GatewayService, ApiKeyGuard],
})
export class GatewayModule {}
