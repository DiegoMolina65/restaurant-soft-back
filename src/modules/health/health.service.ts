import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check() {
    let timeout: NodeJS.Timeout | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Health check timed out')), 5000);
        timeout.unref();
      });
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, deadline]);
      return { status: 'ok', api: 'ok', database: 'connected' };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', api: 'ok', database: 'unavailable' });
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}
