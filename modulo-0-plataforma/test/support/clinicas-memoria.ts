// Feature M0-002
// Dobles en memoria de los puertos de clínicas: las pruebas unitarias y e2e no usan Prisma.
// `ClinicasMemoria` comparte con `UsuarioIdentidadMemoria` los usuarios de cada clínica, como la
// base de datos real: el administrador registrado inicia sesión y la suspensión de la clínica le
// llega al instante.
import { Clinica, type EstadoClinica } from '../../src/domain/model/clinicas/clinica';
import type { FichaClinica } from '../../src/domain/model/clinicas/ficha-clinica';
import { Nit } from '../../src/domain/model/clinicas/nit';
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
    if (guardada) this.propagarEstadoAUsuarios(clinica.id, clinica.estado);
    return guardada;
  }

  async guardarPlan(clinica: Clinica, actorId: string): Promise<boolean> {
    return this.reemplazar(clinica, actorId);
  }

  /** En la base real los usuarios leen el estado de la fila de su clínica; aquí se copia. */
  private propagarEstadoAUsuarios(clinicaId: string, estado: EstadoClinica): void {
    for (const u of this.usuarios.usuarios.values()) {
      if (u.clinicaId !== clinicaId || !u.clinica) continue;
      this.usuarios.agregar(
        new Usuario({
          id: u.id,
          clinica: { ...u.clinica, estado },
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
      });
    }
  }

  autoresDe(clinicaId: string): { creadoPor: string; actualizadoPor: string } {
    const fila = this.filas.get(clinicaId)!;
    return { creadoPor: fila.creadoPor, actualizadoPor: fila.actualizadoPor };
  }
}
