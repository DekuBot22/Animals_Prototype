// Feature BASE
// Decoradores de autorización: `@Publico()`, `@Roles(...)` y `@RequiereSede()`.
import { SetMetadata } from '@nestjs/common';
import type { Rol } from '../../domain/model/shared/roles';

export const CLAVE_PUBLICO = 'auth:publico';
export const CLAVE_ROLES = 'auth:roles';
export const CLAVE_REQUIERE_SEDE = 'auth:requiere-sede';

/** La ruta no exige token. */
export const Publico = (): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_PUBLICO, true);

/** El usuario debe tener AL MENOS UNO de estos roles. Sin `@Roles`, basta con estar autenticado. */
export const Roles = (...roles: Rol[]): MethodDecorator & ClassDecorator =>
  SetMetadata(CLAVE_ROLES, roles);

/** La operación es de una sede: exige `X-Sede-Id` y que esté en el claim `sedes`. */
export const RequiereSede = (): MethodDecorator & ClassDecorator =>
  SetMetadata(CLAVE_REQUIERE_SEDE, true);
