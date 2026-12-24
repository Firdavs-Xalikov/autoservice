import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get(key: string, defaultValue?: string): Promise<string | null> {
    const row = await this.prisma.setting.findUnique({ where: { key } });
    return row ? row.value : (defaultValue ?? null);
  }

  async getJson<T>(key: string, defaultValue: T): Promise<T> {
    const raw = await this.get(key);
    if (!raw) return defaultValue;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return defaultValue;
    }
  }

  async set(key: string, value: string) {
    return this.prisma.setting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }

  async setJson(key: string, value: unknown) {
    return this.set(key, JSON.stringify(value));
  }

  async list() {
    return this.prisma.setting.findMany({ orderBy: { key: 'asc' } });
  }
}
