// Feature M4-005
// Dominio y caso de uso de «Registrar ajuste de inventario» con el acceso a datos en memoria y reloj
// fijo (2026-12-04 10:30 en Bogotá). Cada escenario, caso límite, FR, BR y NFR de la spec lleva su
// prueba con su nombre.
import { RegistrarAjusteDeInventarioService } from '../../../src/application/services/inventario/registrar-ajuste-de-inventario.service';
import { AjusteExcedeExistenciaError } from '../../../src/domain/errors/ajuste-excede-existencia.error';
import { CantidadInvalidaError } from '../../../src/domain/errors/cantidad-invalida.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { LoteNoEncontradoError } from '../../../src/domain/errors/lote-no-encontrado.error';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import {
  AjusteInventario,
  ETIQUETA_MOTIVO,
  MOTIVOS_DE_AJUSTE,
  resolverAjuste,
  validarAjuste,
} from '../../../src/domain/model/inventario/ajuste-inventario';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { TransaccionMemoria } from '../../support/dobles';
import {
  AjustesInventarioMemoria,
  AlmacenInventario,
  MovimientosInventarioMemoria,
} from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z'); // 10:30 en Bogotá
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const USUARIO = 'd0000000-0000-4000-8000-000000000001';
const AMOXICILINA = 'e0000000-0000-4000-8000-000000000001';
const GASAS = 'e0000000-0000-4000-8000-000000000003';
const LOTE = 'aa000000-0000-4000-8000-000000000001';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: USUARIO,
  clinicaId: CLINICA_A,
  nombre: 'Ana',
  roles: ['AUX_FARMACIA'],
  sedes: [SEDE_A],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

const producto = (id: string, clinicaId = CLINICA_A) =>
  Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-3)}`,
      nombre: `Producto ${id.slice(-3)}`,
      presentacion: 'Caja',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      facturableEnAtencion: true,
      precioBase: '1000',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

const pedido = (cambios: Record<string, unknown> = {}) => ({
  productoId: AMOXICILINA,
  loteId: LOTE,
  tipo: 'NEGATIVO',
  cantidad: '2',
  motivo: 'DANO',
  ...cambios,
});

function crear() {
  const productos = new AlmacenProductos();
  const inv = new AlmacenInventario();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(inv);
  let n = 0;
  const ids = { nuevoId: () => `99000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
  for (const p of [producto(AMOXICILINA), producto(GASAS)]) productos.productos.set(p.id, p);
  const servicio = new RegistrarAjusteDeInventarioService(
    new ProductosMemoria(productos),
    new AjustesInventarioMemoria(inv),
    new MovimientosInventarioMemoria(inv),
    ids,
    { ahora: () => AHORA },
    transaccion,
  );
  const sembrar = (cantidad: string, vence = '2027-09-30', cambios: object = {}) =>
    inv.sembrarLote({
      id: LOTE,
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
      codigoLote: 'AMX0925',
      fechaVencimiento: vence,
      cantidadDisponible: cantidad,
      ...cambios,
    });
  const saldo = () => inv.lotes.get(LOTE)?.cantidadDisponible;
  return { servicio, productos, inv, transaccion, sembrar, saldo };
}

