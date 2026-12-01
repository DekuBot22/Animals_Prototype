// Feature M0-002
// Feature M0-003
// Dobles en memoria de los puertos de clínicas: las pruebas unitarias y e2e no usan Prisma.
// `ClinicasMemoria` comparte con `UsuarioIdentidadMemoria` los usuarios de cada clínica, como la
// base de datos real: el administrador registrado inicia sesión y la suspensión de la clínica le
// llega al instante.
import { Clinica, type EstadoClinica } from '../../src/domain/model/clinicas/clinica';
import type { FichaClinica } from '../../src/domain/model/clinicas/ficha-clinica';
import { Nit } from '../../src/domain/model/clinicas/nit';
import { Sede } from '../../src/domain/model/clinicas/sede';
import { SedeDuplicadaError } from '../../src/domain/errors/sede-duplicada.error';
import type { PlanSuscripcion } from '../../src/domain/model/clinicas/plan-suscripcion';
import { Usuario } from '../../src/domain/model/identidad/usuario';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type {
  ClinicaRepositoryPort,
  FiltroClinicas,
  RegistroClinica,
  ResumenClinicaLeido,
  SedeInicial,
} from '../../src/domain/ports/out/clinicas/clinica.repository.port';
import type {
  SedeLeida,
  SedeRepositoryPort,
} from '../../src/domain/ports/out/clinicas/sede.repository.port';
import type { GeneradorContrasenaTemporalPort } from '../../src/domain/ports/out/clinicas/generador-contrasena-temporal.port';
import type { ContextoTransaccion } from '../../src/domain/ports/out/transaccion.port';
import { randomUUID } from 'node:crypto';
import type { UsuarioIdentidadMemoria } from './identidad-memoria';

interface FilaClinica {
  clinica: Clinica;
  creadoPor: string;
  actualizadoPor: string;
  creadoEn: Date;
  actualizadoEn: Date;
}

interface FilaSede extends SedeInicial {
  clinicaId: string;
  activa: boolean;
  version: number;
  creadoPor: string;
  actualizadoPor: string;
  creadoEn: Date;
  actualizadoEn: Date;
}

export class GeneradorContrasenaTemporalFalso implements GeneradorContrasenaTemporalPort {
  private contador = 0;
  nueva(): string {
    this.contador += 1;
    return `Temporal${String(this.contador).padStart(8, '0')}`;
  }
}

export class ClinicasMemoria implements ClinicaRepositoryPort {
  filas = new Map<string, FilaClinica>();
  sedes = new Map<string, FilaSede>();
  /** Para probar la atomicidad: falla DESPUÉS de haber guardado la clínica y la sede. */
  falloDespuesDeLaSede: Error | null = null;
  /** Cuántos `guardarEstado`/`guardarPlan` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Cuántas consultas de lectura de la lista se hicieron. */
  consultasDeLista = 0;

