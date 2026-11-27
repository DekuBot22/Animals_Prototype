// Feature BASE
// Autenticación y autorización: estrategia JWT (RS256), guards globales en orden
// JwtAuthGuard → RolesGuard → SedeGuard.
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtEstrategia } from '../auth/jwt.estrategia';
import { RolesGuard } from '../auth/roles.guard';
import { SedeGuard } from '../auth/sede.guard';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [PassportModule, NucleoModule],
  providers: [
    JwtEstrategia,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: SedeGuard },
  ],
})
export class AuthModule {}