describe('Escenarios de la spec', () => {
  it('Escenario «Conteo»: lote con 10, se cuentan 8 → ajuste NEGATIVO de 2 con motivo CONTEO_FISICO y el lote queda en 8', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('10.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({
        tipo: undefined,
        cantidad: undefined,
        cantidadContada: '8',
        motivo: 'CONTEO_FISICO',
      }),
    );
    expect(r).toEqual({
      ajusteId: expect.any(String),
      tipo: 'NEGATIVO',
      cantidad: '2.00',
      saldoLote: '8.00',
    });
    expect(saldo()).toBe('8.00');
    expect(inv.ajustes).toHaveLength(1);
    expect(inv.ajustes[0]).toMatchObject({
      tipo: 'NEGATIVO',
      cantidad: '2.00',
      cantidadContada: '8.00',
      motivo: 'CONTEO_FISICO',
    });
    expect(inv.movimientos[0]).toMatchObject({ tipo: 'AJUSTE_NEGATIVO', cantidad: '-2.00' });
  });

  it('Escenario «Baja por vencimiento»: lote vencido con 5, se dan de baja → queda en 0 con motivo VENCIMIENTO', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('5.00', '2026-12-03'); // venció ayer
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ cantidad: '5', motivo: 'VENCIMIENTO' }),
    );
    expect(r.saldoLote).toBe('0.00');
    expect(saldo()).toBe('0.00');
    expect(inv.ajustes[0]).toMatchObject({
      motivo: 'VENCIMIENTO',
      tipo: 'NEGATIVO',
      cantidad: '5.00',
    });
  });

  it('Escenario «Corrige negativo»: lote en −3 tras una venta, se ajusta +3 con motivo CORRECCION → queda en 0', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('-3.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '3', motivo: 'CORRECCION' }),
    );
    expect(r).toMatchObject({ tipo: 'POSITIVO', cantidad: '3.00', saldoLote: '0.00' });
    expect(saldo()).toBe('0.00');
  });

  it('Escenario «Excede»: lote con 2, ajuste negativo de 5 → AJUSTE_EXCEDE_EXISTENCIA con el aviso de la spec y no se escribe nada', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('2.00');
    const error = await servicio
      .registrar(actor(), SEDE_A, pedido({ cantidad: '5', motivo: 'PERDIDA' }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AjusteExcedeExistenciaError);
    expect((error as AjusteExcedeExistenciaError).message).toBe(
      'Un ajuste negativo no puede dejar el lote por debajo de cero.',
    );
    expect(saldo()).toBe('2.00');
    expect(inv.ajustes).toHaveLength(0);
    expect(inv.movimientos).toHaveLength(0);
  });

  it('Escenario «Daño»: lote con 10, ajuste negativo de 2 con motivo DANO → queda en 8 y el kardex muestra el ajuste con el motivo daño', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('10.00');
    await servicio.registrar(actor(), SEDE_A, pedido());
    expect(saldo()).toBe('8.00');
    expect(inv.movimientos).toHaveLength(1);
    expect(inv.movimientos[0]).toMatchObject({
      tipo: 'AJUSTE_NEGATIVO',
      cantidad: '-2.00',
      saldoLote: '8.00',
      referencia: 'Ajuste · Daño',
    });
  });
});

