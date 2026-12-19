import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { AdminService } from './admin.service';
import {
  AuditLogQueryDto,
  CreateStaffDto,
  ActiveDto,
  UpdateLocationDto,
  ReviewAddressChangeDto,
  CreateFacilityBundleDto,
} from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Audit('USER')
@Roles(Role.ADMIN)
@Controller('admin/users')
export class AdminController {
  constructor(private svc: AdminService) {}
  @Get() list() {
    return this.svc.list();
  }
  @Get('facilities')
  @Roles(
    Role.ADMIN,
    Role.EXECUTIVE,
    Role.DOCTOR,
    Role.LAB_TECH,
    Role.HOSPITAL_STAFF,
    Role.PHARMACIST,
    Role.RECEPTIONIST,
  )
  listFacilities() {
    return this.svc.listFacilities();
  }
  @Post('facilities')
  @Roles(Role.ADMIN)
  createFacilityBundle(@Body() dto: CreateFacilityBundleDto) {
    return this.svc.createFacilityBundle(dto);
  }
  @Get('address-requests')
  @Roles(Role.ADMIN)
  listAddressRequests() {
    return this.svc.listAddressChangeRequests();
  }
  @Post('address-requests/:id/approve')
  @Roles(Role.ADMIN)
  approveAddress(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewAddressChangeDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.decideAddressChangeRequest(id, 'APPROVED', u.id, dto?.note);
  }
  @Post('address-requests/:id/reject')
  @Roles(Role.ADMIN)
  rejectAddress(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewAddressChangeDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.decideAddressChangeRequest(id, 'REJECTED', u.id, dto?.note);
  }
  @Patch(':id/location')
  @Roles(Role.ADMIN)
  updateLocation(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLocationDto) {
    return this.svc.updateStaffLocation(id, dto);
  }
  @Get('audit-logs') auditLogs(@Query() query: AuditLogQueryDto) {
    return this.svc.getAuditLogs(query);
  }
  @Get('security-posture') securityPosture() {
    return this.svc.getSecurityPosture();
  }
  @Post() @Roles(Role.ADMIN) create(@Body() dto: CreateStaffDto) {
    return this.svc.create(dto);
  }
  @Patch(':id/active') @Roles(Role.ADMIN) setActive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActiveDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.setActive(id, dto.isActive, u.id);
  }
  @Post(':id/reset-password') @Roles(Role.ADMIN) reset(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.resetPassword(id);
  }
  @Delete(':id') @Roles(Role.ADMIN) deleteStaff(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.deleteStaff(id, u.id);
  }
}
