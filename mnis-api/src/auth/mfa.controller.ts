import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser } from '../common/decorators';
import { MfaEnableDto, PasswordConfirmDto } from './dto/auth.dto';
import { MfaService } from './mfa.service';

/** Self-service management of the optional SMS two-factor authentication (staff accounts). */
@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth/mfa')
export class MfaController {
  constructor(private readonly mfa: MfaService) {}

  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.mfa.status(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('enable')
  enable(@CurrentUser() user: AuthUser, @Body() dto: MfaEnableDto) {
    return this.mfa.enable(user.id, dto.firebaseIdToken);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('disable')
  disable(@CurrentUser() user: AuthUser, @Body() dto: PasswordConfirmDto) {
    return this.mfa.disable(user.id, dto.password);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('recovery-codes')
  regenerate(@CurrentUser() user: AuthUser, @Body() dto: PasswordConfirmDto) {
    return this.mfa.regenerateRecoveryCodes(user.id, dto.password);
  }
}