describe('FR-001 · ajustar un lote de la sede activa: positivo, negativo o conteo', () => {
  it('FR-001: un ajuste positivo suma al lote', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('10.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '4.50', motivo: 'CORRECCION' }),
    );
    expect(r).toMatchObject({ tipo: 'POSITIVO', cantidad: '4.50', saldoLote: '14.50' });
    expect(saldo()).toBe('14.50');
  });

  it('FR-001: un conteo mayor que el sistema calcula una diferencia POSITIVA', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('10.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({
        tipo: undefined,
        cantidad: undefined,
        cantidadContada: '12.25',
        motivo: 'CONTEO_FISICO',
      }),
    );
    expect(r).toMatchObject({ tipo: 'POSITIVO', cantidad: '2.25', saldoLote: '12.25' });
    expect(saldo()).toBe('12.25');
  });

  it('FR-001: contar 0 en un lote con existencia lo deja en 0 (diferencia negativa igual al saldo)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('7.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({
        tipo: undefined,
        cantidad: undefined,
        cantidadContada: '0',
        motivo: 'CONTEO_FISICO',
      }),
    );
    expect(r).toMatchObject({ tipo: 'NEGATIVO', cantidad: '7.00', saldoLote: '0.00' });
    expect(saldo()).toBe('0.00');
  });

  it('FR-001: contar 0 en un lote en −3 da una diferencia positiva de 3 (el conteo corrige los negativos)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('-3.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({
        tipo: undefined,
        cantidad: undefined,
        cantidadContada: '0',
        motivo: 'CONTEO_FISICO',
      }),
    );
    expect(r).toMatchObject({ tipo: 'POSITIVO', cantidad: '3.00', saldoLote: '0.00' });
    expect(saldo()).toBe('0.00');
  });

  it('FR-001: un conteo igual a la existencia no tiene diferencia y se rechaza sin escribir nada', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('10.00');
    const error = await servicio
      .registrar(
        actor(),
        SEDE_A,
        pedido({
          tipo: undefined,
          cantidad: undefined,
          cantidadContada: '10.00',
          motivo: 'CONTEO_FISICO',
        }),
      )
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).detalles?.[0].campo).toBe('cantidadContada');
    expect(inv.ajustes).toHaveLength(0);
    expect(inv.movimientos).toHaveLength(0);
  });

  it('FR-001: las sumas son exactas con decimales (0,10 + 0,20 = 0,30)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('0.10');
    await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '0.20', motivo: 'CORRECCION' }),
    );
    expect(saldo()).toBe('0.30');
  });

  it('FR-001: conteo con tipo y cantidad a la vez es DATOS_INVALIDOS (no se sabe cuál vale)', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        pedido({ cantidadContada: '8', motivo: 'CONTEO_FISICO' }),
      ),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
  });

  it('FR-001: un conteo con un motivo distinto de CONTEO_FISICO es DATOS_INVALIDOS en motivo', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    const error = await servicio
      .registrar(
        actor(),
        SEDE_A,
        pedido({ tipo: undefined, cantidad: undefined, cantidadContada: '8', motivo: 'DANO' }),
      )
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual(['motivo']);
  });

  it('FR-001: sin tipo, cantidad ni cantidad contada es DATOS_INVALIDOS', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ tipo: undefined, cantidad: undefined })),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
  });

  it('FR-001: un tipo que no es POSITIVO ni NEGATIVO es DATOS_INVALIDOS en tipo', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    const error = await servicio
      .registrar(actor(), SEDE_A, pedido({ tipo: 'SUMAR' }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).detalles?.[0].campo).toBe('tipo');
  });

  it.each([
    ['cero', '0'],
    ['negativa', '-2'],
    ['con tres decimales', '1.234'],
    ['con coma', '1,5'],
    ['texto', 'dos'],
    ['un número JSON', 2],
    ['más grande que NUMERIC(12,2)', '10000000000.00'],
  ])(
    'FR-001: una cantidad %s es CANTIDAD_INVALIDA (>0, máximo 2 decimales, como texto)',
    async (_n, cantidad) => {
      const { servicio, inv, sembrar } = crear();
      sembrar('10.00');
      const error = await servicio
        .registrar(actor(), SEDE_A, pedido({ cantidad }))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(CantidadInvalidaError);
      expect((error as CantidadInvalidaError).message).toBe(
        'La cantidad debe ser > 0 con máximo 2 decimales.',
      );
      expect(inv.ajustes).toHaveLength(0);
    },
  );

  it('FR-001: una cantidad contada negativa o con 3 decimales es CANTIDAD_INVALIDA', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    for (const cantidadContada of ['-1', '1.234', 8]) {
      await expect(
        servicio.registrar(
          actor(),
          SEDE_A,
          pedido({
            tipo: undefined,
            cantidad: undefined,
            cantidadContada,
            motivo: 'CONTEO_FISICO',
          }),
        ),
      ).rejects.toBeInstanceOf(CantidadInvalidaError);
    }
  });

  it('FR-001: los ids que no son uuid son DATOS_INVALIDOS con el campo, todos juntos', async () => {
    const { servicio } = crear();
    const error = await servicio
      .registrar(actor(), SEDE_A, pedido({ productoId: 'x', loteId: 7, motivo: undefined }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual([
      'productoId',
      'loteId',
      'motivo',
    ]);
  });

  it('FR-001: el lote debe ser de la sede activa; el de otra sede es LOTE_NO_ENCONTRADO', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('10.00', '2027-09-30', { sedeId: SEDE_B });
    const error = await servicio
      .registrar(actor({ sedes: [SEDE_A, SEDE_B] }), SEDE_A, pedido())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LoteNoEncontradoError);
    expect((error as LoteNoEncontradoError).message).toBe('El lote no existe en la sede.');
    expect(saldo()).toBe('10.00');
  });

  it('FR-001: un lote que no existe, o que es de otro producto, es LOTE_NO_ENCONTRADO', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        pedido({ loteId: 'aa000000-0000-4000-8000-0000000000ff' }),
      ),
    ).rejects.toBeInstanceOf(LoteNoEncontradoError);
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ productoId: GASAS })),
    ).rejects.toBeInstanceOf(LoteNoEncontradoError);
  });

  it('FR-001: un producto que no existe, es de otra clínica o está archivado es PRODUCTO_NO_ENCONTRADO', async () => {
    const { servicio, productos, sembrar } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        pedido({ productoId: 'e0000000-0000-4000-8000-0000000000ff' }),
      ),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    const ajeno = producto('e0000000-0000-4000-8000-0000000000aa', CLINICA_B);
    productos.productos.set(ajeno.id, ajeno);
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ productoId: ajeno.id })),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    const amx = productos.productos.get(AMOXICILINA) as Producto;
    productos.productos.set(AMOXICILINA, amx.archivar(AHORA));
    await expect(servicio.registrar(actor(), SEDE_A, pedido())).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });

  it('FR-001: un lote de otra clínica no se puede ajustar (aislamiento)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('10.00', '2027-09-30', { clinicaId: CLINICA_B });
    await expect(servicio.registrar(actor(), SEDE_A, pedido())).rejects.toBeInstanceOf(
      LoteNoEncontradoError,
    );
    expect(saldo()).toBe('10.00');
  });

  it('FR-001: la clínica sale del token y la sede debe estar entre las del token', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(actor({ clinicaId: null }), SEDE_A, pedido()),
    ).rejects.toBeInstanceOf(ProhibidoError);
    await expect(servicio.registrar(actor(), SEDE_B, pedido())).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
  });

  it('FR-001: el orden de errores es forma (400) antes que producto (404) antes que lote (404)', async () => {
    const { servicio } = crear();
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        pedido({ productoId: 'e0000000-0000-4000-8000-0000000000ff', motivo: 'inventado' }),
      ),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      servicio.registrar(
        actor(),
        SEDE_A,
        pedido({ productoId: 'e0000000-0000-4000-8000-0000000000ff' }),
      ),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    await expect(servicio.registrar(actor(), SEDE_A, pedido())).rejects.toBeInstanceOf(
      LoteNoEncontradoError,
    );
  });
});

