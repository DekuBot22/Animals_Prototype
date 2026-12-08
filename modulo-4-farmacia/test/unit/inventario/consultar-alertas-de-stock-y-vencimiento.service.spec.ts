// Feature M4-011
// Dominio y caso de uso de «Consultar alertas de stock y vencimiento» con el acceso a datos en memoria y
// reloj fijo (2026-12-04 10:30 en Bogotá; nunca la hora real): los cuatro escenarios de la spec, los
// límites de cada tipo, el producto archivado, el aislamiento por clínica y sede, los días de aviso por
// clínica con su versión, y que las alertas no se guardan (se recalculan en cada consulta).
import { ConsultarAlertasDeStockYVencimientoService } from '../../../src/application/services/inventario/consultar-alertas-de-stock-y-vencimiento.service';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import { StockMinimo } from '../../../src/domain/model/catalogo/stock-minimo';
import { sumarDias } from '../../../src/domain/model/inventario/alerta';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { AlertasMemoria, ConfiguracionAlertasMemoria } from '../../support/alertas-memoria';
import { AlmacenInventario } from '../../support/inventario-memoria';
import { AlmacenProductos } from '../../support/productos-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z'); // 10:30 del 4 de diciembre en Bogotá
const HOY = '2026-12-04';
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const AMOXICILINA = 'e0000000-0000-4000-8000-000000000001';
const GASAS = 'e0000000-0000-4000-8000-000000000002';
const DE_B = 'e0000000-0000-4000-8000-000000000009';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: 'd0000000-0000-4000-8000-000000000001',
  clinicaId: CLINICA_A,
  nombre: 'Ana',
  roles: ['AUX_FARMACIA'],
  sedes: [SEDE_A, SEDE_B],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

let contador = 0;

function montar(ahora: Date = AHORA) {
  const productos = new AlmacenProductos();
  const inventario = new AlmacenInventario();
  const alertas = new AlertasMemoria(productos, inventario);
  const configuraciones = new ConfiguracionAlertasMemoria();
  const servicio = new ConsultarAlertasDeStockYVencimientoService(alertas, configuraciones, {
    ahora: () => ahora,
  });
  const producto = (id: string, nombre: string, clinicaId = CLINICA_A, categoria = 'MEDICAMENTO') =>
    productos.productos.set(
      id,
      Producto.crear(
        {
          id,
          clinicaId,
          codigo: `P-${id.slice(-3)}`,
          nombre,
          presentacion: 'Caja',
          categoria,
          unidad: categoria === 'INSUMO' ? 'UNIDAD' : 'TABLETA',
          facturableEnAtencion: true,
          precioBase: '1500',
          categoriaImpuesto: 'GENERAL',
        },
        AHORA,
      ),
    );
  const minimo = (productoId: string, sedeId: string, valor: string) => {
    const lista = productos.minimos.get(productoId) ?? new Map();
    lista.set(sedeId, StockMinimo.desdeGuardado(sedeId, valor));
    productos.minimos.set(productoId, lista);
  };
  const lote = (
    productoId: string,
    codigoLote: string,
    vence: string | null,
    cantidad: string,
    sedeId = SEDE_A,
    clinicaId = CLINICA_A,
  ) =>
    inventario.sembrarLote({
      id: `aa000000-0000-4000-8000-${String(++contador).padStart(12, '0')}`,
      clinicaId,
      sedeId,
      productoId,
      codigoLote,
      fechaVencimiento: vence,
      cantidadDisponible: cantidad,
    });
  producto(AMOXICILINA, 'Amoxicilina 250 mg');
  producto(GASAS, 'Gasas estériles', CLINICA_A, 'INSUMO');
  return { servicio, productos, inventario, alertas, configuraciones, producto, minimo, lote };
}

const tiposDe = (r: { items: Array<{ tipo: string }> }) => r.items.map((a) => a.tipo);

