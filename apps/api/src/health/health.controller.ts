import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../common/decorators';
import { JobsService } from '../jobs/jobs.service';
import { MailService } from '../notifications/mail.service';
import { PushService } from '../notifications/push.service';
import { PrismaService } from '../prisma/prisma.service';

const started = Date.now();
const VERSION = process.env.APP_VERSION ?? process.env.npm_package_version ?? '0.1.0';

/**
 * Health check for uptime monitors and the load balancer. Returns 503 when the database
 * is unreachable or the scheduler has not run for 30 minutes. It holds no personal data.
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly mail: MailService,
    private readonly push: PushService,
  ) {}

  @Public()
  @Get()
  async check() {
    let db = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
    }
    const { lastRunAt, lastError } = this.jobs.status;
    const uptime = Math.round((Date.now() - started) / 1000);
    const stale = this.jobs.enabled && uptime > 1800 && (!lastRunAt || Date.now() - Date.parse(lastRunAt) > 30 * 60_000);
    const jobs = !this.jobs.enabled ? 'off' : lastError ? 'failing' : stale ? 'stalled' : 'ok';
    const body = {
      status: db === 'ok' && jobs !== 'stalled' ? 'ok' : 'degraded',
      version: VERSION,
      time: new Date().toISOString(),
      uptimeSeconds: uptime,
      checks: { database: db, scheduler: jobs, schedulerLastRun: lastRunAt, email: this.mail.configured ? 'configured' : 'off', push: this.push.configured ? 'configured' : 'off' },
    };
    if (body.status !== 'ok') throw new ServiceUnavailableException(body);
    return body;
  }
}
