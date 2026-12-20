import { Global, Module } from '@nestjs/common';
import { FacilitiesController } from './facilities.controller';
import { FacilitiesService } from './facilities.service';
import { UnassignedRecordsController } from './unassigned-records.controller';
import { UnassignedRecordsService } from './unassigned-records.service';

/** Facilities directory, facility isolation helpers and assignment of unowned records. */
@Global()
@Module({
  controllers: [FacilitiesController, UnassignedRecordsController],
  providers: [FacilitiesService, UnassignedRecordsService],
  exports: [FacilitiesService],
})
export class FacilitiesModule {}
