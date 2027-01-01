import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ChallengeService } from './services/challenge.service';
import { MfaService } from './services/mfa.service';
import { PasskeyService } from './services/passkey.service';
import { SessionService } from './services/session.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, SessionService, ChallengeService, MfaService, PasskeyService],
  exports: [AuthService, SessionService, MfaService],
})
export class AuthModule {}
