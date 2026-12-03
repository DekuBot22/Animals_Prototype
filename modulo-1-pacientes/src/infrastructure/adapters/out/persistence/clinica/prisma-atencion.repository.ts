// Feature M1-009
// Feature M1-010
// Acceso a datos de las atenciones. Todo filtra por `clinicaId` (aislamiento por clínica). Prisma
// Client tipado, sin SQL crudo. El cambio y el control de versión van en una sola sentencia
// (`updateMany` con `version` y `estado: 'BORRADOR'` en el `where`): una atención FINALIZADA no se
// puede escribir (BR-001, SC-002). Solo un BORRADOR se borra (`deleteMany` con `estado: 'BORRADOR'`);
// sus líneas se van con él (ON DELETE CASCADE). El examen físico se guarda como JSONB con las claves
// del plan (`peso_kg`, `temperatura_c`, …); los decimales dentro del JSON son texto.
import { Prisma, type PrismaClient } from '@prisma/client';
import { CitaYaTieneAtencionError } from '../../../../../domain/errors/cita-ya-tiene-atencion.error';
import {
  Atencion,
  type EstadoDeAtencion,
  type TipoDeAtencion,
} from '../../../../../domain/model/clinica/atencion';
import { ExamenFisico } from '../../../../../domain/model/clinica/examen-fisico';
import type { AtencionRepositoryPort } from '../../../../../domain/ports/out/clinica/atencion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaAtencion = Prisma.AtencionGetPayload<object>;

/** Claves del JSONB `examen_fisico` (las del plan) y su campo del dominio. */
const CLAVES_EXAMEN = {
  peso_kg: 'pesoKg',
  temperatura_c: 'temperaturaC',
  frecuencia_cardiaca: 'frecuenciaCardiaca',
  frecuencia_respiratoria: 'frecuenciaRespiratoria',
  mucosas: 'mucosas',
  tllc_seg: 'tllcSeg',
  condicion_corporal: 'condicionCorporal',
  hidratacion_pct: 'hidratacionPct',
  estado_mental: 'estadoMental',
} as const;

export function examenAJson(
  examen: ExamenFisico | null,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (examen === null) return Prisma.DbNull;
  const datos = examen.datos();
  const json: Record<string, string | number> = {};
  for (const [clave, campo] of Object.entries(CLAVES_EXAMEN)) {
    const valor = datos[campo];
    if (valor !== null) json[clave] = valor;
  }
  return json;
}

export function examenDeJson(json: Prisma.JsonValue | null): ExamenFisico | null {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return null;
  const fila = json as Record<string, unknown>;
  const texto = (clave: string): string | null =>
    typeof fila[clave] === 'string' ? (fila[clave] as string) : null;
  const entero = (clave: string): number | null =>
    typeof fila[clave] === 'number' ? (fila[clave] as number) : null;
  return new ExamenFisico({
    pesoKg: texto('peso_kg'),
    temperaturaC: texto('temperatura_c'),
    frecuenciaCardiaca: entero('frecuencia_cardiaca'),
    frecuenciaRespiratoria: entero('frecuencia_respiratoria'),
    mucosas: texto('mucosas'),
    tllcSeg: texto('tllc_seg'),
    condicionCorporal: entero('condicion_corporal'),
    hidratacionPct: entero('hidratacion_pct'),
    estadoMental: texto('estado_mental'),
  });
}

export function atencionDeFila(fila: FilaAtencion): Atencion {
  return new Atencion({
    id: fila.id,
    clinicaId: fila.clinicaId,
    sedeId: fila.sedeId,
    mascotaId: fila.mascotaId,
    tutorId: fila.tutorId,
    tipo: fila.tipo as TipoDeAtencion,
    estado: fila.estado as EstadoDeAtencion,
    citaId: fila.citaId,
    hospitalizacionId: fila.hospitalizacionId,
    veterinarioId: fila.veterinarioId,
    veterinarioNombre: fila.veterinarioNombre,
    iniciadaEn: fila.iniciadaEn,
    finalizadaEn: fila.finalizadaEn,
    motivo: fila.motivo,
    anamnesis: fila.anamnesis,
    diagnosticoPresuntivo: fila.diagnosticoPresuntivo,
    diagnosticoDefinitivo: fila.diagnosticoDefinitivo,
    planTratamiento: fila.planTratamiento,
    observaciones: fila.observaciones,
    examenFisico: examenDeJson(fila.examenFisico),
    version: fila.version,
  });
}

