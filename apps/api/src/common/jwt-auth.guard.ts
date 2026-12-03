import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { widestScope, type Role } from '@bts/shared';
import { IS_PUBLIC } from './decorators';
import type { RequestUser } from './request-user';

interface AccessPayload {
  sub: string;
  email: string;
  emp: string | null;
  roles: Role[];
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwt: JwtService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Missing access token');
    try {
      const payload = this.jwt.verify<AccessPayload>(header.slice(7), {
        secret: process.env.JWT_ACCESS_SECRET,
      });
      const user: RequestUser = {
        userId: payload.sub,
        email: payload.email,
        employeeId: payload.emp,
        roles: payload.roles,
        scope: widestScope(payload.roles),
      };
      req.user = user;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
