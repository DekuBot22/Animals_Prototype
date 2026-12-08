// Feature M4-008
// Dominio (`leerRecetaEmitida`, `RecetaDispensar`, `ItemPorDispensar`) y caso de uso «Registrar receta
// por dispensar» con el acceso a datos en memoria. Cada escenario, caso límite, FR, BR y decisión de
// diseño de la spec lleva su prueba con su nombre. El caso de uso corre dentro de la transacción del
// inbox: aquí `TransaccionMemoria` la reproduce con rollback real.
import { RegistrarRecetaPorDispensarService } from '../../../src/application/services/dispensacion/registrar-receta-por-dispensar.service';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { RecetaEnConflictoError } from '../../../src/domain/errors/receta-en-conflicto.error';
import { RecetaNoGuardableError } from '../../../src/domain/errors/receta-no-guardable.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import {
  ItemPorDispensar,
  leerRecetaEmitida,
  RecetaDispensar,
} from '../../../src/domain/model/dispensacion/receta-dispensar';
import { TransaccionMemoria } from '../../support/dobles';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';
import {
  AMOXICILINA,
  datosDeReceta,
  generadorSecuencial,
  IBUPROFENO,
  ITEM_1,
  ITEM_2,
  ITEM_3,
  itemDeReceta,
  RECETA_ID,
  SEDE_EMISION,
} from '../../support/receta-emitida';
import {
  AlmacenRecetas,
  RecetaItemsPorDispensarMemoria,
  RecetasPorDispensarMemoria,
} from '../../support/recetas-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const ITEM_PK_1 = 'aa800000-0000-4000-8000-0000000000f1';
const OTRA_RECETA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8daa';
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';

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
      precioBase: '1200',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

function crear() {
  const productos = new AlmacenProductos();
  const recetas = new AlmacenRecetas();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(recetas);
  productos.productos.set(AMOXICILINA, producto(AMOXICILINA));
  const servicio = new RegistrarRecetaPorDispensarService(
    new ProductosMemoria(productos),
    new RecetasPorDispensarMemoria(recetas),
    new RecetaItemsPorDispensarMemoria(recetas),
    { ahora: () => AHORA },
    generadorSecuencial(),
  );
  const registrar = (datos: unknown, clinicaId = CLINICA_A) =>
    transaccion.ejecutar((tx) => servicio.registrar(clinicaId, datos, tx));
  return { productos, recetas, servicio, registrar };
}

