// Feature BASE
// Guard global de autenticación: exige un JWT válido salvo en rutas `@Publico()`. Deja al usuario
// en `request.user` y en el contexto de la petición.
import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { NoAutenticadoError } from '../../domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../domain/model/shared/claims-token';
import { ContextoPeticionService } from '../adapters/in/http/contexto/contexto-peticion.service';
import { CLAVE_PUBLICO } from './decoradores';
import { NOMBRE_ESTRATEGIA_JWT } from './jwt.estrategia';

@Injectable()
export class JwtAuthGuard extends AuthGuard(NOMBRE_ESTRATEGIA_JWT) {
  constructor(
    private readonly reflector: Reflector,
    private readonly contexto: ContextoPeticionService,
  ) {
    super();
  }

  async canActivate(contextoEjecucion: ExecutionContext): Promise<boolean> {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [
      contextoEjecucion.getHandler(),
      contextoEjecucion.getClass(),
    ]);
    if (esPublico) return true;

    await super.canActivate(contextoEjecucion);
    const req = contextoEjecucion
      .switchToHttp()
      .getRequest<Request & { user?: UsuarioAutenticado }>();
    if (!req.user) throw new NoAutenticadoError();
    if (this.contexto.obtenerOpcional()) {
      this.contexto.establecerUsuario(req.user, req.headers.authorization);
    }
    return true;
  }

  // Cualquier falla de passport (sin token, firma mala, vencido, kid desconocido) es 401.
  handleRequest<T>(error: unknown, usuario: T | false): T {
    if (error instanceof NoAutenticadoError) throw error;
    if (error || !usuario) throw new NoAutenticadoError();
    return usuario;
  }
}
