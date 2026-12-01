// Feature M0-002
// Feature M0-003
// Acceso a datos de la clínica suscrita: la clínica, su primera sede y su primer administrador se
// guardan juntos (NFR-001), y se leen con cuánto usan de su plan.
import type { Clinica, EstadoClinica } from '../../../model/clinicas/clinica';
import type { FichaClinica } from '../../../model/clinicas/ficha-clinica';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface SedeInicial {
  id: string;
  nombre: string;
  direccion: string | null;
  ciudad: string | null;
  telefono: string | null;
}

export interface AdministradorInicial {
  id: string;
  /** Correo ya normalizado. */
  email: string;
  nombre: string;
  /** Solo el hash: la contraseña temporal nunca se guarda en claro (NFR-002). */
  contrasenaHash: string;
}

export interface RegistroClinica {
  clinica: Clinica;
  sede: SedeInicial;
  administrador: AdministradorInicial;
}

export interface FiltroClinicas {
  /** Texto en el nombre comercial, la razón social o el NIT. */
  q?: string;
  estado?: EstadoClinica;
}

export interface ResumenClinicaLeido {
  clinica: Clinica;
  sedesActivas: number;
  usuariosActivos: number;
}

export interface ClinicaRepositoryPort {
  /** El NIT ya normalizado es único en toda la plataforma. */
  existeNit(nit: string, tx: ContextoTransaccion): Promise<boolean>;

  /** El correo ya normalizado es único en toda la plataforma (cualquier usuario). */
  existeEmail(email: string, tx: ContextoTransaccion): Promise<boolean>;

  /**
   * Guarda clínica, primera sede y administrador (con su vínculo a la sede) dentro de la
   * transacción. Si la base rechaza un NIT o un correo repetido (carrera entre dos registros),
   * lanza `NIT_DUPLICADO` o `EMAIL_DUPLICADO`. `actorId` queda como autor (FR-007).
   */
  registrar(registro: RegistroClinica, actorId: string, tx: ContextoTransaccion): Promise<void>;

  buscarFicha(clinicaId: string, tx?: ContextoTransaccion): Promise<FichaClinica | null>;

  /**
   * Igual que `buscarFicha`, pero bloquea la fila de la clínica hasta el final de la transacción
   * (`SELECT … FOR UPDATE`): las altas y reactivaciones de sedes se serializan y no superan el
   * límite del plan por una carrera. `null` si la clínica no existe.
   */
  bloquearFicha(clinicaId: string, tx: ContextoTransaccion): Promise<FichaClinica | null>;

  /**
   * Guarda nombre comercial, contacto y zona horaria si la versión en la base sigue siendo la de
   * `clinica`; la sube en uno y deja autor y hora de la base (FR-005 de M0-003). `false` = otra
   * persona la modificó antes. No toca ninguna otra columna: lo ya guardado conserva su offset.
   */
  guardarDatos(clinica: Clinica, actorId: string, tx: ContextoTransaccion): Promise<boolean>;

  listar(
    filtro: FiltroClinicas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenClinicaLeido>>;

  /**
   * Guarda estado y motivo si la versión en la base sigue siendo la de `clinica`; la sube en uno y
   * deja autor y hora de la base (FR-007). `false` = otra persona la modificó antes.
   */
  guardarEstado(clinica: Clinica, actorId: string, tx: ContextoTransaccion): Promise<boolean>;

  /** Igual que `guardarEstado`, para el plan. */
  guardarPlan(clinica: Clinica, actorId: string, tx: ContextoTransaccion): Promise<boolean>;
}

export const CLINICA_REPOSITORY_PORT = Symbol('CLINICA_REPOSITORY_PORT');
