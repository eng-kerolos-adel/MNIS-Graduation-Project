import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import {
  CreateFacilityDto,
  DepartmentDto,
  FacilityQueryDto,
  UpdateDepartmentDto,
  UpdateFacilityDto,
} from './dto/facilities.dto';
import { FacilitiesService } from './facilities.service';

/**
 * Directory of hospitals, clinics, pharmacies, labs and radiology centers. Any signed-in user can
 * browse active facilities (doctors pick referral targets, citizens pick a pharmacy); only the
 * admin can create, edit or deactivate them.
 */
@ApiTags('Facilities')
@ApiBearerAuth()
@Controller('facilities')
export class FacilitiesController {
  constructor(private readonly svc: FacilitiesService) {}

  @Get()
  list(@Query() q: FacilityQueryDto, @CurrentUser() u: AuthUser) {
    return this.svc.list(q, u.role === Role.ADMIN || u.role === Role.EXECUTIVE);
  }

  /** The facility the signed-in staff member works at (null when not attached to one). */
  @Get('mine')
  async mine(@CurrentUser() u: AuthUser) {
    return u.facilityId ? this.svc.get(u.facilityId) : null;
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(id);
  }

  @Audit('facility')
  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateFacilityDto) {
    return this.svc.create(dto);
  }

  @Audit('facility')
  @Roles(Role.ADMIN)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFacilityDto) {
    return this.svc.update(id, dto);
  }

  @Audit('facility')
  @Roles(Role.ADMIN)
  @Post(':id/departments')
  addDepartment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DepartmentDto) {
    return this.svc.addDepartment(id, dto);
  }

  @Audit('facility')
  @Roles(Role.ADMIN)
  @Patch('departments/:departmentId')
  updateDepartment(
    @Param('departmentId', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.svc.updateDepartment(id, dto);
  }
}
