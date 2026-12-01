// Feature M1-006
// Búsqueda de pacientes (mascota + tutor + especie + raza) en una sola consulta. Es de solo
// lectura y siempre filtra por `clinicaId`: una mascota o un tutor de otra clínica no aparece. Las
// mascotas `FALLECIDA` aparecen con su estado. El resto de la ficha se arma con los accesos a datos
// de M1-001, M1-003 y M1-004.
import type { ResumenDePaciente } from '../../../model/registro/ficha-resumida-paciente';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface PacienteBusquedaPort {
  /**
   * Coincide por nombre de la mascota, número de historia, microchip, nombre, apellido o documento
   * del tutor, sin distinguir tildes ni mayúsculas. `q` ya viene recortada y con al menos 2
   * caracteres. Orden: nombre de la mascota, número de historia, id. Solo busca a quien es HOY el
   * tutor de cada mascota (tras una transferencia, el tutor anterior ya no la encuentra).
   */
  buscar(
    clinicaId: string,
    q: string,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<ResumenDePaciente>>;
}

export const PACIENTE_BUSQUEDA_PORT = Symbol('PACIENTE_BUSQUEDA_PORT');
