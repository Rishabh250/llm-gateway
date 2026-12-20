import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

// OpenAI-style error envelope so standard OpenAI clients parse our errors.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Exceptions');

  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status = e instanceof HttpException ? e.getStatus() : 500;
    if (status >= 500) this.log.error(e instanceof Error ? e.stack : String(e));
    const body = e instanceof HttpException ? e.getResponse() : null;
    const raw = typeof body === 'object' && body ? (body as { message?: string | string[] }).message : body;
    const message = Array.isArray(raw) ? raw.join('; ') : (raw ?? (status >= 500 ? 'Internal server error' : 'Error'));
    if (res.headersSent) return res.end();
    res.status(status).json({ error: { message, type: status >= 500 ? 'server_error' : 'invalid_request_error', code: status } });
  }
}
