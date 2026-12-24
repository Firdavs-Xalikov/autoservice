import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { paginateArgs } from '../../common/dto/pagination.dto';
import { CreateUserDto, UpdateUserDto, UserQueryDto } from './dto';

const userInclude = {
  role: { select: { id: true, name: true } },
  employee: true,
} as const;

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async list(query: UserQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: { name: query.role } } : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: 'insensitive' } },
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, email: true, firstName: true, lastName: true, phone: true,
          isActive: true, lastLoginAt: true, createdAt: true,
          role: { select: { id: true, name: true } },
          employee: true,
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async get(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: userInclude });
    if (!user) throw new NotFoundException('User not found');
    const { passwordHash, refreshTokenHash, ...rest } = user as any;
    return rest;
  }

  async create(dto: CreateUserDto, actorId?: string) {
    const role = await this.prisma.role.findUnique({ where: { name: dto.role } });
    if (!role) throw new BadRequestException('Role not found');
    const exists = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (exists) throw new BadRequestException('Email already registered');
    const passwordHash = await argon2.hash(dto.password);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        roleId: role.id,
      },
      include: userInclude,
    });
    await this.audit.log({
      userId: actorId, action: 'CREATE', entity: 'User', entityId: user.id,
      meta: { email: user.email, role: dto.role },
    });
    const { passwordHash: _p, refreshTokenHash: _r, ...rest } = user as any;
    return rest;
  }

  async update(id: string, dto: UpdateUserDto, actorId?: string) {
    const data: Prisma.UserUpdateInput = {
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      isActive: dto.isActive,
    };
    if (dto.email) data.email = dto.email.toLowerCase();
    if (dto.password) {
      if (dto.password.length < 8) throw new BadRequestException('Password must be at least 8 characters');
      data.passwordHash = await argon2.hash(dto.password);
    }
    if (dto.role) {
      const role = await this.prisma.role.findUnique({ where: { name: dto.role } });
      if (!role) throw new BadRequestException('Role not found');
      data.role = { connect: { id: role.id } };
    }
    const user = await this.prisma.user.update({
      where: { id },
      data,
      include: userInclude,
    });
    await this.audit.log({ userId: actorId, action: 'UPDATE', entity: 'User', entityId: id });
    const { passwordHash: _p, refreshTokenHash: _r, ...rest } = user as any;
    return rest;
  }

  async remove(id: string, actorId?: string) {
    if (id === actorId) throw new BadRequestException('Cannot delete yourself');
    await this.prisma.user.update({ where: { id }, data: { isActive: false } });
    await this.audit.log({ userId: actorId, action: 'DEACTIVATE', entity: 'User', entityId: id });
    return { success: true };
  }
}