describe('escenarios de la spec (US1)', () => {
  it('«Bajo mínimo»: amoxicilina con mínimo 50 y existencia disponible 30 → «Stock bajo» con 30 de 50', async () => {
    const t = montar();
    t.minimo(AMOXICILINA, SEDE_A, '50');
    t.lote(AMOXICILINA, 'AMX1', '2027-06-30', '30.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items).toEqual([
      {
        tipo: 'STOCK_BAJO',
        producto: {
          productoId: AMOXICILINA,
          codigo: 'P-001',
          nombre: 'Amoxicilina 250 mg',
          unidad: 'TABLETA',
        },
        cantidad: '30.00',
        stockMinimo: '50.00',
      },
    ]);
  });

  it('«Negativo»: el lote técnico en −2 → «Existencia negativa»', async () => {
    const t = montar();
    const tecnico = t.lote(GASAS, 'SIN-LOTE', null, '-2.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items).toEqual([
      {
        tipo: 'EXISTENCIA_NEGATIVA',
        producto: expect.objectContaining({ productoId: GASAS }),
        lote: { loteId: tecnico.id, codigoLote: 'SIN-LOTE' },
        cantidad: '-2.00',
      },
    ]);
  });

  it('«Por vencer»: un lote que vence en 40 días con aviso a 60 (por defecto) → «Por vencer» con 40 días', async () => {
    const t = montar();
    t.lote(AMOXICILINA, 'AMX0125', '2027-01-13', '12.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items).toEqual([
      expect.objectContaining({
        tipo: 'POR_VENCER',
        cantidad: '12.00',
        fechaVencimiento: '2027-01-13',
        diasParaVencer: 40,
        lote: expect.objectContaining({ codigoLote: 'AMX0125' }),
      }),
    ]);
  });

  it('«Vencido»: un lote vencido con 5 unidades → «Vencido» con el lote para darlo de baja', async () => {
    const t = montar();
    const vencido = t.lote(AMOXICILINA, 'AMX0825', '2026-11-01', '5.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items).toEqual([
      expect.objectContaining({
        tipo: 'VENCIDO',
        cantidad: '5.00',
        fechaVencimiento: '2026-11-01',
        lote: { loteId: vencido.id, codigoLote: 'AMX0825' },
      }),
    ]);
    expect(r.items[0].diasParaVencer).toBeUndefined();
  });
});

describe('límites de cada tipo con el caso de uso', () => {
  it('por vencer: vence hoy (0 días) y exactamente en 60 días entran; en 61, no; el de ayer es vencido', async () => {
    const t = montar();
    t.lote(AMOXICILINA, 'HOY', HOY, '1.00');
    t.lote(AMOXICILINA, 'N60', sumarDias(HOY, 60), '1.00');
    t.lote(AMOXICILINA, 'N61', sumarDias(HOY, 61), '1.00');
    t.lote(AMOXICILINA, 'AYER', '2026-12-03', '1.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items.map((a) => `${a.tipo}:${a.lote?.codigoLote}:${a.diasParaVencer}`)).toEqual([
      'POR_VENCER:HOY:0',
      'POR_VENCER:N60:60',
      'VENCIDO:AYER:undefined',
    ]);
  });

  it('existencia 0: ni por vencer ni vencido ni negativo; el negativo −0,01 sí', async () => {
    const t = montar();
    t.lote(AMOXICILINA, 'CERO-V', '2026-11-01', '0.00');
    t.lote(AMOXICILINA, 'CERO-P', sumarDias(HOY, 5), '0.00');
    expect((await t.servicio.listar(actor(), SEDE_A, {})).items).toEqual([]);
    t.lote(AMOXICILINA, 'CASI', '2027-12-31', '-0.01');
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual(['EXISTENCIA_NEGATIVA']);
  });

  it('producto archivado: no hay «Stock bajo» (decisión 3), pero sus lotes con existencia negativa o por vencer siguen alertando', async () => {
    const t = montar();
    t.minimo(AMOXICILINA, SEDE_A, '50');
    t.lote(AMOXICILINA, 'AMX1', sumarDias(HOY, 10), '3.00');
    const antes = tiposDe(await t.servicio.listar(actor(), SEDE_A, {}));
    expect(antes).toEqual(['STOCK_BAJO', 'POR_VENCER']);
    const amox = t.productos.productos.get(AMOXICILINA) as Producto;
    t.productos.productos.set(AMOXICILINA, amox.archivar(AHORA));
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual(['POR_VENCER']);
  });

  it('stock bajo: mínimo 0 (o sin definir) no alerta; en el mínimo exacto no alerta; sin lotes (existencia 0) sí', async () => {
    const t = montar();
    t.minimo(GASAS, SEDE_A, '0');
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual([]);
    t.minimo(AMOXICILINA, SEDE_A, '10');
    expect((await t.servicio.listar(actor(), SEDE_A, {})).items[0]).toMatchObject({
      tipo: 'STOCK_BAJO',
      cantidad: '0.00',
      stockMinimo: '10.00',
    });
    t.lote(AMOXICILINA, 'AMX1', '2027-06-30', '10.00');
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual([]);
  });

  it('stock bajo usa la existencia DISPONIBLE: los vencidos no suman y el técnico negativo resta; el vencido se alerta aparte', async () => {
    const t = montar();
    t.minimo(AMOXICILINA, SEDE_A, '50');
    t.lote(AMOXICILINA, 'VIGENTE', '2027-06-30', '40.00');
    t.lote(AMOXICILINA, 'VIEJO', '2026-12-03', '20.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items.map((a) => `${a.tipo}:${a.cantidad}`)).toEqual([
      'STOCK_BAJO:40.00',
      'VENCIDO:20.00',
    ]);
  });

  it('un lote vencido que además alcanza la existencia mínima no cuenta para el mínimo pero sigue siendo vencido', async () => {
    const t = montar();
    t.minimo(AMOXICILINA, SEDE_A, '10');
    t.lote(AMOXICILINA, 'VIEJO', '2026-10-01', '500.00');
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual([
      'STOCK_BAJO',
      'VENCIDO',
    ]);
  });

  it('stock bajo: el dominio descarta un candidato cuya existencia iguala el mínimo', async () => {
    const t = montar();
    const loteVigente = t.lote(AMOXICILINA, 'HOY', HOY, '10.00');
    const consulta = jest.spyOn(t.alertas, 'candidatosStockBajo').mockResolvedValue([
      {
        productoId: AMOXICILINA,
        codigo: 'P-001',
        nombre: 'Amoxicilina 250 mg',
        unidad: 'TABLETA',
        stockMinimo: '10.00',
        lotes: [loteVigente],
      },
    ]);
    expect(await t.servicio.listar(actor(), SEDE_A, { tipo: 'STOCK_BAJO' })).toEqual({ items: [] });
    expect(consulta).toHaveBeenCalledWith(CLINICA_A, SEDE_A, HOY);
  });
});

