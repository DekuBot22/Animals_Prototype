// Feature M0-001
// `@UsuarioActual()`: el usuario que dejó el guard de autenticación en `request.user`.
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { NoAutenticadoError } from '../../../../../domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';

export const UsuarioActual = createParamDecorator(
  (_datos: unknown, contexto: ExecutionContext): UsuarioAutenticado => {
    const usuario = contexto
      .switchToHttp()
      .getRequest<Request & { user?: UsuarioAutenticado }>().user;
    if (!usuario) throw new NoAutenticadoError();
    return usuario;
  },
);
