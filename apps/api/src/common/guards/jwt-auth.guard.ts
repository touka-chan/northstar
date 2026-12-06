import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import { PrismaService } from "../../prisma/prisma.service";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import type { AuthUser } from "../auth-user";

interface TokenPayload {
  sub: string;
  sid: string;
}

/**
 * Validates the bearer token and the backing session (revocable), then loads
 * roles, permissions and branch assignments fresh from the database so a role
 * change takes effect without waiting for token expiry.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing bearer token");
    }

    let payload: TokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(header.slice("Bearer ".length));
    } catch {
      throw new UnauthorizedException("Invalid or expired token");
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
            branchAccess: true,
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException("Session expired");
    }
    if (session.user.status !== "Active") {
      throw new UnauthorizedException("Account is not active");
    }

    request.user = {
      id: session.user.id,
      email: session.user.email,
      companyId: session.user.companyId,
      sessionId: session.id,
      roles: session.user.roles.map((entry) => entry.role.name),
      permissions: [
        ...new Set(
          session.user.roles.flatMap((entry) => entry.role.permissions.map((rp) => rp.permission.code))
        ),
      ],
      branchIds: session.user.branchAccess.map((entry) => entry.branchId),
    };
    return true;
  }
}
