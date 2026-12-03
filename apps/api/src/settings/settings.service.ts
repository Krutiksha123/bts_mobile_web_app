import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { POLICY_DEFAULTS, type PolicyKey } from './policy-defaults';

type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean
  : T extends readonly (infer U)[] ? Widen<U>[] : T extends object ? { -readonly [K in keyof T]: Widen<T[K]> } : T;
export type PolicyValue<K extends PolicyKey> = Widen<(typeof POLICY_DEFAULTS)[K]>;

/** Reads company policy values: the stored value if HR/Admin changed it, otherwise the default. */
@Injectable()
export class SettingsService {
  private cache = new Map<string, { value: unknown; at: number }>();
  constructor(private readonly prisma: PrismaService) {}

  async get<K extends PolicyKey>(key: K): Promise<PolicyValue<K>> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 30_000) return hit.value as PolicyValue<K>;
    const row = await this.prisma.appSetting.findUnique({ where: { key } });
    const value = (row?.value ?? POLICY_DEFAULTS[key]) as PolicyValue<K>;
    this.cache.set(key, { value, at: Date.now() });
    return value;
  }

  invalidate(key?: string) {
    if (key) this.cache.delete(key);
    else this.cache.clear();
  }
}