describe('orden, filtro por tipo y resumen', () => {
  async function conUnaDeCada() {
    const t = montar();
    t.minimo(AMOXICILINA, SEDE_A, '50');
    t.lote(AMOXICILINA, 'AMX1', '2027-06-30', '30.00');
    t.lote(GASAS, 'SIN-LOTE', null, '-2.00');
    t.lote(AMOXICILINA, 'AMX2', '2027-01-13', '4.00');
    t.lote(AMOXICILINA, 'AMX0', '2026-11-01', '5.00');
    return t;
  }

  it('lista por tipo (stock bajo, negativa, por vencer, vencido)', async () => {
    const t = await conUnaDeCada();
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual([
      'STOCK_BAJO',
      'EXISTENCIA_NEGATIVA',
      'POR_VENCER',
      'VENCIDO',
    ]);
  });

  it('el filtro tipo devuelve solo ese tipo y solo consulta lo que necesita', async () => {
    const t = await conUnaDeCada();
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, { tipo: 'VENCIDO' }))).toEqual([
      'VENCIDO',
    ]);
    expect(t.alertas.consultas).toEqual({ candidatosStockBajo: 0, lotesConAlerta: 1 });
    await t.servicio.listar(actor(), SEDE_A, { tipo: 'STOCK_BAJO' });
    expect(t.alertas.consultas).toEqual({ candidatosStockBajo: 1, lotesConAlerta: 1 });
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, { tipo: '' }))).toHaveLength(4);
  });

  it('un tipo que no existe es DATOS_INVALIDOS con el detalle', async () => {
    const t = montar();
    for (const tipo of ['stock_bajo', 'OTRO', 7, {}]) {
      await expect(t.servicio.listar(actor(), SEDE_A, { tipo })).rejects.toMatchObject({
        codigo: 'DATOS_INVALIDOS',
        detalles: [
          {
            campo: 'tipo',
            problema: 'Debe ser uno de: STOCK_BAJO, EXISTENCIA_NEGATIVA, POR_VENCER, VENCIDO',
          },
        ],
      });
    }
  });

  it('FR-002: el resumen trae los cuatro conteos y coincide con la lista', async () => {
    const t = await conUnaDeCada();
    t.lote(AMOXICILINA, 'AMX3', '2027-01-20', '1.00');
    expect(await t.servicio.resumen(actor(), SEDE_A)).toEqual({
      STOCK_BAJO: 1,
      EXISTENCIA_NEGATIVA: 1,
      POR_VENCER: 2,
      VENCIDO: 1,
    });
    expect(await montar().servicio.resumen(actor(), SEDE_A)).toEqual({
      STOCK_BAJO: 0,
      EXISTENCIA_NEGATIVA: 0,
      POR_VENCER: 0,
      VENCIDO: 0,
    });
  });

  it('las alertas no se guardan: al corregir la causa desaparecen solas en la consulta siguiente', async () => {
    const t = montar();
    t.minimo(AMOXICILINA, SEDE_A, '50');
    const bajo = t.lote(AMOXICILINA, 'AMX1', '2027-06-30', '30.00');
    const negativo = t.lote(GASAS, 'SIN-LOTE', null, '-2.00');
    expect(await t.servicio.resumen(actor(), SEDE_A)).toMatchObject({
      STOCK_BAJO: 1,
      EXISTENCIA_NEGATIVA: 1,
    });
    t.inventario.lotes.set(bajo.id, Object.assign(bajo, { cantidadDisponible: '80.00' }));
    t.inventario.lotes.set(negativo.id, Object.assign(negativo, { cantidadDisponible: '0.00' }));
    expect(await t.servicio.resumen(actor(), SEDE_A)).toEqual({
      STOCK_BAJO: 0,
      EXISTENCIA_NEGATIVA: 0,
      POR_VENCER: 0,
      VENCIDO: 0,
    });
  });
});

