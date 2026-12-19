import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { env } from '../config/env';
import { maskPhone } from '../common/phone.util';

export interface SmsResult {
  sent: boolean;
  provider: string;
  reason?: string;
}

/**
 * Sends plain informational SMS to patients (never codes or medical details beyond a short
 * status line). Provider-agnostic: with SMS_PROVIDER=off (the default) messages are only logged,
 * so the rest of the system behaves the same before a paid provider is chosen. Adding a provider
 * means one more branch in `deliver()` and its keys in the environment; nothing else changes.
 * Failures never throw: an SMS problem must not block a referral or a prescription.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger('SMS');

  get enabled(): boolean {
    return env.SMS_PROVIDER !== 'off';
  }

  async send(toE164: string | null | undefined, text: string): Promise<SmsResult> {
    if (!toE164) return { sent: false, provider: env.SMS_PROVIDER, reason: 'NO_PHONE' };
    const body = text.length > 300 ? `${text.slice(0, 297)}...` : text;
    if (!this.enabled) {
      this.logger.log(`[off] would send to ${maskPhone(toE164)}: ${body}`);
      return { sent: false, provider: 'off', reason: 'SMS_DISABLED' };
    }
    try {
      await this.deliver(toE164, body);
      return { sent: true, provider: env.SMS_PROVIDER };
    } catch (e) {
      this.logger.warn(`send to ${maskPhone(toE164)} failed: ${(e as Error).message}`);
      return { sent: false, provider: env.SMS_PROVIDER, reason: 'PROVIDER_ERROR' };
    }
  }

  private async deliver(to: string, body: string): Promise<void> {
    if (env.SMS_PROVIDER === 'twilio') {
      const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = env;
      if (!sid || !token || !from) throw new Error('Twilio keys are not configured');
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: to, From: from, Body: body }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Twilio HTTP ${res.status}`);
      return;
    }
    throw new Error(`Unknown SMS provider ${env.SMS_PROVIDER}`);
  }
}

@Global()
@Module({ providers: [SmsService], exports: [SmsService] })
export class SmsModule {}
