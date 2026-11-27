// Feature BASE
// Guard de sede: con `@RequiereSede()` la cabecera `X-Sede-Id` debe estar en el claim `sedes`;
// si no, 403 SEDE_NO_PERMITIDA. Sin `@RequiereSede()`, una sede válida igual queda como sede
// activa (para reenviarla a otros módulos); una inválida se ignora.
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { NoAutenticadoError, SedeNoPermitidaError } from '../../domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../domain/model/shared/claims-token';
import { ContextoPeticionService } from '../adapters/in/http/contexto/contexto-peticion.service';
import { CABECERA_SEDE } from '../adapters/in/http/contexto/contexto-peticion.middleware';
import { CLAVE_PUBLICO, CLAVE_REQUIERE_SEDE } from './decoradores';

@Injectable()
export class SedeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly contexto: ContextoPeticionService,
  ) {}

  canActivate(ejecucion: ExecutionContext): boolean {
    const destinos = [ejecucion.getHandler(), ejecucion.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, destinos)) return true;

    const requiere =
      this.reflector.getAllAndOverride<boolean>(CLAVE_REQUIERE_SEDE, destinos) === true;
    const req = ejecucion.switchToHttp().getRequest<Request & { user?: UsuarioAutenticado }>();
    const crudo = req.headers[CABECERA_SEDE];
    const sede = (Array.isArray(crudo) ? crudo[0] : crudo)?.trim().toLowerCase();

    if (!requiere && !sede) return true;
    const usuario = req.user;
    if (!usuario) throw new NoAutenticadoError();

    const permitida = sede ? usuario.sedes.find((s) => s.toLowerCase() === sede) : undefined;
    if (!permitida) {
      if (requiere) throw new SedeNoPermitidaError();
      return true;
    }
    if (this.contexto.obtenerOpcional()) this.contexto.establecerSedeActiva(permitida);
    return true;
  }
}
