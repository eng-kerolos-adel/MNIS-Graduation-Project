import { Module } from '@nestjs/common';
import { CryptoModule } from '../common/crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { NfcCardsController } from './nfc-cards.controller';
import { NfcCardsService } from './nfc-cards.service';

// --- Module ---
@Module({
  imports: [PrismaModule, CryptoModule, NotificationsModule],
  controllers: [NfcCardsController],
  providers: [NfcCardsService],
  exports: [NfcCardsService],
})
export class NfcCardsModule {}
