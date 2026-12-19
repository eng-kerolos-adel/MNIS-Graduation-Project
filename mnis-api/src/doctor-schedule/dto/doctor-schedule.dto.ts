import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TIME_REGEX } from '../doctor-schedule.helpers';

export class CreateScheduleDto {
  /** Day of week: 0 = Sunday, 6 = Saturday (JS convention). */
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  /** Slot window start — 24-hour "HH:MM". */
  @IsString()
  @Matches(TIME_REGEX, { message: 'startTime must be HH:MM (24-hour)' })
  startTime: string;

  /** Slot window end — 24-hour "HH:MM". */
  @IsString()
  @Matches(TIME_REGEX, { message: 'endTime must be HH:MM (24-hour)' })
  endTime: string;

  /** Appointment slot duration in minutes. Defaults to 20. */
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(240)
  slotMinutes?: number;
}

export class DeleteScheduleDto {
  /** UUID of the DoctorSchedule row to delete. */
  @IsString()
  scheduleId: string;
}

export class CreateAddressChangeDto {
  @IsString()
  @MaxLength(80)
  newGovernorate: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  newCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  newDistrict?: string;

  @IsString()
  @Length(3, 200)
  newAddressAr: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  newAddressEn?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  newLatitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  newLongitude?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