describe('FR-002 · motivo obligatorio y observación si es OTRO', () => {
  it.each(MOTIVOS_DE_AJUSTE.filter((m) => m !== 'OTRO'))(
    'FR-002: el motivo %s se acepta sin observación',
    async (motivo) => {
      const { servicio, inv, sembrar } = crear();
      sembrar('10.00');
      await servicio.registrar(
        actor(),
        SEDE_A,
        motivo === 'CONTEO_FISICO'
          ? pedido({ tipo: undefined, cantidad: undefined, cantidadContada: '9', motivo })
          : pedido({ motivo }),
      );
      expect(inv.ajustes[0].motivo).toBe(motivo);
      expect(inv.ajustes[0].observacion).toBeNull();
    },
  );

  it('FR-002 / caso límite «El motivo otro exige observación»: OTRO sin observación (vacía, en blanco o ausente) es DATOS_INVALIDOS en observacion', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('10.00');
    for (const observacion of [undefined, '', '   ', null]) {
      const error = await servicio
        .registrar(actor(), SEDE_A, pedido({ motivo: 'OTRO', observacion }))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect((error as DatosInvalidosError).detalles).toEqual([
        { campo: 'observacion', problema: 'El motivo «Otro» exige una observación' },
      ]);
    }
    expect(inv.ajustes).toHaveLength(0);
  });

  it('FR-002 / caso límite «El motivo otro exige observación»: OTRO con observación se acepta y la guarda sin espacios sobrantes', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('10.00');
    await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ motivo: 'OTRO', observacion: '  Derrame en el estante  ' }),
    );
    expect(inv.ajustes[0]).toMatchObject({ motivo: 'OTRO', observacion: 'Derrame en el estante' });
  });

  it('FR-002: sin motivo, o con un motivo que no existe, es DATOS_INVALIDOS en motivo', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    for (const motivo of [undefined, '', 'ROBO', 7]) {
      const error = await servicio
        .registrar(actor(), SEDE_A, pedido({ motivo }))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect((error as DatosInvalidosError).detalles?.[0].campo).toBe('motivo');
    }
  });

  it('FR-002: una observación de más de 500 caracteres es DATOS_INVALIDOS', async () => {
    const { servicio, sembrar } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ observacion: 'x'.repeat(501) })),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ observacion: 'x'.repeat(500) })),
    ).resolves.toBeDefined();
  });

  it('FR-002: DEVOLUCION_CLIENTE (la usará M3-014) se registra como ajuste positivo con su motivo en el kardex', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('4.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '1', motivo: 'DEVOLUCION_CLIENTE' }),
    );
    expect(r).toMatchObject({ tipo: 'POSITIVO', saldoLote: '5.00' });
    expect(saldo()).toBe('5.00');
    expect(inv.movimientos[0]).toMatchObject({
      tipo: 'AJUSTE_POSITIVO',
      referencia: 'Ajuste · Devolución del cliente',
    });
  });

  it('FR-002: cada motivo tiene su texto en español', () => {
    expect(Object.keys(ETIQUETA_MOTIVO).sort()).toEqual([...MOTIVOS_DE_AJUSTE].sort());
    expect(ETIQUETA_MOTIVO.DANO).toBe('Daño');
  });
});

