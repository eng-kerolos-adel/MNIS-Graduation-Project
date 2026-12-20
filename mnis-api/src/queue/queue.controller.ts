import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { QueueService } from './queue.service';
import { CreateTicketDto, UpdateVisitStatusDto, CallNextDto } from './dto/queue.dto';

@ApiTags('queue')
@ApiBearerAuth()
@Audit('VISIT')
@Controller('queue')
export class QueueController {
  constructor(private svc: QueueService) {}
  @Get()
  @Roles(Role.DOCTOR, Role.HOSPITAL_STAFF, Role.RECEPTIONIST)
  list(@CurrentUser() u: AuthUser) {
    return this.svc.list(u);
  }
  @Post()
  @Roles(Role.DOCTOR, Role.HOSPITAL_STAFF, Role.RECEPTIONIST)
  create(@Body() dto: CreateTicketDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u);
  }
  @Post('call-next')
  @Roles(Role.DOCTOR, Role.RECEPTIONIST, Role.HOSPITAL_STAFF)
  callNext(@CurrentUser() u: AuthUser, @Body() body: CallNextDto) {
    return this.svc.callNext(u, body?.doctorId);
  }
  @Patch(':id/status')
  @Roles(Role.DOCTOR, Role.HOSPITAL_STAFF, Role.RECEPTIONIST)
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVisitStatusDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.setStatus(id, dto, u);
  }
}
