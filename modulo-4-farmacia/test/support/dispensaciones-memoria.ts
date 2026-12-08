// Feature M4-009
// Dobles en memoria de los puertos de dispensar receta: las pruebas unitarias y e2e no usan Prisma.
// Reproducen lo que hace la base: filtro por clínica, el candado de la receta (`FOR UPDATE`, con
// `CandadosMemoria` y `TransaccionConCandados` para probar dos entregas a la vez), las CHECK de los
// ítems (lo dispensado no supera lo prescrito) y el outbox con la routing key real del módulo.
import { Dispensacion } from '../../src/domain/model/dispensacion/dispensacion';
import type { LineaDispensada } from '../../src/domain/model/dispensacion/linea-dispensada';
import type { ProductosDispensadosDatos } from '../../src/domain/model/dispensacion/productos-dispensados';
import {
  ItemPorDispensar,
  RecetaDispensar,
  type EstadoDeReceta,
} from '../../src/domain/model/dispensacion/receta-dispensar';
import { Decimales, formatearDecimal } from '../../src/domain/model/shared/decimal-texto';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { SobreEventoInvalidoError } from '../../src/domain/errors/error-dominio';
import type { DispensacionEventosPort } from '../../src/domain/ports/out/dispensacion/dispensacion-eventos.port';
import type { DispensacionItemRepositoryPort } from '../../src/domain/ports/out/dispensacion/dispensacion-item.repository.port';
import type { DispensacionRepositoryPort } from '../../src/domain/ports/out/dispensacion/dispensacion.repository.port';
import type {
  EntregaDeItem,
  FiltroDeRecetas,
  RecetaParaDispensarRepositoryPort,
  ResumenDeReceta,
} from '../../src/domain/ports/out/dispensacion/receta-para-dispensar.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../src/domain/ports/out/transaccion.port';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { OutboxMemoria } from './dobles';
import type { AlmacenRecetas } from './recetas-memoria';

export class AlmacenDispensaciones {
  dispensaciones = new Map<string, Dispensacion>();
  lineas: LineaDispensada[] = [];
  /** Cuántos `crear` de líneas fallan (para probar que la transacción deshace todo). */
  fallosDeLineasPendientes = 0;
  /** Las llamadas a `bloquear`/`buscar` de la receta, en orden (para probar el orden de los candados). */
  bitacora: string[] = [];

  guardar(): () => void {
    const dispensaciones = new Map(this.dispensaciones);
    const lineas = [...this.lineas];
    return () => {
      this.dispensaciones = dispensaciones;
      this.lineas = lineas;
    };
  }

  lineasDe(dispensacionId: string): LineaDispensada[] {
    return this.lineas.filter((l) => l.dispensacionId === dispensacionId);
  }
}

/** Los candados de fila de la base, en memoria: el segundo que pide una receta espera al primero. */
export class CandadosMemoria {
  private colas = new Map<string, Promise<void>>();
  private liberadores = new Map<ContextoTransaccion, Array<() => void>>();

  async adquirir(clave: string, tx: ContextoTransaccion): Promise<void> {
    // Una transacción que no libera sus candados (`TransaccionMemoria`) corre sin esperas: solo
    // `TransaccionConCandados` simula la concurrencia.
    if (!(tx as ContextoConCandados).alAdquirirCandado) return;
    const anterior = this.colas.get(clave) ?? Promise.resolve();
    let liberar!: () => void;
    const mia = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    this.colas.set(
      clave,
      anterior.then(() => mia),
    );
    await anterior;
    this.liberadores.set(tx, [...(this.liberadores.get(tx) ?? []), liberar]);
    (tx as ContextoConCandados).alAdquirirCandado?.();
  }

  liberarDe(tx: ContextoTransaccion): void {
    for (const liberar of this.liberadores.get(tx) ?? []) liberar();
    this.liberadores.delete(tx);
  }
}

interface ContextoConCandados extends ContextoTransaccion {
  alAdquirirCandado?: () => void;
}

/**
 * Transacción en memoria con candados: como `TransaccionMemoria` (rollback real), pero libera los candados
 * al terminar y vuelve a tomar la copia de los almacenes cuando consigue el candado, para que una
 * transacción que esperó parta de lo que dejó la anterior (como una base en READ COMMITTED).
 */
export class TransaccionConCandados implements TransaccionPort {
  private readonly almacenes: Array<{ guardar(): () => void }> = [];
  constructor(private readonly candados: CandadosMemoria) {}

  registrar(almacen: { guardar(): () => void }): void {
    this.almacenes.push(almacen);
  }

  async ejecutar<T>(trabajo: (tx: ContextoTransaccion) => Promise<T>): Promise<T> {
    let restauradores = this.almacenes.map((a) => a.guardar());
    const tx: ContextoConCandados = {
      __tipo: 'ContextoTransaccion',
      alAdquirirCandado: () => {
        restauradores = this.almacenes.map((a) => a.guardar());
      },
    };
    try {
      return await trabajo(tx);
    } catch (error) {
      restauradores.forEach((restaurar) => restaurar());
      throw error;
    } finally {
      this.candados.liberarDe(tx);
    }
  }
}

const contiene = (texto: string, q: string) => texto.toLowerCase().includes(q.toLowerCase());

export class RecetasParaDispensarMemoria implements RecetaParaDispensarRepositoryPort {
  constructor(
    private readonly almacen: AlmacenRecetas,
    private readonly bitacora: AlmacenDispensaciones,
    private readonly candados: CandadosMemoria = new CandadosMemoria(),
  ) {}

