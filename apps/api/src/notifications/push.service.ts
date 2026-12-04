import { Injectable, Logger } from '@nestjs/common';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaService } from '../prisma/prisma.service';

interface ServiceAccount { project_id: string; client_email: string; private_key: string }

/**
 * Android push through Firebase Cloud Messaging (HTTP v1 API).
 * Needs a Firebase service account in FCM_SERVICE_ACCOUNT (JSON) or FCM_SERVICE_ACCOUNT_FILE (path).
 * Without one, push is skipped and in-app notifications still work.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  private readonly account: ServiceAccount | null;
  private token: { value: string; expires: number } | null = null;

  constructor(private readonly prisma: PrismaService) {
    let raw = process.env.FCM_SERVICE_ACCOUNT ?? null;
    try {
      if (!raw && process.env.FCM_SERVICE_ACCOUNT_FILE) raw = readFileSync(process.env.FCM_SERVICE_ACCOUNT_FILE, 'utf8');
      this.account = raw ? (JSON.parse(raw) as ServiceAccount) : null;
    } catch (e) {
      this.log.error(`Could not read the FCM service account: ${(e as Error).message}`);
      this.account = null;
    }
  }

  get configured() {
    return !!this.account;
  }

  async register(userId: string, token: string, platform = 'android') {
    await this.prisma.deviceToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform, lastSeen: new Date() },
    });
  }

  async unregister(userId: string, token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { userId, token } });
  }

  /** Best effort: never throws, drops tokens FCM reports as gone. */
  async toUsers(userIds: string[], title: string, body?: string, link?: string) {
    if (!this.account || !userIds.length) return;
    try {
      const devices = await this.prisma.deviceToken.findMany({ where: { userId: { in: userIds } } });
      if (!devices.length) return;
      const access = await this.accessToken();
      const url = `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`;
      await Promise.all(devices.map(async (d) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: { token: d.token, notification: { title, body: body ?? '' }, data: link ? { link } : {}, android: { priority: 'high' } } }),
        });
        if (res.status === 404 || res.status === 400) {
          const text = await res.text();
          if (/UNREGISTERED|INVALID_ARGUMENT/.test(text)) await this.prisma.deviceToken.deleteMany({ where: { id: d.id } });
        }
      }));
    } catch (e) {
      this.log.warn(`Push failed: ${(e as Error).message}`);
    }
  }

  /** OAuth access token from the service account (JWT bearer grant), cached for its lifetime. */
  private async accessToken(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const a = this.account!;
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    })}`;
    const sig = createSign('RSA-SHA256').update(unsigned).sign(a.private_key).toString('base64url');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    });
    if (!res.ok) throw new Error(`token request ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: j.access_token, expires: Date.now() + j.expires_in * 1000 };
    return j.access_token;
  }
}