export class PrismaAtencionRepository implements AtencionRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async buscar(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<Atencion | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).atencion.findFirst({ where: { id: atencionId, clinicaId } }),
    );
    return fila ? atencionDeFila(fila) : null;
  }

  async buscarPorCita(
    clinicaId: string,
    citaId: string,
    tx?: ContextoTransaccion,
  ): Promise<Atencion | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).atencion.findFirst({ where: { clinicaId, citaId } }),
    );
    return fila ? atencionDeFila(fila) : null;
  }

  async listarBorradoresDe(
    clinicaId: string,
    veterinarioId: string,
    tx?: ContextoTransaccion,
  ): Promise<Atencion[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).atencion.findMany({
        where: { clinicaId, veterinarioId, estado: 'BORRADOR' },
        orderBy: [{ iniciadaEn: 'desc' }, { id: 'asc' }],
      }),
    );
    return filas.map(atencionDeFila);
  }

  async crear(atencion: Atencion, creadoPor: string, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).atencion.create({
        data: {
          id: atencion.id,
          clinicaId: atencion.clinicaId,
          sedeId: atencion.sedeId,
          mascotaId: atencion.mascotaId,
          tutorId: atencion.tutorId,
          tipo: atencion.tipo,
          estado: atencion.estado,
          citaId: atencion.citaId,
          hospitalizacionId: atencion.hospitalizacionId,
          veterinarioId: atencion.veterinarioId,
          veterinarioNombre: atencion.veterinarioNombre,
          iniciadaEn: atencion.iniciadaEn,
          motivo: atencion.motivo,
          examenFisico: examenAJson(atencion.examenFisico),
          creadoPor,
          actualizadoPor: creadoPor,
          creadoEn: atencion.iniciadaEn,
          actualizadoEn: atencion.iniciadaEn,
        },
      }),
    );
  }

  async guardar(
    atencion: Atencion,
    actualizadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).atencion.updateMany({
        // BR-001: solo un BORRADOR con la versión leída se escribe; una FINALIZADA, nunca.
        where: {
          id: atencion.id,
          clinicaId: atencion.clinicaId,
          version: atencion.version,
          estado: 'BORRADOR',
        },
        data: {
          estado: atencion.estado,
          finalizadaEn: atencion.finalizadaEn,
          motivo: atencion.motivo,
          anamnesis: atencion.anamnesis,
          diagnosticoPresuntivo: atencion.diagnosticoPresuntivo,
          diagnosticoDefinitivo: atencion.diagnosticoDefinitivo,
          planTratamiento: atencion.planTratamiento,
          observaciones: atencion.observaciones,
          examenFisico: examenAJson(atencion.examenFisico),
          actualizadoPor,
          actualizadoEn: atencion.finalizadaEn ?? new Date(),
          version: { increment: 1 },
        },
      }),
    );
    return resultado.count === 1;
  }

  /**
   * M1-010: un `UPDATE` que no cambia nada (`version + 0`) pero toma el bloqueo de la fila hasta el
   * final de la transacción, solo si sigue en BORRADOR. Es lo que ordena agregar o quitar una línea
   * frente a finalizar; sin SQL crudo.
   */
  async bloquearBorrador(
    clinicaId: string,
    atencionId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).atencion.updateMany({
        where: { id: atencionId, clinicaId, estado: 'BORRADOR' },
        data: { version: { increment: 0 } },
      }),
    );
    return resultado.count === 1;
  }

  async eliminarBorrador(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).atencion.deleteMany({
        where: { id: atencionId, clinicaId, estado: 'BORRADOR' },
      }),
    );
    return resultado.count === 1;
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /**
   * Dos aperturas de la misma cita en carrera llegan como violación del índice único parcial
   * `uq_atencion_clinica_cita`. Cualquier otro fallo se reemplaza por uno sin el mensaje original: el
   * de Prisma trae los datos de la consulta (texto clínico) y el filtro global lo escribiría en el log.
   */
  private traducir(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new CitaYaTieneAtencionError();
    }
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de atenciones (${motivo})`);
  }
}
