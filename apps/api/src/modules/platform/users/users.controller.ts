import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  changeRoleSchema, createUserSchema, setUserStatusSchema, updateUserSchema, userListQuerySchema,
  type ChangeRoleInput, type CreateUserInput, type Paginated, type SetUserStatusInput, type UpdateUserInput,
  type UserListQuery, type UserSummary,
} from '@stocklayer/shared';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'List users of the organization (search, filter, sort, pagination)' })
  list(@Query(new ZodValidationPipe(userListQuerySchema)) query: UserListQuery): Promise<Paginated<UserSummary>> {
    return this.users.list(query);
  }

  @Get(':id')
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'One user of the organization (404 for other organizations)' })
  get(@Param('id', IdParam()) id: string): Promise<UserSummary> {
    return this.users.get(id);
  }

  @Post()
  @RequirePermissions('users.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a user: send an invitation, or set a starting password' })
  create(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(createUserSchema)) body: CreateUserInput): Promise<UserSummary> {
    return this.users.create(auth, body);
  }

  @Patch(':id')
  @RequirePermissions('users.manage')
  @ApiOperation({ summary: "Change a user's name" })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
  ): Promise<UserSummary> {
    return this.users.updateProfile(auth, id, body.name);
  }

  @Patch(':id/role')
  @RequirePermissions('users.manage')
  @ApiOperation({ summary: "Change a user's role (rank rules and the last-Owner rule apply)" })
  changeRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(changeRoleSchema)) body: ChangeRoleInput,
  ): Promise<UserSummary> {
    return this.users.changeRole(auth, id, body.roleId);
  }

  @Patch(':id/status')
  @RequirePermissions('users.manage')
  @ApiOperation({ summary: 'Activate or deactivate a user (deactivation logs them out everywhere)' })
  setStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(setUserStatusSchema)) body: SetUserStatusInput,
  ): Promise<UserSummary> {
    return this.users.setStatus(auth, id, body.status);
  }

  @Post(':id/unlock')
  @RequirePermissions('users.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unlock a user who was locked after too many failed logins' })
  unlock(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string): Promise<UserSummary> {
    return this.users.unlock(auth, id);
  }

  @Post(':id/resend-invite')
  @RequirePermissions('users.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Send a new invitation link (the old link stops working)' })
  resendInvite(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string): Promise<void> {
    return this.users.resendInvite(auth, id);
  }

  @Delete(':id')
  @RequirePermissions('users.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel a pending invitation (active users are deactivated instead)' })
  remove(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string): Promise<void> {
    return this.users.removeInvited(auth, id);
  }
}
