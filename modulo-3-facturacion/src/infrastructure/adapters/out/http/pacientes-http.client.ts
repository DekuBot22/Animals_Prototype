// Feature M3-009
import { ErrorDominio } from '../../../../domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../../../domain/errors/tutor-no-encontrado.error';
import { datosAdquirienteDesde } from '../../../../domain/model/facturas/datos-adquiriente';
import type { PacientesPort } from '../../../../domain/ports/out/pacientes.port';
import type { Entorno } from '../../../config/entorno';
import type { ContextoPeticionService } from '../../in/http/contexto/contexto-peticion.service';
import type { ClienteHttpBase } from './cliente-http-base';
import { fabricaConsulta } from './consulta-externa';

const ruta = '/api/tutores';
export function fabricaPacientes(contexto: ContextoPeticionService, entorno: Entorno) {
  return fabricaConsulta(contexto, entorno, {
    conSede: false,
    rutaDetalle: ruta,
    codigo404: 'TUTOR_NO_ENCONTRADO',
  });
}
export class PacientesHttpClient implements PacientesPort {
  constructor(private readonly cliente: ClienteHttpBase) {}
  async obtenerTutor(tutorId: string) {
    try {
      return await this.cliente.get(ruta + '/' + encodeURIComponent(tutorId), {
        validar: datosAdquirienteDesde,
      });
    } catch (error) {
      if (error instanceof ErrorDominio && error.codigo === 'TUTOR_NO_ENCONTRADO')
        throw new TutorNoEncontradoError();
      throw error;
    }
  }
}