describe('FR-003 · un ajuste negativo no deja el lote por debajo de cero', () => {
  it('FR-003: un ajuste negativo igual a la existencia se acepta y deja el lote en 0', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('2.00');
    await servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '2.00' }));
    expect(saldo()).toBe('0.00');
  });

  it('FR-003: un centavo de más se rechaza (2,00 − 2,01)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('2.00');
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '2.01' })),
    ).rejects.toBeInstanceOf(AjusteExcedeExistenciaError);
    expect(saldo()).toBe('2.00');
  });

  it('FR-003: un lote ya en negativo no admite otro ajuste negativo (quedaría más negativo)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('-3.00');
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '1' })),
    ).rejects.toBeInstanceOf(AjusteExcedeExistenciaError);
    expect(saldo()).toBe('-3.00');
  });

  it('FR-003: dos ajustes negativos seguidos que juntos exceden: el segundo se rechaza con el saldo ya descontado', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('5.00');
    await servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '4' }));
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '4' })),
    ).rejects.toBeInstanceOf(AjusteExcedeExistenciaError);
    expect(saldo()).toBe('1.00');
    expect(inv.ajustes).toHaveLength(1);
  });

  it('FR-003: el ajuste positivo no tiene tope (un lote nunca queda por debajo de cero con él)', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('0.00');
    await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '1000', motivo: 'CORRECCION' }),
    );
    expect(saldo()).toBe('1000.00');
  });

  it('FR-003: el cálculo de dominio rechaza el exceso y acepta el límite', () => {
    const validado = validarAjuste(pedido({ cantidad: '5' }));
    expect(() => resolverAjuste(validado, '2.00')).toThrow(AjusteExcedeExistenciaError);
    expect(resolverAjuste(validado, '5.00')).toMatchObject({
      saldoEsperado: '0.00',
      tipo: 'NEGATIVO',
    });
  });
});

describe('FR-004 · el movimiento del ajuste queda en el kardex', () => {
  it('FR-004: un ajuste negativo escribe AJUSTE_NEGATIVO con cantidad con signo, saldo, origen AJUSTE, referencia con el motivo, autor y hora del reloj', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('10.00');
    const r = await servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '2.50' }));
    expect(inv.movimientos).toHaveLength(1);
    expect(inv.movimientos[0]).toMatchObject({
      tipo: 'AJUSTE_NEGATIVO',
      origenTipo: 'AJUSTE',
      origenId: r.ajusteId,
      origenLineaId: r.ajusteId,
      cantidad: '-2.50',
      saldoLote: '7.50',
      costoUnitario: null,
      referencia: 'Ajuste · Daño',
      ocurridoEn: AHORA,
      registradoPor: USUARIO,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
      loteId: LOTE,
      clinicaId: CLINICA_A,
    });
  });

  it('FR-004: un ajuste positivo escribe AJUSTE_POSITIVO con cantidad positiva', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('10.00');
    await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '3', motivo: 'CORRECCION' }),
    );
    expect(inv.movimientos[0]).toMatchObject({
      tipo: 'AJUSTE_POSITIVO',
      cantidad: '3.00',
      saldoLote: '13.00',
    });
  });
});

