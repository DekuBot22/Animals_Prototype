// Feature M1-003
// Dobles en memoria del acceso a datos de tutores y del outbox: las pruebas unitarias y e2e no usan
// Prisma ni RabbitMQ. Reproducen lo que hace la base: filtro por clínica, unicidad del documento
// por clínica, control de versión, búsqueda sin tildes ni mayúsculas y rollback de la transacción.
import { DocumentoDuplicadoError } from '../../src/domain/errors/documento-duplicado.error';
import { SobreEventoInvalidoError } from '../../src/domain/errors/error-dominio';
import { Tutor } from '../../src/domain/model/registro/tutor';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import type { TutorRepositoryPort } from '../../src/domain/ports/out/registro/tutor.repository.port';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { OutboxMemoria } from './dobles';

export class AlmacenTutores {
  tutores = new Map<string, Tutor>();
  /** Quién y cuándo guardó cada tutor (FR-006). */
  auditoria = new Map<string, { creadoPor: string; actualizadoPor: string }>();
  /** Cuántos `guardar` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const tutores = new Map(this.tutores);
    const auditoria = new Map(this.auditoria);
    return () => {
      this.tutores = tutores;
      this.auditoria = auditoria;
    };
  }
}

/** Sin tildes ni mayúsculas, como `lower(f_sin_tildes(...))` de la base. */
export function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export class TutoresMemoria implements TutorRepositoryPort {
  constructor(private readonly almacen: AlmacenTutores) {}

  async buscarPorTexto(
    clinicaId: string,
    q: string,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<Tutor>> {
    const aguja = sinTildes(q);
    const coinciden = [...this.almacen.tutores.values()]
      .filter((t) => t.clinicaId === clinicaId)
      .filter((t) =>
        sinTildes(`${t.nombres} ${t.apellidos ?? ''} ${t.documento.numero}`).includes(aguja),
      )
      .sort(
        (a, b) =>
          a.nombres.localeCompare(b.nombres) ||
          (a.apellidos ?? '').localeCompare(b.apellidos ?? '') ||
          a.id.localeCompare(b.id),
      );
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina),
      coinciden.length,
      paginacion,
    );
  }

  async buscar(clinicaId: string, tutorId: string): Promise<Tutor | null> {
    const t = this.almacen.tutores.get(tutorId);
    return t && t.clinicaId === clinicaId ? t : null;
  }

  async crear(tutor: Tutor, creadoPor: string): Promise<void> {
    this.exigirDocumentoLibre(tutor);
    this.almacen.tutores.set(tutor.id, tutor);
    this.almacen.auditoria.set(tutor.id, { creadoPor, actualizadoPor: creadoPor });
  }

  async guardar(tutor: Tutor, actualizadoPor: string): Promise<boolean> {
    const actual = this.almacen.tutores.get(tutor.id);
    if (!actual || actual.clinicaId !== tutor.clinicaId || actual.version !== tutor.version) {
      return false;
    }
    if (this.almacen.conflictosPendientes > 0) {
      this.almacen.conflictosPendientes -= 1;
      return false;
    }
    this.exigirDocumentoLibre(tutor);
    this.almacen.tutores.set(tutor.id, new Tutor({ ...tutor, version: actual.version + 1 }));
    const auditoria = this.almacen.auditoria.get(tutor.id);
    this.almacen.auditoria.set(tutor.id, {
      creadoPor: auditoria?.creadoPor ?? actualizadoPor,
      actualizadoPor,
    });
    return true;
  }

  private exigirDocumentoLibre(tutor: Tutor): void {
    const repetido = [...this.almacen.tutores.values()].some(
      (t) =>
        t.id !== tutor.id && t.clinicaId === tutor.clinicaId && t.documento.igualA(tutor.documento),
    );
    if (repetido) throw new DocumentoDuplicadoError();
  }
}

/** Outbox en memoria con la validación y la routing key reales de `OutboxRepository`. */
export class OutboxDelModulo extends OutboxMemoria {
  /** Para probar la atomicidad: falla al escribir en el outbox. */
  falloAlAgregar: Error | null = null;

  override async agregar(sobre: SobreEvento): Promise<void> {
    if (this.falloAlAgregar) throw this.falloAlAgregar;
    const declarado = MODULO.eventosPublicados.find((e) => e.tipoEvento === sobre.tipoEvento);
    if (!declarado) throw new SobreEventoInvalidoError(`No se declara ${sobre.tipoEvento}`);
    await super.agregar(sobre);
    this.filas[this.filas.length - 1].routingKey = declarado.routingKey;
  }
}