describe('BR-001: «hoy» es el día local de la clínica con el reloj inyectado', () => {
  it('a las 21:00 en Bogotá ya es 5 de diciembre en UTC: el lote que vence el 4 sigue siendo por vencer (0 días)', async () => {
    const tarde = new Date('2026-12-05T02:00:00.000Z'); // 21:00 del 4 de diciembre en Bogotá
    const t = montar(tarde);
    t.lote(AMOXICILINA, 'HOY', HOY, '1.00');
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items[0]).toMatchObject({ tipo: 'POR_VENCER', diasParaVencer: 0 });
  });

  it('con otra zona horaria el mismo instante es otro día: en Tokio ya es el 5 y el lote del 4 está vencido', async () => {
    const t = montar(new Date('2026-12-04T15:30:00.000Z')); // 5 de diciembre 00:30 en Tokio
    t.lote(AMOXICILINA, 'L4', HOY, '1.00');
    const r = await t.servicio.listar(actor({ zonaHoraria: 'Asia/Tokyo' }), SEDE_A, {});
    expect(r.items[0].tipo).toBe('VENCIDO');
  });
});

describe('aislamiento y permisos', () => {
  it('solo la sede pedida: lo de otra sede de la misma clínica no aparece', async () => {
    const t = montar();
    t.lote(AMOXICILINA, 'EN-B', '2026-11-01', '5.00', SEDE_B);
    t.lote(GASAS, 'SIN-LOTE', null, '-1.00', SEDE_B);
    expect((await t.servicio.listar(actor(), SEDE_A, {})).items).toEqual([]);
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_B, {}))).toEqual([
      'EXISTENCIA_NEGATIVA',
      'VENCIDO',
    ]);
  });

  it('solo la clínica del token: lotes, productos y mínimos de otra clínica no aparecen', async () => {
    const t = montar();
    t.producto(DE_B, 'Producto de B', CLINICA_B);
    t.minimo(DE_B, SEDE_A, '100');
    t.lote(DE_B, 'B1', '2026-11-01', '5.00', SEDE_A, CLINICA_B);
    t.lote(DE_B, 'SIN-LOTE', null, '-9.00', SEDE_A, CLINICA_B);
    expect((await t.servicio.listar(actor(), SEDE_A, {})).items).toEqual([]);
    expect(tiposDe(await t.servicio.listar(actor({ clinicaId: CLINICA_B }), SEDE_A, {}))).toEqual([
      'STOCK_BAJO',
      'EXISTENCIA_NEGATIVA',
      'VENCIDO',
    ]);
  });

  it('la sede debe ser una de las del actor (SEDE_NO_PERMITIDA) y la clínica sale del token (PROHIBIDO sin ella)', async () => {
    const t = montar();
    await expect(t.servicio.listar(actor({ sedes: [SEDE_B] }), SEDE_A, {})).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
    await expect(t.servicio.resumen(actor({ sedes: [] }), SEDE_A)).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
    await expect(t.servicio.listar(actor({ clinicaId: null }), SEDE_A, {})).rejects.toBeInstanceOf(
      ProhibidoError,
    );
    await expect(
      t.servicio.obtenerConfiguracion(actor({ clinicaId: null })),
    ).rejects.toBeInstanceOf(ProhibidoError);
  });
});

