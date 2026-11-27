// Feature BASE
// Guard de roles: con `@Roles(...)` el usuario debe tener al menos uno; si no, 403 PROHIBIDO.
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { NoAutenticadoError, ProhibidoError } from '../../domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../domain/model/shared/claims-token';
import type { Rol } from '../../domain/model/shared/roles';
import { CLAVE_PUBLICO, CLAVE_ROLES } from './decoradores';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const destinos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, destinos)) return true;

    const requeridos = this.reflector.getAllAndOverride<Rol[]>(CLAVE_ROLES, destinos);
    if (!requeridos || requeridos.length === 0) return true;

    const usuario = contexto
      .switchToHttp()
      .getRequest<Request & { user?: UsuarioAutenticado }>().user;
    if (!usuario) throw new NoAutenticadoError();
    if (!requeridos.some((rol) => usuario.roles.includes(rol))) throw new ProhibidoError();
    return true;
  }
}
