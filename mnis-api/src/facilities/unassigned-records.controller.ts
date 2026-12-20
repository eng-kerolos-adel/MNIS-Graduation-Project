import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, Roles } from '../common/decorators';
import { AssignRecordsDto } from './dto/facilities.dto';
import { UnassignedRecordsService } from './unassigned-records.service';

/** Admin: records not yet owned by a facility, and assigning them. */
@ApiTags('Facilities')
@ApiBearerAuth()
@Audit('FACILITY_RECORDS')
@Roles(Role.ADMIN)
@Controller('admin/unassigned-records')
export class UnassignedRecordsController {
  constructor(private readonly svc: UnassignedRecordsService) {}

  @Get() summary() {
    return this.svc.summary();
  }

  @Post('assign') assign(@Body() dto: AssignRecordsDto) {
    return this.svc.assign(dto.facilityId, dto.kind);
  }
}
