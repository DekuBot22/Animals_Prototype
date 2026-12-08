// Feature M4-003
// Feature M4-012
// Caso de uso «Registrar entrada de mercancía» con el acceso a datos en memoria y reloj fijo.
import { RegistrarEntradaDeMercanciaService } from '../../../src/application/services/inventario/registrar-entrada-de-mercancia.service';
import { CantidadInvalidaError } from '../../../src/domain/errors/cantidad-invalida.error';
import { EntradaNoEncontradaError } from '../../../src/domain/errors/entrada-no-encontrada.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { LoteConOtroVencimientoError } from '../../../src/domain/errors/lote-con-otro-vencimiento.error';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { LoteObligatorioError } from '../../../src/domain/errors/lote-obligatorio.error';
import { LoteVencidoError } from '../../../src/domain/errors/lote-vencido.error';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { ProveedorInactivoError } from '../../../src/domain/errors/proveedor-inactivo.error';
import { ProveedorNoEncontradoError } from '../../../src/domain/errors/proveedor-no-encontrado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import { Proveedor } from '../../../src/domain/model/catalogo/proveedor';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { TransaccionMemoria } from '../../support/dobles';
import {
  AlmacenInventario,
  EntradaItemsMemoria,
  EntradasMercanciaMemoria,
  LotesMemoria,
  MovimientosInventarioMemoria,
} from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';
import { AlmacenProveedores, ProveedoresMemoria } from '../../support/proveedores-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z'); // 10:30 en Bogotá
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const USUARIO = 'd0000000-0000-4000-8000-000000000001';
const PROVEEDOR = 'f1111111-1111-4111-8111-111111111111';
const AMOXICILINA = 'e0000000-0000-4000-8000-000000000001';
const VACUNA = 'e0000000-0000-4000-8000-000000000002';
const GASAS = 'e0000000-0000-4000-8000-000000000003';
const LOTE_AMX = 'aa000000-0000-4000-8000-000000000001';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: USUARIO,
  clinicaId: CLINICA_A,
  nombre: 'Ana',
  roles: ['AUX_FARMACIA'],
  sedes: [SEDE_A],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

const producto = (id: string, categoria: string, unidad: string, clinicaId = CLINICA_A) =>
  Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-3)}`,
      nombre: `Producto ${id.slice(-3)}`,
      presentacion: 'Caja',
      categoria,
      unidad,
      facturableEnAtencion: true,
      precioBase: '1000',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

const item = (cambios: Record<string, unknown> = {}) => ({
  productoId: AMOXICILINA,
  codigoLote: 'AMX0925',
  fechaVencimiento: '2027-09-30',
  cantidad: '100',
  costoUnitario: '850.00',
  ...cambios,
});
const entrada = (items: unknown[] = [item()], cambios: Record<string, unknown> = {}) => ({
  proveedorId: PROVEEDOR,
  documentoProveedor: 'FV-10234',
  items,
  ...cambios,
});

function crear(ahora: Date = AHORA) {
  const proveedores = new AlmacenProveedores();
  const productos = new AlmacenProductos();
  const inv = new AlmacenInventario();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(inv);
  let n = 0;
  const ids = { nuevoId: () => `99000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
  const lotes = new LotesMemoria(inv);
  const movimientos = new MovimientosInventarioMemoria(inv);
  const items = new EntradaItemsMemoria(inv);
  const servicio = new RegistrarEntradaDeMercanciaService(
    new ProveedoresMemoria(proveedores),
    new ProductosMemoria(productos),
    lotes,
    movimientos,
    new EntradasMercanciaMemoria(inv),
    items,
    ids,
    { ahora: () => ahora },
    transaccion,
  );
  const proveedor = Proveedor.crear(
    {
      id: PROVEEDOR,
      clinicaId: CLINICA_A,
      nit: '800197268',
      digitoVerificacion: '4',
      razonSocial: 'Droguería Veterinaria S.A.S.',
    },
    AHORA,
  );
  proveedores.proveedores.set(PROVEEDOR, proveedor);
  for (const p of [
    producto(AMOXICILINA, 'MEDICAMENTO', 'TABLETA'),
    producto(VACUNA, 'VACUNA', 'DOSIS'),
    producto(GASAS, 'INSUMO', 'UNIDAD'),
  ]) {
    productos.productos.set(p.id, p);
  }
  const sembrarAmx = (cantidad: string, vence = '2027-09-30') =>
    inv.sembrarLote({
      id: LOTE_AMX,
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
      codigoLote: 'AMX0925',
      fechaVencimiento: vence,
      cantidadDisponible: cantidad,
    });
  return {
    servicio,
    proveedores,
    productos,
    inv,
    transaccion,
    proveedor,
    sembrarAmx,
    lotes,
    movimientos,
    items,
  };
}

