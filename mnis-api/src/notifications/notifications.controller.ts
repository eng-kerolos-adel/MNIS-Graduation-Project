import { Controller, Get, Post, Patch, Delete, Param, Body } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AllowUnverifiedPhone, CurrentUser, AuthUser, Roles } from '../common/decorators';
import { NotificationsService } from './notifications.service';
import { RegisterTokenDto, UnregisterTokenDto, EmergencyAlertDto } from './dto/notifications.dto';

// --- Controller ---
@ApiTags('notifications')
@ApiBearerAuth()
@Audit('NOTIFICATION')
@Controller('notifications')
export class NotificationsController {
  constructor(private svc: NotificationsService) {}

  @AllowUnverifiedPhone()
  @Post('token')
  registerToken(@Body() dto: RegisterTokenDto, @CurrentUser() user: AuthUser) {
    return this.svc.registerToken(user.id, dto.token, dto.platform);
  }

  @AllowUnverifiedPhone()
  @Delete('token')
  unregisterToken(@Body() dto: UnregisterTokenDto, @CurrentUser() user: AuthUser) {
    return this.svc.unregisterToken(user.id, dto.token);
  }

  @Get()
  getMyNotifications(@CurrentUser() user: AuthUser) {
    return this.svc.getMyNotifications(user);
  }

  @Post('test-self')
  testSelf(@CurrentUser() user: AuthUser) {
    return this.svc.testSelfNotification(user);
  }

  @Post('emergency-alert')
  @Roles(
    Role.DOCTOR,
    Role.HOSPITAL_STAFF,
    Role.LAB_TECH,
    Role.PHARMACIST,
    Role.RECEPTIONIST,
    Role.EXECUTIVE,
    Role.ADMIN,
  )
  dispatchEmergencyAlert(@Body() dto: EmergencyAlertDto, @CurrentUser() user: AuthUser) {
    return this.svc.dispatchEmergencyAlert(user, dto);
  }

  @Post('read-all')
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.svc.markAllRead(user.id);
  }

  @Patch(':id/read')
  markRead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.svc.markRead(user.id, id);
  }
}
