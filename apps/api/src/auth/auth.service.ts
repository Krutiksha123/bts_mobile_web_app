import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { permissionsFor, widestScope, type AuthUser, type LoginResponse, type Role } from '@bts/shared';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async login(email: string, password: string, userAgent?: string, ip?: string): Promise<LoginResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { roles: true, employee: true },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Invalid email or password');
    if (user.employee && user.employee.status !== 'ACTIVE') throw new UnauthorizedException('Account is inactive');
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Account temporarily locked after failed attempts. Try again later.');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed >= MAX_FAILED_LOGINS ? 0 : failed,
          lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    await this.audit.log({ actorId: user.id, action: 'auth.login', entity: 'user', entityId: user.id, ip });
    return this.issueTokens(user.id, userAgent);
  }

  async refresh(refreshToken: string, userAgent?: string): Promise<LoginResponse> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) {
      // Reuse of a revoked token suggests theft: revoke every session for that user.
      if (row?.revokedAt) {
        await this.prisma.refreshToken.updateMany({
          where: { userId: row.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new UnauthorizedException('Session expired. Please log in again.');
    }
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(row.userId, userAgent);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(current, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(next, 12), mustChangePassword: false },
    });
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorId: userId, action: 'auth.password_changed', entity: 'user', entityId: userId });
  }

  async me(userId: string): Promise<AuthUser & { mustChangePassword: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: true, employee: true },
    });
    return { ...this.toAuthUser(user), mustChangePassword: user.mustChangePassword };
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    roles: { role: Role }[];
    employee: { id: string; firstName: string; lastName: string } | null;
  }): AuthUser {
    const roles = user.roles.map((r) => r.role);
    return {
      id: user.id,
      email: user.email,
      employeeId: user.employee?.id ?? null,
      fullName: user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : user.email,
      roles,
      permissions: permissionsFor(roles),
      scope: widestScope(roles),
    };
  }

  private async issueTokens(userId: string, userAgent?: string): Promise<LoginResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: true, employee: true },
    });
    const authUser = this.toAuthUser(user);
    const accessToken = this.jwt.sign(
      { sub: user.id, email: user.email, emp: authUser.employeeId, roles: authUser.roles },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: process.env.JWT_ACCESS_TTL ?? '15m' },
    );
    const refreshToken = randomBytes(48).toString('base64url');
    const days = Number(process.env.JWT_REFRESH_TTL_DAYS ?? 30);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + days * 86_400_000),
        userAgent: userAgent?.slice(0, 255),
      },
    });
    return { accessToken, refreshToken, user: authUser };
  }
}