describe('días de aviso por clínica (US2, FR-003)', () => {
  it('sin configuración rige 60 con versión 0', async () => {
    const t = montar();
    expect(await t.servicio.obtenerConfiguracion(actor())).toEqual({
      diasAvisoVencimiento: 60,
      version: 0,
    });
  });

  it('escenario «Días»: de 60 a 90, los lotes que vencen en 61 a 90 días pasan a «Por vencer»', async () => {
    const t = montar();
    t.lote(AMOXICILINA, 'N61', sumarDias(HOY, 61), '1.00');
    t.lote(AMOXICILINA, 'N75', sumarDias(HOY, 75), '1.00');
    t.lote(AMOXICILINA, 'N90', sumarDias(HOY, 90), '1.00');
    t.lote(AMOXICILINA, 'N91', sumarDias(HOY, 91), '1.00');
    expect((await t.servicio.listar(actor(), SEDE_A, {})).items).toEqual([]);

    const guardada = await t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 90 });
    expect(guardada).toEqual({ diasAvisoVencimiento: 90, version: 1 });
    const r = await t.servicio.listar(actor(), SEDE_A, {});
    expect(r.items.map((a) => `${a.lote?.codigoLote}:${a.diasParaVencer}`)).toEqual([
      'N61:61',
      'N75:75',
      'N90:90',
    ]);
    expect((await t.servicio.resumen(actor(), SEDE_A)).POR_VENCER).toBe(3);
  });

  it('bajar los días también se aplica: a 30, el lote que vence en 40 días deja de ser por vencer', async () => {
    const t = montar();
    t.lote(AMOXICILINA, 'N40', sumarDias(HOY, 40), '1.00');
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual(['POR_VENCER']);
    await t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 30 });
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual([]);
  });

  it('la configuración es de la clínica: no cambia las alertas de otra clínica', async () => {
    const t = montar();
    t.producto(DE_B, 'Producto de B', CLINICA_B);
    t.lote(AMOXICILINA, 'N75', sumarDias(HOY, 75), '1.00');
    t.lote(DE_B, 'B75', sumarDias(HOY, 75), '1.00', SEDE_A, CLINICA_B);
    await t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 90 });
    expect(tiposDe(await t.servicio.listar(actor(), SEDE_A, {}))).toEqual(['POR_VENCER']);
    expect(tiposDe(await t.servicio.listar(actor({ clinicaId: CLINICA_B }), SEDE_A, {}))).toEqual(
      [],
    );
    expect(await t.servicio.obtenerConfiguracion(actor({ clinicaId: CLINICA_B }))).toEqual({
      diasAvisoVencimiento: 60,
      version: 0,
    });
  });

  it('valida 1 a 365: fuera de rango es DATOS_INVALIDOS y no guarda nada', async () => {
    const t = montar();
    for (const dias of [0, 366, 1.5, '90', null, undefined]) {
      await expect(
        t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: dias }),
      ).rejects.toBeInstanceOf(DatosInvalidosError);
    }
    expect(t.configuraciones.filas.size).toBe(0);
    for (const dias of [1, 365]) {
      await t.servicio.cambiarConfiguracion(actor(), {
        diasAvisoVencimiento: dias,
        version: t.configuraciones.filas.size === 0 ? undefined : 1,
      });
    }
  });

  it('versión: con configuración guardada exige la versión leída; una vieja es VERSION_EN_CONFLICTO y sube de uno en uno', async () => {
    const t = montar();
    await t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 90, version: 0 });
    // Falta la versión.
    await expect(
      t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 30 }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS', detalles: [{ campo: 'version' }] });
    // Versión vieja (otra persona ya cambió).
    await expect(
      t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 30, version: 0 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    expect(
      await t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 30, version: 1 }),
    ).toEqual({ diasAvisoVencimiento: 30, version: 2 });
    expect(await t.servicio.obtenerConfiguracion(actor())).toEqual({
      diasAvisoVencimiento: 30,
      version: 2,
    });
  });

  it('sin configuración, una versión distinta de 0 es conflicto; y si otra petición creó la fila antes, también', async () => {
    const t = montar();
    await expect(
      t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 30, version: 3 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    // Carrera: la lectura no ve la fila pero la creación la encuentra.
    jest.spyOn(t.configuraciones, 'crear').mockResolvedValueOnce(false);
    await expect(
      t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 30 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    // Carrera al actualizar: la sentencia con la versión no toca ninguna fila.
    await t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 45 });
    jest.spyOn(t.configuraciones, 'actualizar').mockResolvedValueOnce(false);
    await expect(
      t.servicio.cambiarConfiguracion(actor(), { diasAvisoVencimiento: 50, version: 1 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
  });
});
