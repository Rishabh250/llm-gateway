import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApiKeysModule } from './modules/api-keys/api-keys.module.js';
import { GatewayModule } from './modules/gateway/gateway.module.js';
import { UsageModule } from './modules/usage/usage.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: `env/${process.env.APP_ENV ?? 'local'}/app.env`,
      validate: (c) => {
        for (const k of ['DATABASE_URL', 'ADMIN_TOKEN']) if (!c[k]) throw new Error(`Missing env var ${k}`);
        return c;
      },
    }),
    PrismaModule,
    ApiKeysModule,
    GatewayModule,
    UsageModule,
  ],
})
export class AppModule {}
