// Feature BASE
// Contexto de petición con AsyncLocalStorage: lo que se sabe de la petición (o del evento que se
// consume) sin pasarlo por parámetros. Los repositorios leen de aquí la `clinicaId`.
import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ProhibidoError } from '../../../../../domain/errors/error-dominio';
import type { DatosContexto } from '../../../../../domain/model/shared/contexto';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import type { ContextoPeticionPort } from '../../../../../domain/ports/out/contexto-peticion.port';

const almacen = new AsyncLocalStorage<DatosContexto>();

@Injectable()
export class ContextoPeticionService implements ContextoPeticionPort {
  /** Ejecuta `trabajo` con `datos` como contexto de todo lo que lance (incluido lo asíncrono). */
  iniciar<T>(datos: DatosContexto, trabajo: () => T): T {
    return almacen.run(datos, trabajo);
  }

  obtenerOpcional(): DatosContexto | undefined {
    return almacen.getStore();
  }

  obtener(): DatosContexto {
    const datos = almacen.getStore();
    if (!datos) throw new Error('No hay contexto de petición activo');
    return datos;
  }

  clinicaId(): string {
    const { clinicaId } = this.obtener();
    if (clinicaId === null) {
      throw new ProhibidoError('La operación requiere un usuario de una clínica.');
    }
    return clinicaId;
  }

  /** Completa el contexto con el usuario del token (lo llama el guard de autenticación). */
  establecerUsuario(usuario: UsuarioAutenticado, authorization?: string): void {
    const datos = this.obtener();
    datos.clinicaId = usuario.clinicaId;
    datos.usuarioId = usuario.usuarioId;
    datos.nombre = usuario.nombre;
    datos.roles = usuario.roles;
    datos.sedes = usuario.sedes;
    datos.zonaHoraria = usuario.zonaHoraria;
    if (authorization) datos.authorization = authorization;
  }

  establecerSedeActiva(sedeId: string): void {
    this.obtener().sedeActiva = sedeId;
  }
}
