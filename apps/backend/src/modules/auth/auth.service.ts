import { createHash, randomBytes } from 'crypto';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private audit: AuditService,
  ) {}

  async login(email: string, password: string, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { role: true },
    });
    if (!user || !user.isActive) {
      await this.audit.log({ action: 'LOGIN_FAILED', entity: 'User', meta: { email }, ip });
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!ok) {
      await this.audit.log({ userId: user.id, action: 'LOGIN_FAILED', entity: 'User', ip });
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.issueTokens(user.id, user.email, user.role.name);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: this.hashToken(tokens.refreshToken), lastLoginAt: new Date() },
    });
    await this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, ip });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: this.publicUser(user),
    };
  }

  async refresh(refreshToken: string) {
    let payload: { sub: string; type?: string };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret',
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { role: true },
    });
    if (!user || !user.isActive || user.refreshTokenHash !== this.hashToken(refreshToken)) {
      throw new UnauthorizedException('Refresh token revoked');
    }
    const tokens = await this.issueTokens(user.id, user.email, user.role.name);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: this.hashToken(tokens.refreshToken) },
    });
    return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
  }

  async logout(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
    await this.audit.log({ userId, action: 'LOGOUT', entity: 'User', entityId: userId });
    return { success: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const ok = await argon2.verify(user.passwordHash, currentPassword).catch(() => false);
    if (!ok) throw new BadRequestException('Current password is incorrect');
    if (newPassword.length < 8) throw new BadRequestException('Password must be at least 8 characters');
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash(newPassword) },
    });
    await this.audit.log({ userId, action: 'CHANGE_PASSWORD', entity: 'User', entityId: userId });
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, employee: true },
    });
    if (!user) throw new UnauthorizedException();
    return this.publicUser(user);
  }

  private async issueTokens(userId: string, email: string, role: string) {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(
        { sub: userId, email, role, type: 'access' },
        {
          secret: process.env.JWT_ACCESS_SECRET || 'dev-access-secret',
          expiresIn: process.env.JWT_ACCESS_TTL || '15m',
        },
      ),
      this.jwt.signAsync(
        { sub: userId, type: 'refresh' },
        {
          secret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret',
          expiresIn: process.env.JWT_REFRESH_TTL || '7d',
          jwtid: randomBytes(16).toString('hex'),
        },
      ),
    ]);
    return { accessToken, refreshToken };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private publicUser(user: any) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      role: user.role?.name,
      permissions: user.role?.name === 'SUPER_ADMIN' ? ['*'] : user.role?.permissions ?? [],
      employee: user.employee
        ? { id: user.employee.id, position: user.employee.position }
        : null,
    };
  }
}