describe('RegistrarEntradaDeMercanciaService.registrar', () => {
  it('asegura todos los lotes y luego toma los candados en orden de producto y código de lote', async () => {
    const { servicio, inv, lotes, movimientos, items } = crear();
    const asegurar = jest.spyOn(lotes, 'asegurar');
    const mover = jest.spyOn(movimientos, 'mover');
    const crearItem = jest.spyOn(items, 'crear');

    const resultado = await servicio.registrar(
      actor(),
      SEDE_A,
      entrada([
        item({ productoId: VACUNA, codigoLote: 'A-00' }),
        item({ codigoLote: 'Z-01' }),
        item({ productoId: AMOXICILINA.toUpperCase(), codigoLote: 'A-01' }),
      ]),
    );

    const ordenEsperado = [
      [AMOXICILINA, 'A-01'],
      [AMOXICILINA, 'Z-01'],
      [VACUNA, 'A-00'],
    ];
    expect(asegurar.mock.calls.map(([lote]) => [lote.productoId, lote.codigoLote])).toEqual(
      ordenEsperado,
    );
    expect(
      mover.mock.calls.map(([, , productoId, loteId]) => [
        productoId,
        inv.lotes.get(loteId)?.codigoLote,
      ]),
    ).toEqual(ordenEsperado);
    expect(
      Math.max(...asegurar.mock.invocationCallOrder, ...crearItem.mock.invocationCallOrder),
    ).toBeLessThan(mover.mock.invocationCallOrder[0]);
    expect(resultado.lotes.map(({ loteId }) => inv.lotes.get(loteId)?.codigoLote)).toEqual([
      'A-00',
      'Z-01',
      'A-01',
    ]);
    expect(
      inv.items.map(({ orden, loteId }) => [orden, inv.lotes.get(loteId)?.codigoLote]),
    ).toEqual([
      [1, 'A-00'],
      [2, 'Z-01'],
      [3, 'A-01'],
    ]);
  });

  it('Entrada: 100 tabletas del lote AMX0925 → el lote queda con 100 y el kardex trae la ENTRADA con su costo', async () => {
    const { servicio, inv } = crear();
    const r = await servicio.registrar(actor(), SEDE_A, entrada());
    expect(r.lotes).toEqual([
      { productoId: AMOXICILINA, loteId: expect.any(String), cantidadDisponible: '100.00' },
    ]);
    expect(inv.lote(CLINICA_A, SEDE_A, AMOXICILINA, 'AMX0925')).toMatchObject({
      cantidadDisponible: '100.00',
      fechaVencimiento: '2027-09-30',
      esTecnico: false,
    });
    expect(inv.movimientos).toHaveLength(1);
    expect(inv.movimientos[0]).toMatchObject({
      tipo: 'ENTRADA',
      origenTipo: 'ENTRADA',
      origenId: r.entradaId,
      cantidad: '100.00',
      saldoLote: '100.00',
      costoUnitario: '850.00',
      referencia: 'Entrada FV-10234',
      ocurridoEn: AHORA,
      registradoPor: USUARIO,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
    });
    // La línea del kardex es el ítem de la entrada (idempotencia por origen_linea_id).
    expect(inv.movimientos[0].origenLineaId).toBe(inv.items[0].id);
    expect(inv.entradas.get(r.entradaId)).toMatchObject({
      sedeId: SEDE_A,
      proveedorId: PROVEEDOR,
      recibidaEn: AHORA,
      recibidaPor: USUARIO,
    });
  });

  it('Lote existente: el lote tenía 20 y llegan 50 → 70, con el saldo en el movimiento', async () => {
    const { servicio, inv, sembrarAmx } = crear();
    sembrarAmx('20.00');
    const r = await servicio.registrar(actor(), SEDE_A, entrada([item({ cantidad: '50' })]));
    expect(r.lotes[0]).toMatchObject({ loteId: LOTE_AMX, cantidadDisponible: '70.00' });
    expect(inv.lotes.get(LOTE_AMX)?.cantidadDisponible).toBe('70.00');
    expect(inv.movimientos[0]).toMatchObject({ cantidad: '50.00', saldoLote: '70.00' });
    expect(inv.lotes.size).toBe(1);
  });

  it('Otro vencimiento: LOTE_CON_OTRO_VENCIMIENTO y no queda nada nuevo', async () => {
    const { servicio, inv, sembrarAmx } = crear();
    sembrarAmx('20.00');
    await expect(
      servicio.registrar(actor(), SEDE_A, entrada([item({ fechaVencimiento: '2027-10-31' })])),
    ).rejects.toBeInstanceOf(LoteConOtroVencimientoError);
    expect(inv.lotes.get(LOTE_AMX)?.cantidadDisponible).toBe('20.00');
    expect(inv.movimientos).toHaveLength(0);
    expect(inv.entradas.size).toBe(0);
    expect(inv.items).toHaveLength(0);
  });

  it('Sin lote: una vacuna sin código de lote (o sin fecha) se rechaza con LOTE_OBLIGATORIO', async () => {
    const { servicio, inv } = crear();
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        entrada([item({ productoId: VACUNA, codigoLote: undefined })]),
      ),
    ).rejects.toBeInstanceOf(LoteObligatorioError);
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        entrada([item({ productoId: VACUNA, fechaVencimiento: undefined })]),
      ),
    ).rejects.toBeInstanceOf(LoteObligatorioError);
    expect(inv.entradas.size).toBe(0);
  });

  it('Vencido: un lote que ya venció se rechaza con LOTE_VENCIDO', async () => {
    const { servicio, inv } = crear();
    await expect(
      servicio.registrar(actor(), SEDE_A, entrada([item({ fechaVencimiento: '2026-12-03' })])),
    ).rejects.toBeInstanceOf(LoteVencidoError);
    expect(inv.entradas.size).toBe(0);
  });

  it('el día de hoy en la zona de la clínica todavía no es vencido (a las 22:00 en Bogotá ya es el día siguiente en UTC)', async () => {
    const tarde = new Date('2026-12-05T03:00:00.000Z'); // 2026-12-04 22:00 en Bogotá
    const { servicio, inv } = crear(tarde);
    await servicio.registrar(actor(), SEDE_A, entrada([item({ fechaVencimiento: '2026-12-04' })]));
    expect(inv.lote(CLINICA_A, SEDE_A, AMOXICILINA, 'AMX0925')?.fechaVencimiento).toBe(
      '2026-12-04',
    );
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        entrada([item({ codigoLote: 'OTRO', fechaVencimiento: '2026-12-03' })]),
      ),
    ).rejects.toBeInstanceOf(LoteVencidoError);
  });

  it('caso límite 1: un producto que no maneja lote va al lote técnico SIN-LOTE de la sede', async () => {
    const { servicio, inv } = crear();
    const a = await servicio.registrar(
      actor(),
      SEDE_A,
      entrada([
        item({
          productoId: GASAS,
          cantidad: '10',
          codigoLote: undefined,
          fechaVencimiento: undefined,
        }),
      ]),
    );
    const b = await servicio.registrar(
      actor(),
      SEDE_A,
      entrada([
        item({
          productoId: GASAS,
          cantidad: '5',
          codigoLote: 'IGNORADO',
          fechaVencimiento: '2030-01-01',
        }),
      ]),
    );
    const tecnico = inv.lote(CLINICA_A, SEDE_A, GASAS, 'SIN-LOTE');
    expect(tecnico).toMatchObject({
      esTecnico: true,
      fechaVencimiento: null,
      cantidadDisponible: '15.00',
    });
    expect(a.lotes[0].loteId).toBe(b.lotes[0].loteId);
    expect(inv.lote(CLINICA_A, SEDE_A, GASAS, 'IGNORADO')).toBeUndefined();
    expect(inv.movimientos.map((m) => m.saldoLote)).toEqual(['10.00', '15.00']);
  });

  it('caso límite 2: si el lote tenía existencia negativa, la entrada la compensa', async () => {
    const { servicio, inv, sembrarAmx } = crear();
    sembrarAmx('-5.00');
    const r = await servicio.registrar(actor(), SEDE_A, entrada([item({ cantidad: '30' })]));
    expect(r.lotes[0].cantidadDisponible).toBe('25.00');
    expect(inv.movimientos[0]).toMatchObject({ cantidad: '30.00', saldoLote: '25.00' });
    // Y si no alcanza, el lote sigue negativo: no se rechaza.
    const r2 = await servicio.registrar(actor(), SEDE_A, entrada([item({ cantidad: '1' })]));
    expect(r2.lotes[0].cantidadDisponible).toBe('26.00');
  });

  it('caso límite 3: una entrada no se edita (el puerto no tiene cambio ni borrado)', () => {
    expect(Object.getOwnPropertyNames(EntradasMercanciaMemoria.prototype).sort()).toEqual([
      'buscar',
      'constructor',
      'crear',
      'listar',
    ]);
    expect(Object.getOwnPropertyNames(RegistrarEntradaDeMercanciaService.prototype)).not.toEqual(
      expect.arrayContaining(['editar', 'anular', 'borrar']),
    );
  });

  it('el mismo código en otra sede es otro lote; en minúsculas es el mismo', async () => {
    const { servicio, inv } = crear();
    const actorDos = actor({ sedes: [SEDE_A, SEDE_B] });
    await servicio.registrar(actorDos, SEDE_A, entrada([item({ codigoLote: 'amx0925' })]));
    await servicio.registrar(
      actorDos,
      SEDE_A,
      entrada([item({ codigoLote: 'AMX0925', cantidad: '5' })]),
    );
    await servicio.registrar(actorDos, SEDE_B, entrada([item({ cantidad: '7' })]));
    expect(inv.lotes.size).toBe(2);
    expect(inv.lote(CLINICA_A, SEDE_A, AMOXICILINA, 'AMX0925')?.cantidadDisponible).toBe('105.00');
    expect(inv.lote(CLINICA_A, SEDE_B, AMOXICILINA, 'AMX0925')?.cantidadDisponible).toBe('7.00');
  });

  it('dos ítems del mismo lote en una entrada: dos movimientos, y la respuesta trae el saldo final una vez', async () => {
    const { servicio, inv } = crear();
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      entrada([item({ cantidad: '10' }), item({ cantidad: '20' })]),
    );
    expect(r.lotes).toHaveLength(1);
    expect(r.lotes[0].cantidadDisponible).toBe('30.00');
    expect(inv.movimientos.map((m) => [m.cantidad, m.saldoLote])).toEqual([
      ['10.00', '10.00'],
      ['20.00', '30.00'],
    ]);
  });

  it('SC-001: un movimiento por ítem, todos con el origen de la entrada', async () => {
    const { servicio, inv } = crear();
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      entrada([
        item(),
        item({
          productoId: VACUNA,
          codigoLote: 'RB2411',
          fechaVencimiento: '2027-05-31',
          cantidad: '12',
          costoUnitario: '30000',
        }),
        item({
          productoId: GASAS,
          cantidad: '40',
          codigoLote: undefined,
          fechaVencimiento: undefined,
          costoUnitario: '500',
        }),
      ]),
    );
    expect(inv.items).toHaveLength(3);
    expect(inv.movimientos).toHaveLength(3);
    expect(inv.movimientos.every((m) => m.origenId === r.entradaId && m.tipo === 'ENTRADA')).toBe(
      true,
    );
    expect(new Set(inv.movimientos.map((m) => m.origenLineaId)).size).toBe(3);
    expect(inv.items.map((i) => i.orden)).toEqual([1, 2, 3]);
  });

  it('NFR-001: todo o nada; si falla un ítem tras guardar otros, se deshace lo anterior', async () => {
    const { servicio, inv, sembrarAmx } = crear();
    sembrarAmx('20.00');
    const antes = inv.lotes.get(LOTE_AMX);
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        entrada([
          item({
            productoId: GASAS,
            cantidad: '10',
            codigoLote: undefined,
            fechaVencimiento: undefined,
          }),
          item({ fechaVencimiento: '2027-10-31' }), // choca con el lote sembrado
        ]),
      ),
    ).rejects.toBeInstanceOf(LoteConOtroVencimientoError);
    expect(inv.entradas.size).toBe(0);
    expect(inv.items).toHaveLength(0);
    expect(inv.movimientos).toHaveLength(0);
    expect(inv.lotes.size).toBe(1);
    expect(inv.lotes.get(LOTE_AMX)).toBe(antes);
  });

  it('NFR-001: si falla el movimiento, tampoco queda el lote aumentado ni la entrada', async () => {
    const { servicio, inv } = crear();
    inv.fallosDeMoverPendientes = 1;
    await expect(servicio.registrar(actor(), SEDE_A, entrada())).rejects.toThrow('simulado');
    expect([inv.entradas.size, inv.items.length, inv.movimientos.length, inv.lotes.size]).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('NFR-001: dos entradas al mismo lote a la vez no pierden cantidades', async () => {
    const { servicio, inv, sembrarAmx } = crear();
    sembrarAmx('20.00');
    await Promise.all(
      Array.from({ length: 10 }, () =>
        servicio.registrar(actor(), SEDE_A, entrada([item({ cantidad: '5' })])),
      ),
    );
    expect(inv.lotes.get(LOTE_AMX)?.cantidadDisponible).toBe('70.00');
    expect(inv.movimientos.at(-1)?.saldoLote).toBe('70.00');
    expect(new Set(inv.movimientos.map((m) => m.saldoLote)).size).toBe(10);
  });

  it('orden de errores: forma, cantidad, proveedor, producto, lote', async () => {
    const { servicio } = crear();
    await expect(
      servicio.registrar(actor(), SEDE_A, entrada([item()], { proveedorId: 'x' })),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      servicio.registrar(actor(), SEDE_A, entrada([item({ cantidad: '0' })])),
    ).rejects.toBeInstanceOf(CantidadInvalidaError);
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        entrada([item({ productoId: 'e0000000-0000-4000-8000-0000000000ff' })], {
          proveedorId: 'f1111111-1111-4111-8111-1111111111ff',
        }),
      ),
    ).rejects.toBeInstanceOf(ProveedorNoEncontradoError);
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        entrada([item({ productoId: 'e0000000-0000-4000-8000-0000000000ff' })]),
      ),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
  });

  it('el proveedor de otra clínica no existe; el inactivo se rechaza con PROVEEDOR_INACTIVO', async () => {
    const { servicio, proveedores, proveedor, inv } = crear();
    await expect(
      servicio.registrar(actor({ clinicaId: CLINICA_B }), SEDE_A, entrada()),
    ).rejects.toBeInstanceOf(ProveedorNoEncontradoError);
    proveedores.proveedores.set(PROVEEDOR, new Proveedor({ ...proveedor, activo: false } as never));
    await expect(servicio.registrar(actor(), SEDE_A, entrada())).rejects.toBeInstanceOf(
      ProveedorInactivoError,
    );
    expect(inv.entradas.size).toBe(0);
  });

  it('un producto archivado o de otra clínica no existe', async () => {
    const { servicio, productos } = crear();
    const amx = productos.productos.get(AMOXICILINA) as Producto;
    productos.productos.set(AMOXICILINA, new Producto({ ...amx, estado: 'ARCHIVADO' } as never));
    await expect(servicio.registrar(actor(), SEDE_A, entrada())).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    const ajeno = producto('e0000000-0000-4000-8000-0000000000aa', 'INSUMO', 'UNIDAD', CLINICA_B);
    productos.productos.set(ajeno.id, ajeno);
    await expect(
      servicio.registrar(actor(), SEDE_A, entrada([item({ productoId: ajeno.id })])),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
  });

  it('la sede debe estar entre las del token y la clínica sale del token', async () => {
    const { servicio } = crear();
    await expect(servicio.registrar(actor(), SEDE_B, entrada())).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
    await expect(
      servicio.registrar(actor({ clinicaId: null }), SEDE_A, entrada()),
    ).rejects.toBeInstanceOf(ProhibidoError);
  });

  it('la existencia de una clínica no se mezcla con la de otra con el mismo código de lote', async () => {
    const { servicio, inv, proveedores, proveedor, productos } = crear();
    const otra = Proveedor.crear(
      {
        id: 'f2222222-2222-4222-8222-222222222222',
        clinicaId: CLINICA_B,
        nit: '800197268',
        digitoVerificacion: '4',
        razonSocial: 'Otra',
      },
      AHORA,
    );
    proveedores.proveedores.set(otra.id, otra);
    void proveedor;
    const amxB = producto(
      'e0000000-0000-4000-8000-0000000000bb',
      'MEDICAMENTO',
      'TABLETA',
      CLINICA_B,
    );
    productos.productos.set(amxB.id, amxB);
    await servicio.registrar(actor(), SEDE_A, entrada());
    await servicio.registrar(
      actor({ clinicaId: CLINICA_B }),
      SEDE_A,
      entrada([item({ productoId: amxB.id, cantidad: '3' })], { proveedorId: otra.id }),
    );
    expect(inv.lote(CLINICA_A, SEDE_A, AMOXICILINA, 'AMX0925')?.cantidadDisponible).toBe('100.00');
    expect(inv.lote(CLINICA_B, SEDE_A, amxB.id, 'AMX0925')?.cantidadDisponible).toBe('3.00');
  });

  it('mover rechaza un lote que no es del producto o de la sede (LOTE_NO_VALIDO)', async () => {
    const { inv, sembrarAmx } = crear();
    sembrarAmx('1.00');
    const mover = new MovimientosInventarioMemoria(inv);
    const origen = {
      tipo: 'AJUSTE_POSITIVO' as const,
      origenTipo: 'AJUSTE' as const,
      origenId: LOTE_AMX,
      origenLineaId: LOTE_AMX,
      referencia: null,
      costoUnitario: null,
      ocurridoEn: AHORA,
      registradoPor: null,
    };
    await expect(
      mover.mover(CLINICA_A, SEDE_B, AMOXICILINA, LOTE_AMX, '1', origen),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    await expect(
      mover.mover(CLINICA_A, SEDE_A, GASAS, LOTE_AMX, '1', origen),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    await expect(
      mover.mover(CLINICA_B, SEDE_A, AMOXICILINA, LOTE_AMX, '1', origen),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    expect(inv.lotes.get(LOTE_AMX)?.cantidadDisponible).toBe('1.00');
  });
});

describe('RegistrarEntradaDeMercanciaService.listar y detalle (FR-004)', () => {
  const dosEntradas = async () => {
    const c = crear();
    await c.servicio.registrar(
      actor(),
      SEDE_A,
      entrada([
        item({ cantidad: '2.50', costoUnitario: '0.15' }),
        item({
          productoId: GASAS,
          codigoLote: undefined,
          fechaVencimiento: undefined,
          cantidad: '10',
          costoUnitario: '500',
        }),
      ]),
    );
    return c;
  };

  it('lista las entradas de la sede con proveedor, total de ítems y valor total', async () => {
    const { servicio } = await dosEntradas();
    const pagina = await servicio.listar(actor(), SEDE_A, {});
    expect(pagina).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect(pagina.items[0]).toMatchObject({
      sedeId: SEDE_A,
      proveedor: 'Droguería Veterinaria S.A.S.',
      documentoProveedor: 'FV-10234',
      totalItems: 2,
      valorTotal: '5000.38',
      recibidaEn: '2026-12-04T10:30:00-05:00',
    });
  });

  it('no mezcla sedes ni clínicas; filtra por proveedor y por días locales de la clínica', async () => {
    const { servicio } = await dosEntradas();
    const dos = actor({ sedes: [SEDE_A, SEDE_B] });
    expect((await servicio.listar(dos, SEDE_B, {})).total).toBe(0);
    expect((await servicio.listar(actor({ clinicaId: CLINICA_B }), SEDE_A, {})).total).toBe(0);
    expect(
      (
        await servicio.listar(actor(), SEDE_A, {
          proveedorId: 'f2222222-2222-4222-8222-222222222222',
        })
      ).total,
    ).toBe(0);
    expect((await servicio.listar(actor(), SEDE_A, { proveedorId: PROVEEDOR })).total).toBe(1);
    // 10:30 de Bogotá del 4: el día 4 la incluye; el 3 y el 5 no.
    expect(
      (await servicio.listar(actor(), SEDE_A, { desde: '2026-12-04', hasta: '2026-12-04' })).total,
    ).toBe(1);
    expect((await servicio.listar(actor(), SEDE_A, { hasta: '2026-12-03' })).total).toBe(0);
    expect((await servicio.listar(actor(), SEDE_A, { desde: '2026-12-05' })).total).toBe(0);
  });

  it('filtros mal formados: DATOS_INVALIDOS con su campo; la sede debe ser del token', async () => {
    const { servicio } = crear();
    const error = await servicio
      .listar(actor(), SEDE_A, {
        desde: '04/12/2026',
        hasta: '2026-12-01',
        proveedorId: 'x',
        pagina: '0',
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatosInvalidosError);
    await expect(
      servicio.listar(actor(), SEDE_A, { desde: '2026-12-05', hasta: '2026-12-01' }),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(servicio.listar(actor(), SEDE_B, {})).rejects.toBeInstanceOf(SedeNoPermitidaError);
  });

  it('el detalle trae los ítems con lote, vencimiento, cantidad, costo y subtotal', async () => {
    const { servicio } = await dosEntradas();
    const [e] = (await servicio.listar(actor(), SEDE_A, {})).items;
    const d = await servicio.detalle(actor(), e.entradaId);
    expect(d.items).toHaveLength(2);
    expect(d.items[0]).toMatchObject({
      productoCodigo: expect.any(String),
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-09-30',
      cantidad: '2.50',
      costoUnitario: '0.15',
      subtotal: '0.38',
    });
    expect(d.items[1]).toMatchObject({
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      subtotal: '5000.00',
    });
    expect(d.valorTotal).toBe('5000.38');
  });

  it('el detalle de una entrada inexistente, de otra clínica o de una sede ajena es 404', async () => {
    const { servicio } = await dosEntradas();
    const [e] = (await servicio.listar(actor(), SEDE_A, {})).items;
    await expect(
      servicio.detalle(actor(), 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
    ).rejects.toBeInstanceOf(EntradaNoEncontradaError);
    await expect(
      servicio.detalle(actor({ clinicaId: CLINICA_B }), e.entradaId),
    ).rejects.toBeInstanceOf(EntradaNoEncontradaError);
    await expect(servicio.detalle(actor({ sedes: [SEDE_B] }), e.entradaId)).rejects.toBeInstanceOf(
      EntradaNoEncontradaError,
    );
  });
});
