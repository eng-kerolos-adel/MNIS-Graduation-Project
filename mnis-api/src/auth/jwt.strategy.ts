import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { AuthStateCache } from '../common/auth-state-cache';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private prisma: PrismaService,
    private authCache: AuthStateCache,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: env.JWT_ACCESS_SECRET,
      ignoreExpiration: false,
      algorithms: ['HS256'],
    });
  }

  async validate(payload: { sub: string }): Promise<AuthUser> {
    const cached = this.authCache.get(payload.sub);
    if (cached) return cached;
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        isActive: true,
        patientId: true,
        mustChangePassword: true,
        facilityId: true,
        patient: { select: { phoneVerifiedAt: true } },
      },
    });
    if (!user || !user.isActive) throw new UnauthorizedException();
    const phoneVerified = user.role !== Role.PATIENT || Boolean(user.patient?.phoneVerifiedAt);
    const authUser: AuthUser = {
      id: user.id,
      role: user.role,
      patientId: user.patientId,
      mustChangePassword: user.mustChangePassword,
      phoneVerified,
      facilityId: user.facilityId,
    };
    this.authCache.set(authUser);
    return authUser;
  }
}
