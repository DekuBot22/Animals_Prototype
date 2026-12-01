// Feature M1-006
// Búsqueda de pacientes (solo lectura). Es la única consulta de la feature con SQL crudo: Prisma
// Client no expresa `lower(f_sin_tildes(...))` ni usa los índices trigram. Todo filtra por
// `clinica_id` (de la mascota y de cada tabla unida: nada de otra clínica se mezcla) y el texto va
// como parámetro enlazado, con `%`, `_` y `!` escapados. Las expresiones son las de los índices
// `idx_mascota_busqueda_trgm` (migración M1-006) e `idx_tutor_busqueda_trgm` (M1-003).
import { Prisma, type PrismaClient } from '@prisma/client';
import type { TipoDeDocumento } from '../../../../../domain/model/registro/documento-identidad';
import type { ResumenDePaciente } from '../../../../../domain/model/registro/ficha-resumida-paciente';
import type { EstadoMascota, Tamano } from '../../../../../domain/model/registro/mascota';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type { PacienteBusquedaPort } from '../../../../../domain/ports/out/registro/paciente-busqueda.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { escaparParaLike } from './prisma-tutor.repository';

interface FilaPaciente {
  mascotaId: string;
  numeroHistoria: string;
  nombre: string;
  especieCodigo: string;
  especieNombre: string;
  raza: string | null;
  tamano: string;
  estado: string;
  tutorId: string;
  nombres: string;
  apellidos: string | null;
  tipoDocumento: string;
  numeroDocumento: string;
  telefono: string | null;
}

export function resumenDeFila(f: FilaPaciente): ResumenDePaciente {
  return {
    mascotaId: f.mascotaId,
    numeroHistoria: f.numeroHistoria,
    nombre: f.nombre,
    especie: { codigo: f.especieCodigo, nombre: f.especieNombre },
    raza: f.raza,
    tamano: f.tamano as Tamano,
    estado: f.estado as EstadoMascota,
    tutor: {
      tutorId: f.tutorId,
      nombre: f.apellidos === null ? f.nombres : `${f.nombres} ${f.apellidos}`,
      tipoDocumento: f.tipoDocumento as TipoDeDocumento,
      numeroDocumento: f.numeroDocumento,
      telefono: f.telefono,
    },
  };
}

export class PrismaPacienteBusquedaRepository implements PacienteBusquedaPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async buscar(
    clinicaId: string,
    q: string,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<ResumenDePaciente>> {
    const patron = `%${escaparParaLike(q)}%`;
    const [filas, conteo] = await this.ejecutar(() =>
      Promise.all([
        this.db(tx).$queryRaw<FilaPaciente[]>`
        SELECT m.id::text AS "mascotaId", m.numero_historia AS "numeroHistoria", m.nombre,
               e.codigo AS "especieCodigo", e.nombre AS "especieNombre", r.nombre AS "raza",
               m.tamano, m.estado, t.id::text AS "tutorId", t.nombres, t.apellidos,
               t.tipo_documento AS "tipoDocumento", t.numero_documento AS "numeroDocumento",
               t.telefono
        FROM mascota m
        JOIN tutor t ON t.id = m.tutor_id AND t.clinica_id = m.clinica_id
        JOIN especie e ON e.id = m.especie_id AND e.clinica_id = m.clinica_id
        LEFT JOIN raza r ON r.id = m.raza_id AND r.clinica_id = m.clinica_id
        WHERE m.clinica_id = ${clinicaId}::uuid
          AND (lower(f_sin_tildes(m.nombre || ' ' || m.numero_historia || ' ' || coalesce(m.microchip, '')))
               LIKE lower(f_sin_tildes(${patron})) ESCAPE '!'
            OR lower(f_sin_tildes(t.nombres || ' ' || coalesce(t.apellidos, '') || ' ' || t.numero_documento))
               LIKE lower(f_sin_tildes(${patron})) ESCAPE '!')
        ORDER BY m.nombre, m.numero_historia, m.id
        LIMIT ${paginacion.tamanoPagina} OFFSET ${calcularDesplazamiento(paginacion)}`,
        this.db(tx).$queryRaw<Array<{ total: bigint | number }>>`
        SELECT count(*) AS "total"
        FROM mascota m
        JOIN tutor t ON t.id = m.tutor_id AND t.clinica_id = m.clinica_id
        WHERE m.clinica_id = ${clinicaId}::uuid
          AND (lower(f_sin_tildes(m.nombre || ' ' || m.numero_historia || ' ' || coalesce(m.microchip, '')))
               LIKE lower(f_sin_tildes(${patron})) ESCAPE '!'
            OR lower(f_sin_tildes(t.nombres || ' ' || coalesce(t.apellidos, '') || ' ' || t.numero_documento))
               LIKE lower(f_sin_tildes(${patron})) ESCAPE '!')`,
      ]),
    );
    return crearPagina(filas.map(resumenDeFila), Number(conteo[0]?.total ?? 0), paginacion);
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      // El mensaje de Prisma trae los datos de la consulta (el texto buscado: nombre o documento).
      const motivo =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : error instanceof Error
            ? error.name
            : 'desconocido';
      throw new Error(`Falló la búsqueda de pacientes (${motivo})`);
    }
  }
}
