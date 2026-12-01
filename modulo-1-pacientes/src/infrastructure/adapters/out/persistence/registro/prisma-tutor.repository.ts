// Feature M1-003
// Acceso a datos de los tutores. Todo filtra por `clinicaId` (aislamiento por clínica). Nada se
// borra: no hay ningún `delete`. Prisma Client tipado, salvo la búsqueda (T019): la expresión
// `lower(f_sin_tildes(...))` y el índice GIN trigram no existen en Prisma Client, por eso esa única
// consulta es SQL crudo con parámetros enlazados. El cambio y el control de versión van en una sola
// sentencia (`updateMany` con `version` en el `where`).
import { Prisma, type PrismaClient } from '@prisma/client';
import { DocumentoDuplicadoError } from '../../../../../domain/errors/documento-duplicado.error';
import {
  DocumentoIdentidad,
  type TipoDeDocumento,
} from '../../../../../domain/model/registro/documento-identidad';
import { Tutor } from '../../../../../domain/model/registro/tutor';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type { TutorRepositoryPort } from '../../../../../domain/ports/out/registro/tutor.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaTutor = Prisma.TutorGetPayload<object>;
/** Lo que lee el dominio de una fila (la auditoría de quién creó no se carga en el tutor). */
type FilaDeDominio = Omit<FilaTutor, 'creadoPor' | 'creadoEn' | 'actualizadoPor'>;

export function tutorDeFila(fila: FilaDeDominio): Tutor {
  return new Tutor({
    id: fila.id,
    clinicaId: fila.clinicaId,
    documento: DocumentoIdentidad.desdeGuardado(
      fila.tipoDocumento as TipoDeDocumento,
      fila.numeroDocumento,
    ),
    nombres: fila.nombres,
    apellidos: fila.apellidos,
    email: fila.email,
    telefono: fila.telefono,
    direccion: fila.direccion,
    ciudad: fila.ciudad,
    aceptaRecordatorios: fila.aceptaRecordatorios,
    version: fila.version,
    actualizadoEn: fila.actualizadoEn,
  });
}

/** Escapa `!`, `%` y `_` para que el texto buscado sea literal dentro de un `LIKE ... ESCAPE '!'`. */
export function escaparParaLike(texto: string): string {
  return texto.replace(/[!%_]/g, (c) => `!${c}`);
}

type FilaBusqueda = FilaDeDominio;

export class PrismaTutorRepository implements TutorRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async buscarPorTexto(
    clinicaId: string,
    q: string,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<Tutor>> {
    // La misma expresión del índice `idx_tutor_busqueda_trgm` (migración M1-003).
    const patron = `%${escaparParaLike(q)}%`;
    const [filas, conteo] = await this.ejecutar(() =>
      Promise.all([
        this.db(tx).$queryRaw<FilaBusqueda[]>`
        SELECT id::text AS "id", clinica_id::text AS "clinicaId", tipo_documento AS "tipoDocumento",
               numero_documento AS "numeroDocumento", nombres, apellidos, email, telefono, direccion,
               ciudad, acepta_recordatorios AS "aceptaRecordatorios", version,
               actualizado_en AS "actualizadoEn"
        FROM tutor
        WHERE clinica_id = ${clinicaId}::uuid
          AND lower(f_sin_tildes(nombres || ' ' || coalesce(apellidos, '') || ' ' || numero_documento))
              LIKE lower(f_sin_tildes(${patron})) ESCAPE '!'
        ORDER BY nombres, apellidos, id
        LIMIT ${paginacion.tamanoPagina} OFFSET ${calcularDesplazamiento(paginacion)}`,
        this.db(tx).$queryRaw<Array<{ total: bigint | number }>>`
        SELECT count(*) AS "total"
        FROM tutor
        WHERE clinica_id = ${clinicaId}::uuid
          AND lower(f_sin_tildes(nombres || ' ' || coalesce(apellidos, '') || ' ' || numero_documento))
              LIKE lower(f_sin_tildes(${patron})) ESCAPE '!'`,
      ]),
    );
    const total = Number(conteo[0]?.total ?? 0);
    return crearPagina(
      filas.map((f) => tutorDeFila({ ...f, version: Number(f.version) })),
      total,
      paginacion,
    );
  }

  async buscar(
    clinicaId: string,
    tutorId: string,
    tx?: ContextoTransaccion,
  ): Promise<Tutor | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).tutor.findFirst({ where: { id: tutorId, clinicaId } }),
    );
    return fila ? tutorDeFila(fila) : null;
  }

  async crear(tutor: Tutor, creadoPor: string, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).tutor.create({
        data: {
          id: tutor.id,
          clinicaId: tutor.clinicaId,
          tipoDocumento: tutor.documento.tipo,
          numeroDocumento: tutor.documento.numero,
          nombres: tutor.nombres,
          apellidos: tutor.apellidos,
          email: tutor.email,
          telefono: tutor.telefono,
          direccion: tutor.direccion,
          ciudad: tutor.ciudad,
          aceptaRecordatorios: tutor.aceptaRecordatorios,
          creadoPor,
          actualizadoPor: creadoPor,
          ...(tutor.actualizadoEn
            ? { creadoEn: tutor.actualizadoEn, actualizadoEn: tutor.actualizadoEn }
            : {}),
        },
      }),
    );
  }

  async guardar(tutor: Tutor, actualizadoPor: string, tx?: ContextoTransaccion): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).tutor.updateMany({
        where: { id: tutor.id, clinicaId: tutor.clinicaId, version: tutor.version },
        data: {
          tipoDocumento: tutor.documento.tipo,
          numeroDocumento: tutor.documento.numero,
          nombres: tutor.nombres,
          apellidos: tutor.apellidos,
          email: tutor.email,
          telefono: tutor.telefono,
          direccion: tutor.direccion,
          ciudad: tutor.ciudad,
          aceptaRecordatorios: tutor.aceptaRecordatorios,
          actualizadoPor,
          ...(tutor.actualizadoEn ? { actualizadoEn: tutor.actualizadoEn } : {}),
          version: { increment: 1 },
        },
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
   * Un documento repetido (también en una carrera) llega como violación del índice único. Cualquier
   * otro fallo se reemplaza por uno sin el mensaje original: el de Prisma trae los datos de la
   * consulta (documento, correo) y el filtro global lo escribiría en el log (NFR-001).
   */
  private traducir(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new DocumentoDuplicadoError();
    }
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de tutores (${motivo})`);
  }
}