describe('M4-008 · Dominio: leerRecetaEmitida', () => {
  it('lee el ejemplo del contrato: receta, mascota, tutor, veterinario, vencimiento e ítems (FR-002)', () => {
    const lectura = leerRecetaEmitida(datosDeReceta());
    expect(lectura).toMatchObject({
      recetaId: RECETA_ID,
      codigo: 'RX-000045',
      sedeId: SEDE_EMISION,
      venceEn: '2026-12-31',
      mascota: { nombre: 'Luna', especieCodigo: 'CANINO' },
      tutor: { nombre: 'Ana Pérez', tipoDocumento: 'CC', numeroDocumento: '1082345678' },
      veterinario: { nombre: 'Dra. Laura Gómez', tarjetaProfesional: 'MV-12345' },
    });
    expect(lectura.emitidaEn.toISOString()).toBe('2026-12-02T04:40:00.000Z');
    expect(lectura.items).toEqual([
      {
        itemId: ITEM_1,
        productoId: AMOXICILINA,
        descripcion: 'Amoxicilina 250 mg tabletas',
        cantidad: '14',
        unidad: 'TABLETA',
        indicaciones: '1 tableta cada 12 horas por 7 días',
      },
    ]);
  });

  it('acepta el ítem sin productoId (ausente o null): es un medicamento externo', () => {
    const sinClave = itemDeReceta();
    delete sinClave.productoId;
    expect(leerRecetaEmitida(datosDeReceta({ items: [sinClave] })).items[0].productoId).toBeNull();
    expect(
      leerRecetaEmitida(datosDeReceta({ items: [itemDeReceta({ productoId: null })] })).items[0]
        .productoId,
    ).toBeNull();
  });

  it('reúne todas las faltas juntas en DATOS_INVALIDOS (nada a medias)', () => {
    let error: unknown;
    try {
      leerRecetaEmitida(
        datosDeReceta({
          recetaId: 'no-es-uuid',
          codigo: '45',
          venceEn: '2026-02-30',
          tutor: { tutorId: 'x', nombre: '', tipoDocumento: 'DNI', numeroDocumento: '1' },
          items: [itemDeReceta({ cantidad: '0' })],
        }),
      );
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DatosInvalidosError);
    const campos = (error as DatosInvalidosError).detalles!.map((d) => d.campo);
    expect(campos).toEqual(
      expect.arrayContaining([
        'recetaId',
        'codigo',
        'venceEn',
        'tutor.tutorId',
        'tutor.nombre',
        'tutor.tipoDocumento',
        'items[0].cantidad',
      ]),
    );
  });

  it.each([
    ['cero', '0'],
    ['negativa', '-1'],
    ['con 3 decimales', '1.234'],
    ['número en lugar de texto', 14],
    ['texto no numérico', 'catorce'],
    ['vacía', ''],
    ['sobre el tope de NUMERIC(10,2)', '100000000'],
  ])('la cantidad %s es DATOS_INVALIDOS (> 0, máx. 2 decimales, como texto)', (_n, cantidad) => {
    expect(() => leerRecetaEmitida(datosDeReceta({ items: [itemDeReceta({ cantidad })] }))).toThrow(
      DatosInvalidosError,
    );
  });

  it('acepta cantidades con 1 o 2 decimales', () => {
    const lectura = leerRecetaEmitida(
      datosDeReceta({
        items: [
          itemDeReceta({ cantidad: '0.5' }),
          itemDeReceta({ itemId: ITEM_2, cantidad: '2.25' }),
        ],
      }),
    );
    expect(lectura.items.map((i) => i.cantidad)).toEqual(['0.5', '2.25']);
  });

  it('una receta sin ítems es DATOS_INVALIDOS (el contrato pide al menos uno)', () => {
    expect(() => leerRecetaEmitida(datosDeReceta({ items: [] }))).toThrow(DatosInvalidosError);
    expect(() => leerRecetaEmitida(datosDeReceta({ items: undefined }))).toThrow(
      DatosInvalidosError,
    );
  });

  it('un itemId repetido dentro del aviso es DATOS_INVALIDOS (items[i].itemId)', () => {
    let error: DatosInvalidosError | undefined;
    try {
      leerRecetaEmitida(datosDeReceta({ items: [itemDeReceta(), itemDeReceta()] }));
    } catch (e) {
      error = e as DatosInvalidosError;
    }
    expect(error?.detalles).toEqual([
      { campo: 'items[1].itemId', problema: 'El ítem está repetido en el aviso' },
    ]);
  });

  it('un productoId que no es uuid (ni nulo) es DATOS_INVALIDOS', () => {
    expect(() =>
      leerRecetaEmitida(datosDeReceta({ items: [itemDeReceta({ productoId: 'amoxi' })] })),
    ).toThrow(DatosInvalidosError);
  });

  it('datos que no son un objeto son DATOS_INVALIDOS', () => {
    expect(() => leerRecetaEmitida(null)).toThrow(DatosInvalidosError);
    expect(() => leerRecetaEmitida([])).toThrow(DatosInvalidosError);
  });
});