describe('BR-001 · todo ajuste lleva motivo y queda en el kardex', () => {
  it.each(MOTIVOS_DE_AJUSTE)(
    'BR-001: el motivo %s deja un ajuste con motivo y un movimiento en el kardex',
    async (motivo) => {
      const { servicio, inv, sembrar } = crear();
      sembrar('10.00');
      const comando =
        motivo === 'CONTEO_FISICO'
          ? pedido({ tipo: undefined, cantidad: undefined, cantidadContada: '9', motivo })
          : pedido({ motivo, observacion: motivo === 'OTRO' ? 'Detalle' : undefined });
      const r = await servicio.registrar(actor(), SEDE_A, comando);
      expect(inv.ajustes).toHaveLength(1);
      expect(inv.ajustes[0].motivo).toBe(motivo);
      expect(inv.movimientos).toHaveLength(1);
      expect(inv.movimientos[0].origenId).toBe(r.ajusteId);
      expect(inv.movimientos[0].referencia).toBe(`Ajuste · ${ETIQUETA_MOTIVO[motivo]}`);
    },
  );

  it('BR-001: sin motivo no se escribe ni ajuste ni movimiento', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('10.00');
    await expect(
      servicio.registrar(actor(), SEDE_A, pedido({ motivo: undefined })),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    expect(inv.ajustes).toHaveLength(0);
    expect(inv.movimientos).toHaveLength(0);
    expect(saldo()).toBe('10.00');
  });

  it('BR-001: el ajuste no se puede construir sin motivo OTRO con observación ni con cantidad contada fuera de un conteo', () => {
    const base = {
      id: 'x',
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
      loteId: LOTE,
      tipo: 'NEGATIVO' as const,
      cantidad: '1.00',
      cantidadContada: null,
      motivo: 'DANO' as const,
      observacion: null,
      registradoPor: USUARIO,
      registradoEn: AHORA,
    };
    expect(() => new AjusteInventario({ ...base, motivo: 'OTRO' })).toThrow(RangeError);
    expect(() => new AjusteInventario({ ...base, cantidadContada: '3.00' })).toThrow(RangeError);
    expect(() => new AjusteInventario({ ...base, cantidad: '0.00' })).toThrow(RangeError);
  });
});

describe('Caso límite «Un ajuste no se edita ni se borra: se compensa con otro»', () => {
  it('el puerto de ajustes solo sabe crear, bloquear el lote y listar lotes (lectura): no tiene cambio ni borrado', () => {
    const metodos = Object.getOwnPropertyNames(AjustesInventarioMemoria.prototype).filter(
      (m) => m !== 'constructor',
    );
    expect(metodos.sort()).toEqual(['bloquearLote', 'crear', 'listarLotesDeProducto']);
  });

  it('un error se compensa con otro ajuste: +2 y después −2 deja el lote igual y dos ajustes y dos movimientos en el kardex', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('10.00');
    await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({ tipo: 'POSITIVO', cantidad: '2', motivo: 'CORRECCION' }),
    );
    await servicio.registrar(actor(), SEDE_A, pedido({ cantidad: '2', motivo: 'CORRECCION' }));
    expect(saldo()).toBe('10.00');
    expect(inv.ajustes.map((a) => a.tipo)).toEqual(['POSITIVO', 'NEGATIVO']);
    expect(inv.movimientos.map((m) => m.saldoLote)).toEqual(['12.00', '10.00']);
  });
});

describe('NFR-001 · auditoría completa y todo o nada', () => {
  it('NFR-001: el ajuste guarda quién, cuándo (reloj), sede, producto, lote, tipo, cantidad, contada y motivo', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('10.00');
    const r = await servicio.registrar(
      actor(),
      SEDE_A,
      pedido({
        tipo: undefined,
        cantidad: undefined,
        cantidadContada: '8',
        motivo: 'CONTEO_FISICO',
        observacion: 'Estante 3',
      }),
    );
    expect(inv.ajustes[0]).toMatchObject({
      id: r.ajusteId,
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
      loteId: LOTE,
      tipo: 'NEGATIVO',
      cantidad: '2.00',
      cantidadContada: '8.00',
      motivo: 'CONTEO_FISICO',
      observacion: 'Estante 3',
      registradoPor: USUARIO,
      registradoEn: AHORA,
    });
  });

  it('NFR-001: si falla el movimiento del kardex no queda el ajuste ni cambia el lote', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('10.00');
    inv.fallosDeMoverPendientes = 1;
    await expect(servicio.registrar(actor(), SEDE_A, pedido())).rejects.toThrow('simulado');
    expect(inv.ajustes).toHaveLength(0);
    expect(inv.movimientos).toHaveLength(0);
    expect(saldo()).toBe('10.00');
  });

  it('NFR-001: si falla el guardado del ajuste no queda movimiento ni cambia el lote', async () => {
    const { servicio, inv, sembrar, saldo } = crear();
    sembrar('10.00');
    inv.fallosDeAjustePendientes = 1;
    await expect(servicio.registrar(actor(), SEDE_A, pedido())).rejects.toThrow('simulado');
    expect(inv.movimientos).toHaveLength(0);
    expect(saldo()).toBe('10.00');
  });

  it('NFR-001: el ajuste y su movimiento viajan en una sola transacción', async () => {
    const { servicio, transaccion, sembrar } = crear();
    sembrar('10.00');
    await servicio.registrar(actor(), SEDE_A, pedido());
    expect(transaccion.opcionesUsadas).toHaveLength(1);
  });
});

