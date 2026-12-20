import { Controller, Get, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard.js';
import { UsageService } from './usage.service.js';

@UseGuards(AdminGuard)
@Controller('admin/usage')
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get() summary(@Query('days', new ParseIntPipe({ optional: true })) days = 7) {
    return this.usage.summary(Math.min(Math.max(days, 1), 90));
  }
}