describe('M4-008 · Dominio: RecetaDispensar e ItemPorDispensar', () => {
  const lectura = () =>
    leerRecetaEmitida(
      datosDeReceta({
        items: [
          itemDeReceta(),
          itemDeReceta({ itemId: ITEM_2, productoId: null, descripcion: 'Vitamina X' }),
          itemDeReceta({ itemId: ITEM_3, productoId: IBUPROFENO, cantidad: '2.5' }),
        ],
      }),
    );

  it('nace «Pendiente» con todo por dispensar (pendiente = prescrita, dispensada = 0.00)', () => {
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      lectura(),
      new Set([AMOXICILINA]),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    expect(receta.estado).toBe('PENDIENTE');
    expect(
      receta.items.map((i) => [i.cantidadPrescrita, i.cantidadDispensada, i.cantidadPendiente]),
    ).toEqual([
      ['14.00', '0.00', '14.00'],
      ['14.00', '0.00', '14.00'],
      ['2.50', '0.00', '2.50'],
    ]);
  });

  it('el ítem con producto del catálogo es dispensable; el que no está en el catálogo, «se compra afuera» (decisión 2)', () => {
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      lectura(),
      new Set([AMOXICILINA]),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    const [amoxicilina, sinProducto, desconocido] = receta.items;
    expect(amoxicilina).toMatchObject({ productoId: AMOXICILINA, seCompraAfuera: false });
    expect(amoxicilina.dispensable).toBe(true);
    expect(sinProducto).toMatchObject({ productoId: null, seCompraAfuera: true });
    expect(sinProducto.dispensable).toBe(false);
    // IBUPROFENO viene con productoId pero no está en el catálogo de la clínica.
    expect(desconocido).toMatchObject({ productoId: null, seCompraAfuera: true });
    expect(desconocido.dispensable).toBe(false);
    expect(receta.itemsDispensables.map((i) => i.itemId)).toEqual([ITEM_1]);
  });

  it('cada ítem lleva PK propia generada por M4, distinta del itemId de M1 (que se conserva aparte)', () => {
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      lectura(),
      new Set(),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    expect(receta.items.map((i) => i.itemId)).toEqual([ITEM_1, ITEM_2, ITEM_3]);
    expect(new Set(receta.items.map((i) => i.id)).size).toBe(3);
    for (const i of receta.items) expect(i.id).not.toBe(i.itemId);
  });

  it('conserva el orden de los ítems de la receta (orden desde 1)', () => {
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      lectura(),
      new Set(),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    expect(receta.items.map((i) => [i.orden, i.itemId])).toEqual([
      [1, ITEM_1],
      [2, ITEM_2],
      [3, ITEM_3],
    ]);
  });

  it('la receta no tiene sede de dispensación: la sede de emisión es solo un dato (decisión 4)', () => {
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      lectura(),
      new Set(),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    expect(receta.sedeEmisionId).toBe(SEDE_EMISION);
    expect(Object.keys(receta)).not.toContain('sedeDispensacionId');
    expect(Object.keys(receta)).not.toContain('sedeId');
  });

  it('no admite ítems de otra receta o de otra clínica', () => {
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      lectura(),
      new Set(),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    const ajeno = new ItemPorDispensar({
      id: ITEM_PK_1,
      itemId: ITEM_1,
      recetaId: RECETA_ID,
      clinicaId: CLINICA_B,
      orden: 1,
      productoId: null,
      descripcion: 'X',
      unidad: 'U',
      indicaciones: 'Y',
      cantidadPrescrita: '1',
    });
    expect(() => new RecetaDispensar({ ...receta, items: [ajeno] })).toThrow(RangeError);
  });

  it('el ítem rechaza dispensado fuera de rango y prescrita inválida', () => {
    const base = {
      id: ITEM_PK_1,
      itemId: ITEM_1,
      recetaId: RECETA_ID,
      clinicaId: CLINICA_A,
      orden: 1,
      productoId: null,
      descripcion: 'X',
      unidad: 'U',
      indicaciones: 'Y',
      cantidadPrescrita: '4',
    };
    expect(new ItemPorDispensar({ ...base, cantidadDispensada: '1.5' }).cantidadPendiente).toBe(
      '2.50',
    );
    expect(() => new ItemPorDispensar({ ...base, cantidadDispensada: '5' })).toThrow(RangeError);
    expect(() => new ItemPorDispensar({ ...base, cantidadPrescrita: '0' })).toThrow(RangeError);
  });
});