  constructor(private readonly usuarios: UsuarioIdentidadMemoria) {}

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const filas = new Map(this.filas);
    const sedes = new Map(this.sedes);
    return () => {
      this.filas = filas;
      this.sedes = sedes;
    };
  }

  async existeNit(nit: string): Promise<boolean> {
    return [...this.filas.values()].some((f) => f.clinica.nit === nit);
  }

  async existeEmail(email: string): Promise<boolean> {
    return [...this.usuarios.usuarios.values()].some((u) => u.email === email);
  }

  async registrar(
    registro: RegistroClinica,
    actorId: string,
    _tx: ContextoTransaccion,
  ): Promise<void> {
    const ahora = new Date();
    this.filas.set(registro.clinica.id, {
      clinica: registro.clinica,
      creadoPor: actorId,
      actualizadoPor: actorId,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
    this.sedes.set(registro.sede.id, {
      ...registro.sede,
      clinicaId: registro.clinica.id,
      activa: true,
      version: 1,
      creadoPor: actorId,
      actualizadoPor: actorId,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
    if (this.falloDespuesDeLaSede) throw this.falloDespuesDeLaSede;
    this.usuarios.agregar(
      new Usuario({
        id: registro.administrador.id,
        clinica: {
          id: registro.clinica.id,
          estado: registro.clinica.estado,
          zonaHoraria: registro.clinica.zonaHoraria,
        },
        email: registro.administrador.email,
        nombre: registro.administrador.nombre,
        contrasenaHash: registro.administrador.contrasenaHash,
        roles: ['ADMIN_CLINICA'],
        tarjetaProfesional: null,
        activo: true,
        debeCambiarContrasena: true,
        intentosFallidos: 0,
        bloqueadoHasta: null,
        sedes: [registro.sede.id],
      }),
    );
  }

  private uso(clinicaId: string): { sedesActivas: number; usuariosActivos: number } {
    return {
      sedesActivas: [...this.sedes.values()].filter((s) => s.clinicaId === clinicaId && s.activa)
        .length,
      usuariosActivos: [...this.usuarios.usuarios.values()].filter(
        (u) => u.clinicaId === clinicaId && u.activo,
      ).length,
    };
  }

  async buscarFicha(clinicaId: string): Promise<FichaClinica | null> {
    const fila = this.filas.get(clinicaId);
    if (!fila) return null;
    return {
      clinica: fila.clinica,
      ...this.uso(clinicaId),
      creadoEn: fila.creadoEn,
      actualizadoEn: fila.actualizadoEn,
    };
  }

  async listar(
    filtro: FiltroClinicas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenClinicaLeido>> {
    this.consultasDeLista += 1;
    const q = filtro.q?.toLowerCase();
    const nit = filtro.q ? Nit.normalizar(filtro.q) : '';
    const coinciden = [...this.filas.values()]
      .map((f) => f.clinica)
      .filter((c) => !filtro.estado || c.estado === filtro.estado)
      .filter(
        (c) =>
          !q ||
          c.nombreComercial.toLowerCase().includes(q) ||
          c.razonSocial.toLowerCase().includes(q) ||
          (/^\d+$/.test(nit) && c.nit.includes(nit)),
      )
      .sort(
        (a, b) => a.nombreComercial.localeCompare(b.nombreComercial) || a.id.localeCompare(b.id),
      );
    const desde = calcularDesplazamiento(paginacion);
    const items = coinciden
      .slice(desde, desde + paginacion.tamanoPagina)
      .map((clinica) => ({ clinica, ...this.uso(clinica.id) }));
    return crearPagina(items, coinciden.length, paginacion);
  }

  private reemplazar(clinica: Clinica, actorId: string): boolean {
    const fila = this.filas.get(clinica.id);
    if (!fila) return false;
    if (this.conflictosPendientes > 0) {
      this.conflictosPendientes -= 1;
      return false;
    }
    if (fila.clinica.version !== clinica.version) return false;
    const nueva = new Clinica({
      id: clinica.id,
      razonSocial: clinica.razonSocial,
      nombreComercial: clinica.nombreComercial,
      nit: clinica.nit,
      zonaHoraria: clinica.zonaHoraria,
      plan: clinica.plan,
      estado: clinica.estado,
      motivoSuspension: clinica.motivoSuspension,
      telefono: clinica.telefono,
      direccion: clinica.direccion,
      ciudad: clinica.ciudad,
      version: clinica.version + 1,
    });
    this.filas.set(clinica.id, {
      ...fila,
      clinica: nueva,
      actualizadoPor: actorId,
      actualizadoEn: new Date(),
    });
    return true;
  }

  async guardarEstado(clinica: Clinica, actorId: string): Promise<boolean> {
    const guardada = this.reemplazar(clinica, actorId);
    if (guardada) this.propagarClinicaAUsuarios(clinica.id, clinica.estado, clinica.zonaHoraria);
    return guardada;
  }

  /** M0-003: la zona nueva la leen los usuarios al iniciar sesión (en la base real, de la fila). */
  async guardarDatos(clinica: Clinica, actorId: string): Promise<boolean> {
    const guardada = this.reemplazar(clinica, actorId);
    if (guardada) this.propagarClinicaAUsuarios(clinica.id, clinica.estado, clinica.zonaHoraria);
    return guardada;
  }

  async bloquearFicha(clinicaId: string): Promise<FichaClinica | null> {
    return this.buscarFicha(clinicaId);
  }

  async guardarPlan(clinica: Clinica, actorId: string): Promise<boolean> {
    return this.reemplazar(clinica, actorId);
  }

  /** En la base real los usuarios leen estado y zona de la fila de su clínica; aquí se copian. */
  private propagarClinicaAUsuarios(
    clinicaId: string,
    estado: EstadoClinica,
    zonaHoraria: string,
  ): void {
    for (const u of this.usuarios.usuarios.values()) {
      if (u.clinicaId !== clinicaId || !u.clinica) continue;
      this.usuarios.agregar(
        new Usuario({
          id: u.id,
          clinica: { ...u.clinica, estado, zonaHoraria },
          email: u.email,
          nombre: u.nombre,
          contrasenaHash: u.contrasenaHash,
          roles: u.roles,
          tarjetaProfesional: u.tarjetaProfesional,
          activo: u.activo,
          debeCambiarContrasena: u.debeCambiarContrasena,
          intentosFallidos: u.intentosFallidos,
          bloqueadoHasta: u.bloqueadoHasta,
          sedes: u.sedes,
        }),
      );
    }
  }

  // Preparación de datos de prueba -------------------------------------------------------------

  /** Una clínica ya existente (sin sedes ni usuarios). */
  agregarClinica(
    datos: {
      id?: string;
      nombre?: string;
      nit?: string;
      plan?: PlanSuscripcion;
      estado?: EstadoClinica;
      zonaHoraria?: string;
    } = {},
  ): Clinica {
    const id = datos.id ?? randomUUID();
    const base = new Clinica({
      id,
      razonSocial: `${datos.nombre ?? 'Clínica'} SAS`,
      nombreComercial: datos.nombre ?? 'Clínica',
      nit: datos.nit ?? String(Math.floor(Math.random() * 1e9) + 1e9),
      zonaHoraria: datos.zonaHoraria ?? 'America/Bogota',
      plan: datos.plan ?? 'BASICO',
      estado: 'ACTIVA',
      motivoSuspension: null,
      version: 1,
    });
    const clinica = datos.estado === 'SUSPENDIDA' ? base.suspender('Falta de pago') : base;
    const ahora = new Date();
    this.filas.set(id, {
      clinica,
      creadoPor: 'semilla',
      actualizadoPor: 'semilla',
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
    return clinica;
  }

  agregarSedes(clinicaId: string, cantidad: number, activa = true): void {
    for (let i = 0; i < cantidad; i += 1) {
      const id = randomUUID();
      this.sedes.set(id, {
        id,
        clinicaId,
        nombre: `Sede ${this.sedes.size + 1}`,
        direccion: null,
        ciudad: null,
        telefono: null,
        activa,
        version: 1,
        creadoPor: 'semilla',
        actualizadoPor: 'semilla',
        creadoEn: new Date(),
        actualizadoEn: new Date(),
      });
    }
  }

  autoresDe(clinicaId: string): { creadoPor: string; actualizadoPor: string } {
    const fila = this.filas.get(clinicaId)!;
    return { creadoPor: fila.creadoPor, actualizadoPor: fila.actualizadoPor };
  }
}

/**
 * Sedes en memoria (M0-003). Comparte con `ClinicasMemoria` el almacén de sedes (y con él la
 * restauración de la transacción) y con `UsuarioIdentidadMemoria` los usuarios de cada clínica.
 */
export class SedesMemoria implements SedeRepositoryPort {
  /** Para probar la carrera de dos altas con el mismo nombre: la base rechaza la segunda. */
  duplicadoDeLaBase = false;
  /** Cuántos `guardarDatos`/`guardarEstado` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;

  constructor(
    private readonly clinicas: ClinicasMemoria,
    private readonly usuarios: UsuarioIdentidadMemoria,
  ) {}

  private aSedeLeida(fila: FilaSede): SedeLeida {
    return {
      sede: new Sede({
        id: fila.id,
        clinicaId: fila.clinicaId,
        nombre: fila.nombre,
        direccion: fila.direccion,
        ciudad: fila.ciudad,
        telefono: fila.telefono,
        activa: fila.activa,
        version: fila.version,
      }),
      creadoEn: fila.creadoEn,
      actualizadoEn: fila.actualizadoEn,
    };
  }

  async listar(clinicaId: string): Promise<SedeLeida[]> {
    return [...this.clinicas.sedes.values()]
      .filter((f) => f.clinicaId === clinicaId)
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id))
      .map((f) => this.aSedeLeida(f));
  }

  async buscar(clinicaId: string, sedeId: string): Promise<SedeLeida | null> {
    const fila = this.clinicas.sedes.get(sedeId);
    return fila && fila.clinicaId === clinicaId ? this.aSedeLeida(fila) : null;
  }

  async crear(sede: Sede, actorId: string): Promise<void> {
    const repetida = [...this.clinicas.sedes.values()].some(
      (f) => f.clinicaId === sede.clinicaId && f.nombre.toLowerCase() === sede.nombre.toLowerCase(),
    );
    if (repetida || this.duplicadoDeLaBase) throw new SedeDuplicadaError();
    const ahora = new Date();
    this.clinicas.sedes.set(sede.id, {
      id: sede.id,
      clinicaId: sede.clinicaId,
      nombre: sede.nombre,
      direccion: sede.direccion,
      ciudad: sede.ciudad,
      telefono: sede.telefono,
      activa: sede.activa,
      version: 1,
      creadoPor: actorId,
      actualizadoPor: actorId,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
  }

  /** Reemplaza la fila (nunca la muta: la transacción restaura copias del mapa). */
  private reemplazar(sede: Sede, actorId: string): boolean {
    const fila = this.clinicas.sedes.get(sede.id);
    if (!fila || fila.clinicaId !== sede.clinicaId) return false;
    if (this.conflictosPendientes > 0) {
      this.conflictosPendientes -= 1;
      return false;
    }
    if (fila.version !== sede.version) return false;
    this.clinicas.sedes.set(sede.id, {
      ...fila,
      nombre: sede.nombre,
      direccion: sede.direccion,
      ciudad: sede.ciudad,
      telefono: sede.telefono,
      activa: sede.activa,
      version: sede.version + 1,
      actualizadoPor: actorId,
      actualizadoEn: new Date(),
    });
    return true;
  }

  async guardarDatos(sede: Sede, actorId: string): Promise<boolean> {
    return this.reemplazar(sede, actorId);
  }

  async guardarEstado(sede: Sede, actorId: string): Promise<boolean> {
    return this.reemplazar(sede, actorId);
  }

  async contarUsuariosQueQuedanSinSedes(clinicaId: string, sedeId: string): Promise<number> {
    return [...this.usuarios.usuarios.values()].filter(
      (u) =>
        u.clinicaId === clinicaId &&
        u.activo &&
        u.sedes.includes(sedeId) &&
        !u.sedes.some((otra) => otra !== sedeId && this.clinicas.sedes.get(otra)?.activa),
    ).length;
  }

  autoresDe(sedeId: string): { creadoPor: string; actualizadoPor: string } {
    const fila = this.clinicas.sedes.get(sedeId)!;
    return { creadoPor: fila.creadoPor, actualizadoPor: fila.actualizadoPor };
  }
}
