// Feature M1-009
// `@SedeActiva()`: la sede de `X-Sede-Id` que el guard de sede ya validó contra el claim `sedes`
// (con `@RequiereSede()`). Devuelve el identificador tal como viene en el token.
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { SedeNoPermitidaError } from '../../../../../domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';

export const SedeActiva = createParamDecorator(
  (_datos: unknown, contexto: ExecutionContext): string => {
    const req = contexto.switchToHttp().getRequest<Request & { user?: UsuarioAutenticado }>();
    const crudo = req.headers['x-sede-id'];
    const sede = (Array.isArray(crudo) ? crudo[0] : crudo)?.trim().toLowerCase();
    const permitida = sede ? req.user?.sedes.find((s) => s.toLowerCase() === sede) : undefined;
    if (!permitida) throw new SedeNoPermitidaError();
    return permitida;
  },
);