describe('M4-008 · Caso de uso: RegistrarRecetaPorDispensarService', () => {
  it('Escenario «Receta»: con amoxicilina del catálogo queda «Pendiente» con su ítem dispensable', async () => {
    const { recetas, registrar } = crear();
    const resultado = await registrar(datosDeReceta());
    expect(resultado).toEqual({
      recetaId: RECETA_ID,
      yaRegistrada: false,
      items: 1,
      seCompranAfuera: 0,
    });
    expect(recetas.recetas.get(RECETA_ID)).toMatchObject({
      clinicaId: CLINICA_A,
      codigo: 'RX-000045',
      estado: 'PENDIENTE',
      mascotaNombre: 'Luna',
      tutorNombre: 'Ana Pérez',
      veterinarioNombre: 'Dra. Laura Gómez',
      tarjetaProfesional: 'MV-12345',
      venceEn: '2026-12-31',
      recibidaEn: AHORA,
    });
    const [item] = recetas.itemsDe(RECETA_ID);
    expect(item).toMatchObject({
      productoId: AMOXICILINA,
      seCompraAfuera: false,
      dispensable: true,
      cantidadPrescrita: '14.00',
      cantidadPendiente: '14.00',
    });
  });

  it('Escenario «Medicamento externo»: el ítem sin productoId queda «se compra afuera» y no es dispensable', async () => {
    const { recetas, registrar } = crear();
    const resultado = await registrar(
      datosDeReceta({ items: [itemDeReceta({ productoId: null, descripcion: 'Probiótico' })] }),
    );
    expect(resultado).toMatchObject({ items: 1, seCompranAfuera: 1 });
    expect(recetas.itemsDe(RECETA_ID)[0]).toMatchObject({
      productoId: null,
      seCompraAfuera: true,
      dispensable: false,
    });
  });

  it('el mismo itemId en otra receta no choca: cada ítem tiene PK propia y la receta legítima se guarda (auditoría, punto 1)', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta());
    const segunda = await registrar(datosDeReceta({ recetaId: OTRA_RECETA, codigo: 'RX-000046' }));
    expect(segunda).toMatchObject({ yaRegistrada: false, items: 1 });
    const [a] = recetas.itemsDe(RECETA_ID);
    const [b] = recetas.itemsDe(OTRA_RECETA);
    expect(a.itemId).toBe(ITEM_1);
    expect(b.itemId).toBe(ITEM_1);
    expect(a.id).not.toBe(b.id);
    expect(recetas.recetas.size).toBe(2);
  });

  it('el mismo itemId en otra clínica tampoco choca', async () => {
    const { recetas, registrar, productos } = crear();
    productos.productos.set(AMOXICILINA, producto(AMOXICILINA));
    await registrar(datosDeReceta());
    await registrar(datosDeReceta({ recetaId: OTRA_RECETA }), CLINICA_B);
    expect(recetas.items).toHaveLength(2);
  });

  it('decisión de implementación: un itemId repetido dentro del mismo aviso se rechaza como DATOS_INVALIDOS y no guarda nada', async () => {
    const { recetas, registrar } = crear();
    const error = await registrar(
      datosDeReceta({ items: [itemDeReceta(), itemDeReceta({ descripcion: 'Otra' })] }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).detalles).toEqual([
      { campo: 'items[1].itemId', problema: 'El ítem está repetido en el aviso' },
    ]);
    expect(recetas.recetas.size).toBe(0);
    expect(recetas.items).toHaveLength(0);
  });

  it('el doble de ítems reproduce los únicos de la tabla: repetir (clínica, receta, itemId) o la PK falla', async () => {
    const { recetas } = crear();
    const items = new RecetaItemsPorDispensarMemoria(recetas);
    const receta = RecetaDispensar.recibir(
      CLINICA_A,
      leerRecetaEmitida(datosDeReceta()),
      new Set([AMOXICILINA]),
      AHORA,
      generadorSecuencial().nuevoId,
    );
    await items.agregar(receta.items);
    await expect(items.agregar(receta.items)).rejects.toBeInstanceOf(RecetaNoGuardableError);
  });

  it('Escenario «Reenvío»: la misma receta otra vez no se duplica (ni la receta ni sus ítems)', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta());
    const segundo = await registrar(datosDeReceta());
    expect(segundo).toEqual({
      recetaId: RECETA_ID,
      yaRegistrada: true,
      items: 0,
      seCompranAfuera: 0,
    });
    expect(recetas.recetas.size).toBe(1);
    expect(recetas.items).toHaveLength(1);
  });

  it('FR-003 / decisión 1: el reenvío no inserta nada (se detecta por el recetaId antes de tocar el catálogo)', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta());
    const intentos = recetas.insercionesIntentadas;
    await registrar(datosDeReceta());
    expect(recetas.insercionesIntentadas).toBe(intentos);
  });

  it('FR-003 / decisión 1: carrera entre dos avisos con distinto eventoId: el segundo insert pierde por la PK y no duplica ítems', async () => {
    const { recetas, servicio, productos } = crear();
    // Simula que la receta aparece entre la primera revisión y la inserción (la otra transacción ganó).
    const real = new RecetasPorDispensarMemoria(recetas);
    let consultas = 0;
    const conCarrera = new RegistrarRecetaPorDispensarService(
      new ProductosMemoria(productos),
      {
        existe: async (clinicaId, recetaId) => {
          consultas += 1;
          if (consultas === 1) return false; // primera revisión: todavía no estaba
          return real.existe(clinicaId, recetaId);
        },
        insertarSiNoExiste: (receta) => real.insertarSiNoExiste(receta),
      },
      new RecetaItemsPorDispensarMemoria(recetas),
      { ahora: () => AHORA },
      generadorSecuencial('bb800000'),
    );
    const transaccion = new TransaccionMemoria();
    transaccion.registrar(recetas);
    await transaccion.ejecutar((tx) => servicio.registrar(CLINICA_A, datosDeReceta(), tx));
    const resultado = await transaccion.ejecutar((tx) =>
      conCarrera.registrar(CLINICA_A, datosDeReceta(), tx),
    );
    expect(resultado.yaRegistrada).toBe(true);
    expect(recetas.recetas.size).toBe(1);
    expect(recetas.items).toHaveLength(1);
  });

  it('decisión 1: el mismo recetaId en otra clínica no se mezcla: RECETA_EN_CONFLICTO y no se guarda nada', async () => {
    const { recetas, registrar, productos } = crear();
    productos.productos.set(AMOXICILINA, producto(AMOXICILINA, CLINICA_B));
    await registrar(datosDeReceta(), CLINICA_A);
    await expect(registrar(datosDeReceta(), CLINICA_B)).rejects.toBeInstanceOf(
      RecetaEnConflictoError,
    );
    expect(recetas.recetas.get(RECETA_ID)?.clinicaId).toBe(CLINICA_A);
    expect(recetas.items).toHaveLength(1);
  });

  it('decisión 2 / SC-001: un productoId que no existe en el catálogo de la clínica no frena la receta: se guarda «se compra afuera»', async () => {
    const { recetas, registrar } = crear();
    const resultado = await registrar(
      datosDeReceta({
        items: [itemDeReceta(), itemDeReceta({ itemId: ITEM_2, productoId: IBUPROFENO })],
      }),
    );
    expect(resultado).toMatchObject({ items: 2, seCompranAfuera: 1 });
    const [dispensable, afuera] = recetas.itemsDe(RECETA_ID);
    expect(dispensable.dispensable).toBe(true);
    expect(afuera).toMatchObject({ productoId: null, seCompraAfuera: true });
  });

  it('decisión 2: un producto de OTRA clínica no existe para esta clínica: el ítem se compra afuera', async () => {
    const { recetas, registrar, productos } = crear();
    productos.productos.set(AMOXICILINA, producto(AMOXICILINA, CLINICA_B));
    await registrar(datosDeReceta(), CLINICA_A);
    expect(recetas.itemsDe(RECETA_ID)[0].seCompraAfuera).toBe(true);
  });

  it('decisión 2: una receta con todos los ítems externos igual se guarda y queda «Pendiente»', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta({ items: [itemDeReceta({ productoId: null })] }));
    expect(recetas.recetas.get(RECETA_ID)?.estado).toBe('PENDIENTE');
  });

  it('decisión 3: un ítem con producto archivado se guarda dispensable', async () => {
    const { recetas, registrar, productos } = crear();
    const archivado = producto(AMOXICILINA).archivar(AHORA);
    expect(archivado.estado).toBe('ARCHIVADO');
    productos.productos.set(AMOXICILINA, archivado);
    await registrar(datosDeReceta());
    expect(recetas.itemsDe(RECETA_ID)[0]).toMatchObject({
      productoId: AMOXICILINA,
      seCompraAfuera: false,
      dispensable: true,
    });
  });

  it('caso límite: la receta se puede dispensar en cualquier sede de la clínica (se guarda la de emisión como dato, sin restricción)', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta());
    const fila = recetas.recetas.get(RECETA_ID)!;
    expect(fila.sedeEmisionId).toBe(SEDE_EMISION);
    // Quien dispense desde otra sede encuentra la receta con solo la clínica: el puerto no recibe sede.
    expect(await new RecetasPorDispensarMemoria(recetas).existe(CLINICA_A, RECETA_ID)).toBe(true);
    expect(new RecetasPorDispensarMemoria(recetas).existe.length).toBe(2);
  });

  it('una receta ya vencida también se guarda (SC-001: el 100% aparece en farmacia; M4-009 decide si se entrega)', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta({ venceEn: '2026-01-01' }));
    expect(recetas.recetas.get(RECETA_ID)?.venceEn).toBe('2026-01-01');
  });

  it('todo o nada: si falla guardar los ítems, no queda la receta (rollback) y el aviso se puede reintentar', async () => {
    const { recetas, registrar } = crear();
    recetas.fallosDeItemsPendientes = 1;
    await expect(registrar(datosDeReceta())).rejects.toThrow('simulado');
    expect(recetas.recetas.size).toBe(0);
    expect(recetas.items).toHaveLength(0);
    await registrar(datosDeReceta());
    expect(recetas.recetas.size).toBe(1);
    expect(recetas.items).toHaveLength(1);
  });

  it('un aviso inválido no guarda nada y lanza DATOS_INVALIDOS', async () => {
    const { recetas, registrar } = crear();
    await expect(registrar(datosDeReceta({ codigo: 'malo' }))).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(recetas.recetas.size).toBe(0);
  });

  it('BR-001: guarda lo que dispensar necesita (mascota, tutor, veterinario, vencimiento, ítems) y solo eso', async () => {
    const { recetas, registrar } = crear();
    await registrar(datosDeReceta());
    expect(Object.keys(recetas.recetas.get(RECETA_ID)!).sort()).toEqual(
      [
        'id',
        'clinicaId',
        'codigo',
        'sedeEmisionId',
        'atencionId',
        'mascotaId',
        'mascotaNombre',
        'especieCodigo',
        'tutorId',
        'tutorNombre',
        'tutorTipoDocumento',
        'tutorNumeroDocumento',
        'veterinarioNombre',
        'tarjetaProfesional',
        'emitidaEn',
        'venceEn',
        'recibidaEn',
        'estado',
      ].sort(),
    );
  });
});
