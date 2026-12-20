import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { ApiKey } from '@prisma/client';
import type { Request, Response } from 'express';
import { AdminGuard } from '../auth/admin.guard.js';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { ChatCompletionDto, EmbeddingsDto } from './gateway.dto.js';
import { GatewayService } from './gateway.service.js';

type KeyedRequest = Request & { apiKey: ApiKey };

@Controller()
export class GatewayController {
  constructor(private readonly gateway: GatewayService) {}

  @Get('health') health() {
    return { status: 'ok' };
  }

  @UseGuards(ApiKeyGuard)
  @Post('v1/chat/completions') @HttpCode(200)
  async chat(@Body() dto: ChatCompletionDto, @Req() req: KeyedRequest, @Res() res: Response) {
    const abort = new AbortController();
    res.on('close', () => abort.abort()); // client went away -> stop upstream generation

    if (!dto.stream) return res.json(await this.gateway.chat(dto, req.apiKey, abort.signal));

    // Pull the first chunk before sending headers so routing/auth/upstream errors still return a proper status.
    const it = this.gateway.chatStream(dto, req.apiKey, abort.signal);
    const first = await it.next();
    res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.flushHeaders();
    try {
      if (!first.done) res.write(`data: ${JSON.stringify(first.value)}\n\n`);
      for await (const c of it) res.write(`data: ${JSON.stringify(c)}\n\n`);
      res.write('data: [DONE]\n\n');
    } catch (e) {
      if (!abort.signal.aborted) res.write(`data: ${JSON.stringify({ error: { message: (e as Error).message } })}\n\n`);
    }
    res.end();
  }

  @UseGuards(ApiKeyGuard)
  @Post('v1/embeddings') @HttpCode(200)
  embeddings(@Body() dto: EmbeddingsDto, @Req() req: KeyedRequest) {
    return this.gateway.embeddings(dto, req.apiKey);
  }

  @UseGuards(ApiKeyGuard)
  @Get('v1/models') models() {
    return this.gateway.models();
  }

  @UseGuards(AdminGuard)
  @Get('admin/providers') providers() {
    return this.gateway.providerHealth();
  }
}
