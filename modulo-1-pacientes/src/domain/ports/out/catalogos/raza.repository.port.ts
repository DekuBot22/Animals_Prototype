// Feature M1-001
// Acceso a datos de las razas. Todo se filtra por `clinicaId`. Nada se borra (BR-002).
import type { Raza } from '../../../model/catalogos/raza';
import type { ContextoTransaccion } from '../transaccion.port';

export interface RazaRepositoryPort {
  /** Todas las razas de la clínica (de todas las especies), activas e inactivas, por nombre. */
  listar(clinicaId: string, tx?: ContextoTransaccion): Promise<Raza[]>;

  buscar(clinicaId: string, razaId: string, tx?: ContextoTransaccion): Promise<Raza | null>;

  /** ¿Hay otra raza (activa o no) con ese nombre en la especie, sin distinguir mayúsculas? */
  existeNombre(
    clinicaId: string,
    especieId: string,
    nombre: string,
    exceptoRazaId: string | null,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;

  /** Un nombre repetido que rechaza la base (carrera entre dos altas) lanza `RAZA_DUPLICADA`. */
  crear(raza: Raza, tx?: ContextoTransaccion): Promise<void>;

  /** Igual que `EspecieRepositoryPort.guardar`; un nombre repetido lanza `RAZA_DUPLICADA`. */
  guardar(raza: Raza, tx?: ContextoTransaccion): Promise<boolean>;
}

export const RAZA_REPOSITORY_PORT = Symbol('RAZA_REPOSITORY_PORT');
