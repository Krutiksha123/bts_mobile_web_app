import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, type Permission } from '@bts/shared';
import { IS_PUBLIC, REQUIRED_PERMISSIONS } from './decorators';
import type { RequestUser } from './request-user';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const required = this.reflector.getAllAndOverride<Permission[]>(REQUIRED_PERMISSIONS, targets);
    if (!required?.length) return true;
    const user: RequestUser | undefined = ctx.switchToHttp().getRequest().user;
    if (user && required.some((p) => hasPermission(user.roles, p))) return true;
    throw new ForbiddenException('You do not have permission for this action');
  }
}