  async listar(
    clinicaId: string,
    filtro: FiltroDeRecetas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenDeReceta>> {
    const estados: EstadoDeReceta[] = filtro.estado ? [filtro.estado] : ['PENDIENTE', 'PARCIAL'];
    const coinciden = [...this.almacen.recetas.values()]
      .filter((r) => r.clinicaId === clinicaId)
      .filter((r) => estados.includes(r.estado))
      .filter((r) => r.venceEn >= filtro.noVencidasAl)
      .filter(
        (r) =>
          !filtro.q ||
          contiene(r.codigo, filtro.q) ||
          contiene(r.mascotaNombre, filtro.q) ||
          contiene(r.tutorNumeroDocumento, filtro.q),
      )
      .sort(
        (a, b) =>
          a.venceEn.localeCompare(b.venceEn) ||
          a.codigo.localeCompare(b.codigo) ||
          a.id.localeCompare(b.id),
      );
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina).map((r) => {
        const items = this.almacen.itemsDe(r.id);
        return {
          recetaId: r.id,
          codigo: r.codigo,
          estado: r.estado,
          mascotaNombre: r.mascotaNombre,
          tutorNombre: r.tutorNombre,
          tutorTipoDocumento: r.tutorTipoDocumento,
          tutorNumeroDocumento: r.tutorNumeroDocumento,
          emitidaEn: r.emitidaEn,
          venceEn: r.venceEn,
          itemsPorDispensar: items.filter(
            (i) => i.dispensable && new Decimales(i.cantidadPendiente).gt(0),
          ).length,
          itemsCompraAfuera: items.filter((i) => i.seCompraAfuera).length,
        };
      }),
      coinciden.length,
      paginacion,
    );
  }

  async buscar(clinicaId: string, recetaId: string): Promise<RecetaDispensar | null> {
    this.bitacora.bitacora.push(`buscar:${recetaId}`);
    return this.leer(clinicaId, recetaId);
  }

  async bloquear(
    clinicaId: string,
    recetaId: string,
    tx: ContextoTransaccion,
  ): Promise<RecetaDispensar | null> {
    this.bitacora.bitacora.push(`bloquear-receta:${recetaId}`);
    if (this.almacen.recetas.get(recetaId)?.clinicaId !== clinicaId) return null;
    await this.candados.adquirir(`receta:${recetaId}`, tx);
    // Después del candado se lee de nuevo: se ve lo que dejó pendiente la entrega anterior.
    this.bitacora.bitacora.push(`leer-items:${recetaId}`);
    return this.leer(clinicaId, recetaId);
  }

  async registrarEntrega(
    clinicaId: string,
    recetaId: string,
    entregas: readonly EntregaDeItem[],
    estado: EstadoDeReceta,
  ): Promise<void> {
    const fila = this.almacen.recetas.get(recetaId);
    if (!fila || fila.clinicaId !== clinicaId) throw new Error('La receta no existe en la clínica');
    this.bitacora.bitacora.push(`registrar-entrega:${recetaId}`);
    for (const entrega of entregas) {
      const posicion = this.almacen.items.findIndex(
        (i) => i.id === entrega.itemId && i.recetaId === recetaId && i.clinicaId === clinicaId,
      );
      if (posicion < 0) throw new Error('El ítem de la receta no existe en la clínica');
      const i = this.almacen.items[posicion];
      // Lo que imponen las CHECK de la tabla: dispensada <= prescrita; pendiente = prescrita - dispensada.
      this.almacen.items[posicion] = new ItemPorDispensar({
        ...i,
        cantidadDispensada: formatearDecimal(
          new Decimales(i.cantidadDispensada).plus(entrega.cantidad),
          2,
        ),
      });
    }
    this.almacen.recetas.set(recetaId, { ...fila, estado });
  }

  private leer(clinicaId: string, recetaId: string): RecetaDispensar | null {
    const fila = this.almacen.recetas.get(recetaId);
    if (!fila || fila.clinicaId !== clinicaId) return null;
    return new RecetaDispensar({ ...fila, items: this.almacen.itemsDe(recetaId) });
  }
}

export class DispensacionesMemoria implements DispensacionRepositoryPort {
  constructor(private readonly almacen: AlmacenDispensaciones) {}

  async crear(dispensacion: Dispensacion): Promise<void> {
    this.almacen.dispensaciones.set(dispensacion.id, dispensacion);
  }
}

export class DispensacionItemsMemoria implements DispensacionItemRepositoryPort {
  constructor(private readonly almacen: AlmacenDispensaciones) {}

  async crear(lineas: readonly LineaDispensada[]): Promise<void> {
    if (this.almacen.fallosDeLineasPendientes > 0) {
      this.almacen.fallosDeLineasPendientes -= 1;
      throw new Error('Falló el acceso a datos de líneas dispensadas (simulado)');
    }
    this.almacen.lineas.push(...lineas);
  }
}

/** Outbox en memoria con la validación y la routing key reales de `OutboxRepository`. */
export class OutboxDeFarmacia extends OutboxMemoria {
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

/** Doble del puerto de eventos para las pruebas unitarias del caso de uso (sin sobre ni outbox). */
export class DispensacionEventosMemoria implements DispensacionEventosPort {
  publicados: Array<{ datos: ProductosDispensadosDatos; ocurridoEn: Date }> = [];
  /** Para probar la atomicidad: el aviso falla después de descontar. */
  falloAlPublicar: Error | null = null;

  guardar(): () => void {
    const copia = [...this.publicados];
    return () => {
      this.publicados = copia;
    };
  }

  async productosDispensados(datos: ProductosDispensadosDatos, ocurridoEn: Date): Promise<void> {
    if (this.falloAlPublicar) throw this.falloAlPublicar;
    this.publicados.push({ datos, ocurridoEn });
  }
}
