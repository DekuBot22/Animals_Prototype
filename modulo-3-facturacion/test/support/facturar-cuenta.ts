// Feature M3-010
// Feature M3-012
// Feature M3-008
// Feature M3-005
// Feature M3-014
import type { Cargo } from '../../src/domain/model/cargos/cargo';
import type {
  CargoEstancia,
  EstanciaLiquidada,
} from '../../src/domain/model/cargos/estancia-liquidada';
import { CARGO_REPOSITORY } from '../../src/domain/ports/out/cargos/cargo.repository.port';
import { ESTANCIA_REPOSITORY } from '../../src/domain/ports/out/cargos/estancia.repository.port';
import { EVENTO_PROCESADO_PORT } from '../../src/domain/ports/out/evento-procesado.port';
import { FARMACIA_PORT, type FarmaciaPort } from '../../src/domain/ports/out/farmacia.port';
import { SESION_CAJA_REPOSITORY } from '../../src/domain/ports/out/caja/sesion-caja.repository.port';
import { VENTA_MOSTRADOR_REPOSITORY } from '../../src/domain/ports/out/caja/venta-mostrador.repository.port';
import { OUTBOX_PORT } from '../../src/domain/ports/out/outbox.port';
import { ventasEnMemoria } from './venta-mostrador';
// Soporte de las pruebas de «Facturar cuenta»: accesos a datos en memoria (con rollback real
// mediante `TransaccionMemoria`) y la aplicación completa en memoria o contra PostgreSQL.
import { pagosEnMemoria } from './pagos';
import { PAGO_REPOSITORY } from '../../src/domain/ports/out/caja/pago.repository.port';
import { PAGOS_DE_SESION_PORT } from '../../src/domain/ports/out/caja/pagos-de-sesion.port';
// Feature M3-013
import { transmisionesEnMemoria } from './transmisiones';
import { TRANSMISION_REPOSITORY } from '../../src/domain/ports/out/facturas/transmision-documento.repository.port';
import {
  PROVEEDOR_FE,
  CORREO_FACTURA,
  type ProveedorFacturaElectronica,
  type CorreoFactura,
} from '../../src/domain/ports/out/facturas/proveedor-factura-electronica.port';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { NuevaNotaCredito } from '../../src/domain/model/facturas/nota-credito';
import { NOTA_CREDITO_REPOSITORY } from '../../src/domain/ports/out/facturas/nota-credito.repository.port';
import { notasEnMemoria } from './anular-factura';
import type { Numeracion } from '../../src/domain/model/configuracion/numeracion';
import type { CategoriaImpuesto } from '../../src/domain/model/configuracion/tarifa-impuesto';
import type { CargoDeCuenta, TutorDeCuenta } from '../../src/domain/model/facturas/cuenta';
import type {
  EstadoDian,
  EstadoFactura,
  EstadoPago,
  FacturaGuardada,
  LineaFactura,
  NuevaFactura,
} from '../../src/domain/model/facturas/factura';
import {
  calcularDesplazamiento,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import { CONFIGURACION_FISCAL_REPOSITORY } from '../../src/domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import { RESOLUCION_NUMERACION_REPOSITORY } from '../../src/domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import { TARIFA_IMPUESTO_REPOSITORY } from '../../src/domain/ports/out/configuracion/tarifa-impuesto.repository.port';
import {
  CARGO_FACTURACION_REPOSITORY,
  type CargoFacturacionRepositoryPort,
} from '../../src/domain/ports/out/facturas/cargo-facturacion.repository.port';
import {
  EFECTOS_EMISION_DOCUMENTO,
  type EfectoEmisionDocumento,
} from '../../src/domain/ports/out/facturas/efecto-emision-documento.port';
import {
  ESTANCIAS_LIQUIDADAS_PORT,
  type EstanciasLiquidadasPort,
} from '../../src/domain/ports/out/facturas/estancias-liquidadas.port';
import {
  FACTURA_LINEA_REPOSITORY,
  type FacturaLineaRepositoryPort,
} from '../../src/domain/ports/out/facturas/factura-linea.repository.port';
import {
  FACTURA_REPOSITORY,
  type FacturaRepositoryPort,
} from '../../src/domain/ports/out/facturas/factura.repository.port';
import { PACIENTES_PORT, type PacientesPort } from '../../src/domain/ports/out/pacientes.port';
import { RELOJ_PORT, type RelojPort } from '../../src/domain/ports/out/reloj.port';
import {
  TRANSACCION_PORT,
  type ContextoTransaccion,
} from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { datosFiscalesEnMemoria, EMISOR, FACTURA, relojFijo } from './configuracion-fiscal';
import { EventosProcesadosMemoria, TransaccionMemoria } from './dobles';
import { CLINICA_A, SEDE_1, USUARIO_1, claimsBase, firmarToken, generarParRsa } from './tokens';

/** Numeración de notas crédito: no pide resolución ni vigencia. */
export const NOTA_CREDITO_PRUEBA = {
  tipoDocumento: 'NOTA_CREDITO',
  prefijo: 'NC',
  rangoDesde: 1,
  rangoHasta: 5000,
} as const;
export const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
export const TUTOR_ID = '69f36280-ace6-4287-a115-4104d8a03712';
export const OTRO_TUTOR_ID = '1b7c2e5e-5b6d-4d8c-9a77-0f6f7e0b4a21';
export const MASCOTA_LUNA = '3c3c0a2c-9b6a-4f0c-8d3e-5f1a2b7c9d10';
export const MASCOTA_MAX = '9e1d4c33-0b0a-4c36-8a55-2d4a6f1e7b02';
export const SEDE_OTRA = SEDE_1.replace('22222222', '55555555');

export interface CargoAlmacenado extends CargoDeCuenta {
  clinicaId: string;
  orden: number;
  facturaId: string | null;
  motivoDescarte: string | null;
  descartadoPor: string | null;
}

let secuencia = 0;

/** Un cargo pendiente del ejemplo de la spec: consulta de 60.000 GENERAL del tutor de M1. */
export function cargoDe(parcial: Partial<CargoDeCuenta> = {}): CargoDeCuenta {
  secuencia += 1;
  return {
    cargoId: randomUUID(),
    sedeId: SEDE_1,
    origen: 'ATENCION',
    origenId: '7a1d5b2e-0c44-4e0e-8c69-1b8f7a0f3d55',
    tipo: 'SERVICIO',
    hospitalizacionId: null,
    tutorId: TUTOR_ID,
    tutorNombre: 'Ana Gómez',
    tutorTipoDocumento: 'CC',
    tutorNumeroDocumento: '0010823',
    mascotaId: MASCOTA_LUNA,
    mascotaNombre: 'Luna',
    descripcion: 'Consulta general',
    cantidad: '1.00',
    precioUnitario: '60000.00',
    categoriaImpuesto: 'GENERAL' as CategoriaImpuesto,
    recargoTipo: null,
    recargoPorcentaje: null,
    recargoValor: null,
    estado: 'PENDIENTE',
    fechaServicio: new Date(Date.UTC(2026, 11, 1, 20, 30, secuencia)),
    ...parcial,
  };
}

/** El producto excluido de 18.000 del ejemplo de la spec. */
export const productoExcluido = (parcial: Partial<CargoDeCuenta> = {}) =>
  cargoDe({
    tipo: 'PRODUCTO',
    descripcion: 'Antipulgas',
    precioUnitario: '18000.00',
    categoriaImpuesto: 'EXCLUIDO',
    ...parcial,
  });

interface FacturaAlmacenada extends FacturaGuardada {
  clinicaId: string;
  consecutivo: number;
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
}
interface LineaAlmacenada extends LineaFactura {
  clinicaId: string;
  facturaId: string;
  anulada: boolean;
}
export interface NotaAlmacenada extends NuevaNotaCredito {
  notaCreditoId: string;
  emitidaEn: Date;
  facturaReemplazoId: string | null;
  cude: string | null;
  estadoDian: EstadoDian | null;
}

/** Cargos, facturas y líneas de todas las clínicas; cada acceso filtra por `clinicaId`. */
export class AlmacenFacturas {
  cargos: CargoAlmacenado[] = [];
  facturas: FacturaAlmacenada[] = [];
  lineas: LineaAlmacenada[] = [];
  notas: NotaAlmacenada[] = [];
  /** Cuántas veces se pidió bloquear cargos (para comprobar el orden y el filtro). */
  bloqueos: Array<{ clinicaId: string; ids: string[] }> = [];

  constructor(private readonly reloj: () => Date) {}

  guardar(): () => void {
    const cargos = this.cargos.map((c) => ({ ...c }));
    const facturas = this.facturas.map((f) => ({ ...f }));
    const lineas = this.lineas.map((l) => ({ ...l }));
    const notas = this.notas.map((n) => ({ ...n }));
    return () => {
      this.cargos = cargos;
      this.facturas = facturas;
      this.lineas = lineas;
      this.notas = notas;
    };
  }

  agregarCargo(clinicaId: string, cargo: CargoDeCuenta = cargoDe()): CargoDeCuenta {
    this.cargos.push({
      ...cargo,
      clinicaId,
      orden: this.cargos.length,
      facturaId: null,
      motivoDescarte: null,
      descartadoPor: null,
    });
    return cargo;
  }

  cargo(cargoId: string): CargoAlmacenado {
    return this.cargos.find((c) => c.cargoId === cargoId)!;
  }

  private visibles(clinicaId: string, ids: readonly string[]): CargoAlmacenado[] {
    return this.cargos
      .filter((c) => c.clinicaId === clinicaId && ids.includes(c.cargoId))
      .sort((a, b) => (a.cargoId < b.cargoId ? -1 : 1));
  }

  accesoCargos(): CargoFacturacionRepositoryPort {
    const publico = ({
      clinicaId: _c,
      orden: _o,
      facturaId: _f,
      motivoDescarte: _m,
      descartadoPor: _d,
      ...cargo
    }: CargoAlmacenado): CargoDeCuenta => cargo;
    const tutorDe = (c: CargoAlmacenado): TutorDeCuenta => ({
      tutorId: c.tutorId!,
      nombre: c.tutorNombre,
      tipoDocumento: c.tutorTipoDocumento,
      numeroDocumento: c.tutorNumeroDocumento,
    });
    return {
      bloquearPorIds: async (clinicaId, ids) => {
        this.bloqueos.push({ clinicaId, ids: [...ids] });
        return this.visibles(clinicaId, ids).map(publico);
      },
      marcarFacturados: async (clinicaId, ids, facturaId) => {
        const filas = this.visibles(clinicaId, ids).filter((c) => c.estado === 'PENDIENTE');
        for (const fila of filas) {
          fila.estado = 'FACTURADO';
          fila.facturaId = facturaId;
        }
        return filas.length;
      },
      bloquearUno: async (clinicaId, cargoId) => {
        const fila = this.visibles(clinicaId, [cargoId])[0];
        return fila ? publico(fila) : null;
      },
      descartar: async (clinicaId, cargoId, motivo, usuarioId) => {
        const fila = this.visibles(clinicaId, [cargoId])[0];
        if (!fila || fila.estado !== 'PENDIENTE') return false;
        fila.estado = 'DESCARTADO';
        fila.motivoDescarte = motivo;
        fila.descartadoPor = usuarioId;
        return true;
      },
      tutoresConPendientes: async (clinicaId, sedeId, q, paginacion: ParametrosPaginacion) => {
        const pendientes = this.cargos
          .filter(
            (c) =>
              c.clinicaId === clinicaId &&
              c.sedeId === sedeId &&
              c.estado === 'PENDIENTE' &&
              c.tutorId !== null,
          )
          .sort((a, b) => b.orden - a.orden);
        const recientes = new Map<string, TutorDeCuenta>();
        for (const cargo of pendientes) {
          if (!recientes.has(cargo.tutorId!)) recientes.set(cargo.tutorId!, tutorDe(cargo));
        }
        const clave = (valor: string | null) => (valor ?? '').toLowerCase();
        const tutores = [...recientes.values()]
          .filter(
            (t) =>
              q === undefined ||
              clave(t.nombre).includes(clave(q)) ||
              clave(t.numeroDocumento).includes(clave(q)),
          )
          .sort(
            (a, b) =>
              (a.nombre ?? '').localeCompare(b.nombre ?? '') || a.tutorId.localeCompare(b.tutorId),
          );
        const desde = calcularDesplazamiento(paginacion);
        return {
          items: tutores.slice(desde, desde + paginacion.tamanoPagina),
          total: tutores.length,
        };
      },
      pendientesDeTutores: async (clinicaId, sedeId, tutorIds) =>
        this.cargos
          .filter(
            (c) =>
              c.clinicaId === clinicaId &&
              c.sedeId === sedeId &&
              c.estado === 'PENDIENTE' &&
              c.tutorId !== null &&
              tutorIds.includes(c.tutorId),
          )
          .sort(
            (a, b) =>
              a.fechaServicio.getTime() - b.fechaServicio.getTime() ||
              a.cargoId.localeCompare(b.cargoId),
          )
          .map(publico),
      datosDelTutor: async (clinicaId, tutorId) => {
        const fila = this.cargos
          .filter((c) => c.clinicaId === clinicaId && c.tutorId === tutorId)
          .sort((a, b) => b.orden - a.orden)[0];
        return fila ? tutorDe(fila) : null;
      },
    };
  }

  accesoFacturas(): FacturaRepositoryPort {
    return {
      insertar: async (nueva: NuevaFactura) => {
        if (
          this.facturas.some((f) => f.clinicaId === nueva.clinicaId && f.numero === nueva.numero)
        ) {
          throw new Error('Número de factura repetido en la clínica.');
        }
        const facturaId = randomUUID();
        const emitidaEn = this.reloj();
        this.facturas.push({
          clinicaId: nueva.clinicaId,
          consecutivo: nueva.consecutivo,
          origen: nueva.origen,
          facturaId,
          sedeId: nueva.sedeId,
          numero: nueva.numero,
          emisor: nueva.emisor,
          adquiriente: nueva.adquiriente,
          emitidaEn,
          emitidaPor: nueva.emitidaPor,
          subtotal: nueva.subtotal,
          totalRecargos: nueva.totalRecargos,
          totalImpuestos: nueva.totalImpuestos,
          total: nueva.total,
          estado: 'EMITIDA' as EstadoFactura,
          estadoPago: 'PENDIENTE' as EstadoPago,
          saldo: nueva.total,
          cufe: null,
          estadoDian: null as EstadoDian | null,
          version: 1,
        });
        return { facturaId, emitidaEn };
      },
      buscarPorId: async (clinicaId, facturaId) => {
        const fila = this.facturas.find(
          (f) => f.clinicaId === clinicaId && f.facturaId === facturaId,
        );
        if (!fila) return null;
        const { clinicaId: _c, consecutivo: _n, ...factura } = fila;
        return factura;
      },
      estadoDian: async (clinicaId, facturaId) =>
        this.facturas.find((f) => f.clinicaId === clinicaId && f.facturaId === facturaId)
          ?.estadoDian ?? null,
      buscar: async (clinicaId, filtro, paginacion) => {
        const q = filtro.q?.toLowerCase();
        const filas = this.facturas
          .filter((f) => f.clinicaId === clinicaId)
          .filter(
            (f) =>
              q === undefined ||
              f.numero.toLowerCase() === q ||
              f.adquiriente.nombre.toLowerCase().includes(q) ||
              f.adquiriente.numeroDocumento.toLowerCase().includes(q),
          )
          .filter((f) => !filtro.desde || f.emitidaEn >= filtro.desde)
          .filter((f) => !filtro.hastaExclusivo || f.emitidaEn < filtro.hastaExclusivo)
          .filter((f) => !filtro.estado || f.estado === filtro.estado)
          .filter((f) => !filtro.estadoPago || f.estadoPago === filtro.estadoPago)
          .sort(
            (a, b) =>
              b.emitidaEn.getTime() - a.emitidaEn.getTime() || b.consecutivo - a.consecutivo,
          );
        const desde = calcularDesplazamiento(paginacion);
        return {
          items: filas.slice(desde, desde + paginacion.tamanoPagina).map((f) => ({
            facturaId: f.facturaId,
            numero: f.numero,
            emitidaEn: f.emitidaEn,
            adquirienteNombre: f.adquiriente.nombre,
            adquirienteNumeroDocumento: f.adquiriente.numeroDocumento,
            total: f.total,
            saldo: f.saldo,
            estado: f.estado,
            estadoPago: f.estadoPago,
            estadoDian: f.estadoDian,
          })),
          total: filas.length,
        };
      },
    };
  }

  accesoLineas(): FacturaLineaRepositoryPort {
    return {
      insertar: async (clinicaId, facturaId, lineas) => {
        for (const linea of lineas) {
          // Misma regla que el índice único parcial de `factura_linea`.
          if (
            this.lineas.some(
              (l) => l.clinicaId === clinicaId && l.cargoId === linea.cargoId && !l.anulada,
            )
          ) {
            throw new Error('El cargo ya está en una factura vigente.');
          }
          this.lineas.push({ ...linea, clinicaId, facturaId, anulada: false });
        }
      },
      listar: async (clinicaId, facturaId) =>
        this.lineas
          .filter((l) => l.clinicaId === clinicaId && l.facturaId === facturaId)
          .sort((a, b) => a.cargoId.localeCompare(b.cargoId))
          .map(({ clinicaId: _c, facturaId: _f, anulada: _a, ...linea }) => linea),
    };
  }
}

/**
 * Todo lo que la emisión toca, en memoria: datos fiscales, cargos, facturas y líneas, con una
 * transacción que revierte también la numeración si algo falla.
 */
export function datosEnMemoria(reloj: RelojPort = { ahora: relojFijo }) {
  const fiscal = datosFiscalesEnMemoria();
  const almacen = new AlmacenFacturas(() => reloj.ahora());
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(almacen);
  const numeraciones = new Map<string, Numeracion[]>();
  transaccion.registrar({
    guardar: () => {
      const copias = [...numeraciones.values()].flatMap((filas) =>
        filas.map((fila) => ({ fila, ultimoNumero: fila.ultimoNumero })),
      );
      return () => copias.forEach(({ fila, ultimoNumero }) => (fila.ultimoNumero = ultimoNumero));
    },
  });
  return {
    fiscal,
    almacen,
    transaccion,
    /** Emisor, numeración FE y tarifas de la clínica. */
    configurarClinica: async (
      clinicaId: string,
      extra: { electronica?: boolean; notaCredito?: boolean } = {},
    ) => {
      const cambio = { clinicaId, usuarioId: USUARIO_1 };
      await fiscal.accesoEmisor.crear(
        cambio,
        { ...EMISOR, facturacionElectronicaActiva: extra.electronica ?? false },
        tx,
      );
      // Antes que la de facturas: `listar` devuelve primero la más reciente.
      if (extra.notaCredito) {
        await fiscal.accesoNumeracion.crear(cambio, NOTA_CREDITO_PRUEBA, tx);
      }
      await fiscal.accesoNumeracion.crear(
        cambio,
        { ...FACTURA, ...(extra.electronica ? { claveTecnica: 'clave-de-prueba' } : {}) },
        tx,
      );
      numeraciones.set(clinicaId, await fiscal.accesoNumeracion.listar(clinicaId));
    },
  };
}

export interface OpcionesAppFacturas {
  proveedor?: ProveedorFacturaElectronica;
  correo?: CorreoFactura;
  reloj?: RelojPort;
  pacientes: PacientesPort;
  farmacia?: FarmaciaPort;
  /** Con una URL, la aplicación usa PostgreSQL real; sin ella, todo en memoria. */
  databaseUrl?: string;
  estancias?: EstanciasLiquidadasPort;
  efectos?: EfectoEmisionDocumento[];
}

export async function prepararAppFacturas(opciones: OpcionesAppFacturas) {
  const { pacientes, databaseUrl } = opciones;
  const reloj = opciones.reloj ?? { ahora: relojFijo };
  const envOriginal = process.env;
  const par = generarParRsa();
  process.env = {
    ...envOriginal,
    DATABASE_URL: databaseUrl ?? 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    VERIFICAR_FILTRO_CLINICA: databaseUrl ? 'true' : 'false',
    ...Object.fromEntries(
      MODULO.clientesRest.map((cliente) => [
        `${cliente.prefijoEnv}_BASE_URL`,
        'http://localhost:9',
      ]),
    ),
  };
  delete process.env.PLATAFORMA_JWKS_URL;
  const { fiscal, almacen, transaccion, configurarClinica } = datosEnMemoria(reloj);
  const transmisiones = transmisionesEnMemoria(almacen, fiscal, reloj);
  transaccion.registrar(transmisiones);
  const ventas = ventasEnMemoria(almacen, transaccion, () => reloj.ahora());
  const pagos = pagosEnMemoria(almacen, ventas.caja.acceso, transaccion, () => reloj.ahora());
  const notas = notasEnMemoria(almacen, pagos.filas);
  try {
    const { AppModule } = await import('../../src/app.module');
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RELOJ_PORT)
      .useValue(reloj)
      .overrideProvider(PACIENTES_PORT)
      .useValue(pacientes);
    if (opciones.proveedor) builder.overrideProvider(PROVEEDOR_FE).useValue(opciones.proveedor);
    if (opciones.correo) builder.overrideProvider(CORREO_FACTURA).useValue(opciones.correo);
    if (!databaseUrl)
      builder.overrideProvider(TRANSMISION_REPOSITORY).useValue(transmisiones.acceso);
    if (opciones.farmacia) {
      builder.overrideProvider(FARMACIA_PORT).useValue(opciones.farmacia);
      if (!databaseUrl)
        builder
          .overrideProvider(SESION_CAJA_REPOSITORY)
          .useValue(ventas.caja.acceso)
          .overrideProvider(VENTA_MOSTRADOR_REPOSITORY)
          .useValue(ventas.acceso)
          .overrideProvider(OUTBOX_PORT)
          .useValue(ventas.outbox);
    }
    if (opciones.estancias) {
      builder.overrideProvider(ESTANCIAS_LIQUIDADAS_PORT).useValue(opciones.estancias);
    }
    if (opciones.efectos) {
      builder.overrideProvider(EFECTOS_EMISION_DOCUMENTO).useValue(opciones.efectos);
    }
    if (!databaseUrl) {
      const eventos = new EventosProcesadosMemoria();
      transaccion.registrar(eventos);
      let altas = new Set<string>();
      transaccion.registrar({
        guardar() {
          const copia = new Set(altas);
          return () => {
            altas = copia;
          };
        },
      });
      const estancias = {
        async insertar({ clinicaId, hospitalizacionId }: EstanciaLiquidada) {
          const clave = clinicaId + '/' + hospitalizacionId;
          if (altas.has(clave)) return false;
          altas.add(clave);
          return true;
        },
        async liquidada(clinicaId: string, hospitalizacionId: string) {
          return altas.has(clinicaId + '/' + hospitalizacionId);
        },
      };
      if (!opciones.estancias)
        builder.overrideProvider(ESTANCIAS_LIQUIDADAS_PORT).useValue(estancias);
      builder
        .overrideProvider(EVENTO_PROCESADO_PORT)
        .useValue(eventos)
        .overrideProvider(ESTANCIA_REPOSITORY)
        .useValue(estancias)
        .overrideProvider(CARGO_REPOSITORY)
        .useValue({
          async insertar(filas: readonly (Cargo | CargoEstancia)[]) {
            for (const fila of filas) almacen.agregarCargo(fila.clinicaId, cargoDe(fila));
          },
        });
      builder
        .overrideProvider(SESION_CAJA_REPOSITORY)
        .useValue(ventas.caja.acceso)
        .overrideProvider(PAGO_REPOSITORY)
        .useValue(pagos.acceso)
        .overrideProvider(PAGOS_DE_SESION_PORT)
        .useValue(pagos.sesiones)
        .overrideProvider(PrismaService)
        .useValue({})
        .overrideProvider(TRANSACCION_PORT)
        .useValue(transaccion)
        .overrideProvider(CONFIGURACION_FISCAL_REPOSITORY)
        .useValue(fiscal.accesoEmisor)
        .overrideProvider(TARIFA_IMPUESTO_REPOSITORY)
        .useValue(fiscal.accesoTarifa)
        .overrideProvider(RESOLUCION_NUMERACION_REPOSITORY)
        .useValue(fiscal.accesoNumeracion)
        .overrideProvider(CARGO_FACTURACION_REPOSITORY)
        .useValue(almacen.accesoCargos())
        .overrideProvider(FACTURA_REPOSITORY)
        .useValue(almacen.accesoFacturas())
        .overrideProvider(FACTURA_LINEA_REPOSITORY)
        .useValue(almacen.accesoLineas())
        .overrideProvider(NOTA_CREDITO_REPOSITORY)
        .useValue(notas);
    }
    const modulo = await builder.compile();
    const app = modulo.createNestApplication<NestExpressApplication>();
    return {
      app,
      almacen,
      fiscal,
      configurarClinica,
      transmisiones,
      ventas,
      pagos,
      notas,
      iniciar: async () => {
        configurarAplicacion(app);
        configurarSwagger(app, MODULO.titulo, '0.1.0');
        await app.listen(0, '127.0.0.1');
      },
      token: (
        clinicaId = CLINICA_A,
        rol = 'CAJERO',
        sedes: string[] = [SEDE_1],
        usuarioId = USUARIO_1,
        zonaHoraria = 'America/Bogota',
      ) =>
        `Bearer ${firmarToken(
          par,
          claimsBase({ clinicaId, roles: [rol], sub: usuarioId, sedes, zonaHoraria }),
        )}`,
      cerrar: async () => {
        try {
          await app.close();
        } finally {
          process.env = envOriginal;
        }
      },
    };
  } catch (error) {
    process.env = envOriginal;
    throw error;
  }
}