describe('SC-001 · el 100% de los ajustes queda en el kardex con su motivo', () => {
  it('SC-001: 7 ajustes (uno por motivo) dejan 7 movimientos, cada uno con su motivo en la referencia', async () => {
    const { servicio, inv, sembrar } = crear();
    sembrar('100.00');
    for (const motivo of MOTIVOS_DE_AJUSTE) {
      await servicio.registrar(
        actor(),
        SEDE_A,
        motivo === 'CONTEO_FISICO'
          ? pedido({ tipo: undefined, cantidad: undefined, cantidadContada: '90', motivo })
          : pedido({
              cantidad: '1',
              motivo,
              observacion: motivo === 'OTRO' ? 'Detalle' : undefined,
            }),
      );
    }
    expect(inv.ajustes).toHaveLength(7);
    expect(inv.movimientos).toHaveLength(7);
    for (const [i, motivo] of MOTIVOS_DE_AJUSTE.entries()) {
      expect(inv.movimientos[i].referencia).toBe(`Ajuste · ${ETIQUETA_MOTIVO[motivo]}`);
      expect(inv.movimientos[i].origenId).toBe(inv.ajustes[i].id);
    }
  });
});

describe('Lote en 0 · un conteo físico puede encontrar mercancía en un lote que el sistema tiene en 0', () => {
  it('lotesDelProducto lista todos los lotes de la sede del producto, también los que están en 0, con vencido y negativo', async () => {
    const { servicio, sembrar, inv } = crear();
    sembrar('0.00', '2027-09-30');
    inv.sembrarLote({
      id: 'aa000000-0000-4000-8000-000000000002',
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: AMOXICILINA,
      codigoLote: 'VIEJO',
      fechaVencimiento: '2026-12-03',
      cantidadDisponible: '-3.00',
    });
    inv.sembrarLote({
      id: 'aa000000-0000-4000-8000-000000000003',
      clinicaId: CLINICA_A,
      sedeId: SEDE_B,
      productoId: AMOXICILINA,
      codigoLote: 'OTRA-SEDE',
      fechaVencimiento: '2027-01-01',
      cantidadDisponible: '4.00',
    });
    const lotes = await servicio.lotesDelProducto(actor({ sedes: [SEDE_A] }), SEDE_A, AMOXICILINA);
    expect(lotes.map((l) => [l.codigoLote, l.cantidadDisponible, l.vencido, l.negativo])).toEqual([
      ['VIEJO', '-3.00', true, true],
      ['AMX0925', '0.00', false, false],
    ]);
  });

  it('un conteo de 5 en un lote en 0 registra un ajuste POSITIVO de 5 con motivo CONTEO_FISICO', async () => {
    const { servicio, sembrar, saldo } = crear();
    sembrar('0.00');
    const r = await servicio.registrar(actor(), SEDE_A, {
      productoId: AMOXICILINA,
      loteId: LOTE,
      cantidadContada: '5',
      motivo: 'CONTEO_FISICO',
    });
    expect(r).toMatchObject({ tipo: 'POSITIVO', cantidad: '5.00', saldoLote: '5.00' });
    expect(saldo()).toBe('5.00');
  });

  it('lotesDelProducto: producto inexistente o archivado es 404, id mal formado es 400 y la sede debe ser del token', async () => {
    const { servicio } = crear();
    await expect(
      servicio.lotesDelProducto(actor(), SEDE_A, GASAS.replace('3', '9')),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    await expect(servicio.lotesDelProducto(actor(), SEDE_A, 'no-uuid')).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    await expect(servicio.lotesDelProducto(actor(), SEDE_B, AMOXICILINA)).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
  });

  it('lotesDelProducto: un producto de otra clínica no se lista (aislamiento)', async () => {
    const { servicio, productos } = crear();
    const ajeno = producto('e0000000-0000-4000-8000-0000000000b1', CLINICA_B);
    productos.productos.set(ajeno.id, ajeno);
    await expect(servicio.lotesDelProducto(actor(), SEDE_A, ajeno.id)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });
});
