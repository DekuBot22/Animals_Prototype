// Feature M4-006
// Dominio y caso de uso del servicio S-M4-01 «Consultar productos y existencias» con el acceso a datos
// en memoria y reloj fijo (nunca la hora real).
import { ConsultarProductosYExistenciasService } from '../../../src/application/services/inventario/consultar-productos-y-existencias.service';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import { consolidarExistencia } from '../../../src/domain/model/inventario/existencia-disponible';
import { Lote } from '../../../src/domain/model/inventario/lote';
import {
  consolidarProductoConExistencia,
  tieneExistencia,
} from '../../../src/domain/model/inventario/producto-con-existencia';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { LotesDeSedeMemoria } from '../../support/consultas-inventario-memoria';
import { AlmacenInventario } from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z'); // 10:30 del 4 de diciembre en Bogotá
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const AMOXICILINA = 'e0000000-0000-4000-8000-000000000001';
const GASAS = 'e0000000-0000-4000-8000-000000000003';
const DE_OTRA_CLINICA = 'e0000000-0000-4000-8000-000000000009';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: 'd0000000-0000-4000-8000-000000000001',
  clinicaId: CLINICA_A,
  nombre: 'Ana',
  roles: ['VETERINARIO'],
  sedes: [SEDE_A],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

let contador = 0;
const loteDe = (
  codigo: string,
  vence: string | null,
  cantidad: string,
  productoId = AMOXICILINA,
  sedeId = SEDE_A,
  clinicaId = CLINICA_A,
) =>
  new Lote({
    id: `aa000000-0000-4000-8000-${String(++contador).padStart(12, '0')}`,
    clinicaId,
    sedeId,
    productoId,
    codigoLote: codigo,
    fechaVencimiento: vence,
    cantidadDisponible: cantidad,
    esTecnico: vence === null,
    creadoEn: AHORA,
  });

const productoDe = (id: string, nombre: string, categoria = 'MEDICAMENTO', clinicaId = CLINICA_A) =>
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
      precioBase: '1500.5',
      categoriaImpuesto: 'GENERAL',
    },
    AHORA,
  );

describe('dominio: producto con existencia (S-M4-01)', () => {
  const HOY = '2026-12-04';
  const amox = productoDe(AMOXICILINA, 'Amoxicilina');

  it('FR-002: la existencia suma los lotes no vencidos (con negativos y SIN-LOTE); los lotes ofrecidos son los no vencidos y reales, con saldo positivo en FEFO y los agotados o negativos al final', () => {
    const lotes = [
      loteDe('VIEJO', '2026-11-30', '7.00'),
      loteDe('B', '2027-03-31', '60.00'),
      loteDe('NEG', '2026-12-15', '-3.00'),
      loteDe('SIN-LOTE', null, '5.50'),
      loteDe('A', '2026-12-31', '20.00'),
      loteDe('CERO', '2026-12-10', '0.00'),
    ];
    const r = consolidarProductoConExistencia(amox, lotes, HOY);
    expect(r.existenciaSede).toBe('82.50'); // 60 - 3 + 5.5 + 20
    expect(r.lotes.map((l) => l.codigoLote)).toEqual(['A', 'B', 'CERO', 'NEG']);
    expect(r.lotes.map((l) => l.cantidadDisponible)).toEqual(['20.00', '60.00', '0.00', '-3.00']);
    expect(Object.keys(r.lotes[0]).sort()).toEqual([
      'cantidadDisponible',
      'codigoLote',
      'fechaVencimiento',
      'loteId',
    ]);
  });

  it('la existencia es la misma «existencia disponible» de M4-004 (se reutiliza su cálculo)', () => {
    const lotes = [
      loteDe('A', '2027-01-01', '0.10'),
      loteDe('B', '2027-01-02', '0.20'),
      loteDe('X', '2026-01-01', '9.00'),
      loteDe('SIN-LOTE', null, '-1.05'),
    ];
    expect(consolidarProductoConExistencia(amox, lotes, HOY).existenciaSede).toBe(
      consolidarExistencia(lotes, HOY).existencia,
    );
    expect(consolidarProductoConExistencia(amox, lotes, HOY).existenciaSede).toBe('-0.75');
  });

  it('el lote que vence hoy todavía se ofrece y suma; el que venció ayer no', () => {
    const r = consolidarProductoConExistencia(
      amox,
      [loteDe('HOY', '2026-12-04', '4.00'), loteDe('AYER', '2026-12-03', '9.00')],
      HOY,
    );
    expect(r.existenciaSede).toBe('4.00');
    expect(r.lotes.map((l) => l.codigoLote)).toEqual(['HOY']);
  });

  it('sin lotes la existencia es 0.00 y la lista de lotes es vacía; tieneExistencia exige más de 0', () => {
    const vacio = consolidarProductoConExistencia(amox, [], HOY);
    expect(vacio).toMatchObject({ existenciaSede: '0.00', lotes: [] });
    expect(tieneExistencia(vacio)).toBe(false);
    expect(
      tieneExistencia(
        consolidarProductoConExistencia(amox, [loteDe('A', '2027-01-01', '0.01')], HOY),
      ),
    ).toBe(true);
    expect(
      tieneExistencia(
        consolidarProductoConExistencia(amox, [loteDe('A', '2027-01-01', '-5')], HOY),
      ),
    ).toBe(false);
  });
});

describe('caso de uso: consultar productos y existencias', () => {
  let productos: AlmacenProductos;
  let inventario: AlmacenInventario;
  let ahora: Date;
  let servicio: ConsultarProductosYExistenciasService;
  const poner = (...ps: Producto[]) => ps.forEach((p) => productos.productos.set(p.id, p));
  const sembrar = (...ls: Lote[]) => ls.forEach((l) => inventario.lotes.set(l.id, l));

  beforeEach(() => {
    productos = new AlmacenProductos();
    inventario = new AlmacenInventario();
    ahora = AHORA;
    servicio = new ConsultarProductosYExistenciasService(
      new ProductosMemoria(productos),
      new LotesDeSedeMemoria(inventario),
      { ahora: () => ahora },
    );
    poner(
      productoDe(AMOXICILINA, 'Amoxicilina'),
      productoDe(GASAS, 'Gasas', 'INSUMO'),
      productoDe(DE_OTRA_CLINICA, 'Amoxicilina ajena', 'MEDICAMENTO', CLINICA_B),
    );
  });

  it('Búsqueda: «amox» → el producto con su existencia y los dos lotes vigentes en FEFO; el vencido no aparece', async () => {
    sembrar(
      loteDe('B', '2027-03-31', '60.00'),
      loteDe('A', '2026-12-31', '20.00'),
      loteDe('VIEJO', '2026-12-03', '9.00'),
    );
    const r = await servicio.consultar(actor(), SEDE_A, { q: 'amox' });
    expect(r).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect(r.items[0]).toMatchObject({
      productoId: AMOXICILINA,
      precioBase: '1500.50',
      existenciaSede: '80.00',
    });
    expect(r.items[0].lotes.map((l) => l.codigoLote)).toEqual(['A', 'B']);
  });

  it('Lote agotado: un lote vigente con 0 aparece al final con cantidad 0', async () => {
    sembrar(loteDe('CERO', '2026-12-10', '0.00'), loteDe('TARDE', '2027-06-30', '40.00'));
    const v = await servicio.detalle(actor(), SEDE_A, AMOXICILINA);
    expect(v.lotes.map((l) => [l.codigoLote, l.cantidadDisponible])).toEqual([
      ['TARDE', '40.00'],
      ['CERO', '0.00'],
    ]);
  });

  it('Otra sede: una sede que no está entre las del usuario → SedeNoPermitidaError (lista y detalle)', async () => {
    await expect(servicio.consultar(actor(), SEDE_B, {})).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
    await expect(servicio.detalle(actor(), SEDE_B, AMOXICILINA)).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
  });

  it('No existe: un producto de otra clínica, uno inexistente y un id que no es uuid → ProductoNoEncontradoError', async () => {
    for (const id of [DE_OTRA_CLINICA, 'e0000000-0000-4000-8000-0000000000ff', 'abc']) {
      await expect(servicio.detalle(actor(), SEDE_A, id)).rejects.toBeInstanceOf(
        ProductoNoEncontradoError,
      );
    }
    const lista = await servicio.consultar(actor(), SEDE_A, { q: 'ajena' });
    expect(lista.items).toEqual([]);
  });

  it('Los productos archivados no aparecen: ni en la lista (con o sin filtros) ni en el detalle', async () => {
    sembrar(loteDe('A', '2027-01-01', '5.00'));
    const amox = productos.productos.get(AMOXICILINA)!;
    productos.productos.set(AMOXICILINA, amox.archivar(AHORA));
    const lista = await servicio.consultar(actor(), SEDE_A, {});
    expect(lista.items.map((i) => i.productoId)).toEqual([GASAS]);
    expect(
      (await servicio.consultar(actor(), SEDE_A, { soloConExistencia: 'true' })).items,
    ).toEqual([]);
    await expect(servicio.detalle(actor(), SEDE_A, AMOXICILINA)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });

  it('un token sin clínica es PROHIBIDO', async () => {
    await expect(servicio.consultar(actor({ clinicaId: null }), SEDE_A, {})).rejects.toBeInstanceOf(
      ProhibidoError,
    );
  });

  it('«vencido» se decide con el día local de la clínica: a las 22:30 del 4 de dic en Bogotá (03:30Z del 5) el lote que vence el 4 todavía sirve; a las 00:30 del 5, no', async () => {
    sembrar(loteDe('HOY', '2026-12-04', '4.00'));
    ahora = new Date('2026-12-05T03:30:00.000Z');
    expect((await servicio.detalle(actor(), SEDE_A, AMOXICILINA)).existenciaSede).toBe('4.00');
    ahora = new Date('2026-12-05T05:30:00.000Z');
    const v = await servicio.detalle(actor(), SEDE_A, AMOXICILINA);
    expect(v).toMatchObject({ existenciaSede: '0.00', lotes: [] });
  });

  it('solo se ven los lotes de la sede indicada y de la clínica del token', async () => {
    sembrar(
      loteDe('S-A', '2027-01-01', '10.00'),
      loteDe('S-B', '2027-01-01', '99.00', AMOXICILINA, SEDE_B),
      loteDe('AJENO', '2027-01-01', '777.00', AMOXICILINA, SEDE_A, CLINICA_B),
    );
    const a = await servicio.detalle(actor({ sedes: [SEDE_A, SEDE_B] }), SEDE_A, AMOXICILINA);
    const b = await servicio.detalle(actor({ sedes: [SEDE_A, SEDE_B] }), SEDE_B, AMOXICILINA);
    expect([a.existenciaSede, b.existenciaSede]).toEqual(['10.00', '99.00']);
  });

  it('FR-003: filtra por texto, categoría y solo con existencia (que ignora los vencidos y los negativos)', async () => {
    sembrar(
      loteDe('A', '2027-01-01', '5.00'),
      loteDe('VIEJO', '2026-01-01', '50.00', GASAS),
      loteDe('NEG', '2027-01-01', '-2.00', GASAS),
    );
    const nombres = async (c: object) =>
      (await servicio.consultar(actor(), SEDE_A, c)).items.map((i) => i.nombre);
    expect(await nombres({ q: ' GASAS ' })).toEqual(['Gasas']);
    expect(await nombres({ categoria: 'MEDICAMENTO' })).toEqual(['Amoxicilina']);
    expect(await nombres({ soloConExistencia: 'false' })).toEqual(['Amoxicilina', 'Gasas']);
    expect(await nombres({ soloConExistencia: true })).toEqual(['Amoxicilina']);
    expect(await nombres({ soloConExistencia: 'true', categoria: 'INSUMO' })).toEqual([]);
  });

  it('«solo con existencia» recorre todos los productos (más de 100) y pagina sobre lo filtrado', async () => {
    for (let n = 1; n <= 250; n += 1) {
      const id = `e1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
      poner(productoDe(id, `Prod ${String(n).padStart(3, '0')}`, 'ACCESORIO'));
      if (n % 5 === 0) sembrar(loteDe(`L${n}`, '2027-01-01', '3.00', id));
    }
    const p1 = await servicio.consultar(actor(), SEDE_A, {
      soloConExistencia: 'true',
      tamanoPagina: 20,
      pagina: 1,
    });
    expect(p1.total).toBe(50);
    expect(p1.items).toHaveLength(20);
    const p3 = await servicio.consultar(actor(), SEDE_A, {
      soloConExistencia: 'true',
      tamanoPagina: 20,
      pagina: 3,
    });
    expect(p3.items).toHaveLength(10);
    expect(p3.items[0].nombre).toBe('Prod 205');
  });

  it('Máximo 100 resultados por página: tamanoPagina 101, 0 o texto, y pagina 0 son DATOS_INVALIDOS; 100 es válido; las faltas se juntan', async () => {
    for (const mala of [
      { tamanoPagina: 101 },
      { tamanoPagina: 0 },
      { tamanoPagina: 'x' },
      { pagina: 0 },
    ]) {
      await expect(servicio.consultar(actor(), SEDE_A, mala)).rejects.toBeInstanceOf(
        DatosInvalidosError,
      );
    }
    await expect(servicio.consultar(actor(), SEDE_A, { tamanoPagina: 100 })).resolves.toMatchObject(
      {
        tamanoPagina: 100,
      },
    );
    try {
      await servicio.consultar(actor(), SEDE_A, {
        q: 'x'.repeat(101),
        categoria: 'ZZZ',
        soloConExistencia: 'tal',
        tamanoPagina: 500,
      });
      fail('debía lanzar');
    } catch (error) {
      expect((error as DatosInvalidosError).detalles?.map((d) => d.campo).sort()).toEqual([
        'categoria',
        'q',
        'soloConExistencia',
        'tamanoPagina',
      ]);
    }
  });

  it('BR-001: solo lee: no llama a ningún método de escritura de los productos ni cambia los lotes', async () => {
    sembrar(loteDe('A', '2027-01-01', '5.00'));
    const repo = new ProductosMemoria(productos);
    const escritura = [jest.spyOn(repo, 'crear'), jest.spyOn(repo, 'guardar')];
    const lotes = new LotesDeSedeMemoria(inventario);
    expect(
      Object.getOwnPropertyNames(Object.getPrototypeOf(lotes)).filter((m) => m !== 'constructor'),
    ).toEqual(['listarDe']);
    const antes = JSON.stringify([...inventario.lotes.values()]);
    const s = new ConsultarProductosYExistenciasService(repo, lotes, { ahora: () => AHORA });
    await s.consultar(actor(), SEDE_A, { soloConExistencia: 'true' });
    await s.detalle(actor(), SEDE_A, AMOXICILINA);
    escritura.forEach((e) => expect(e).not.toHaveBeenCalled());
    expect(JSON.stringify([...inventario.lotes.values()])).toBe(antes);
    expect(Object.keys(s).length).toBe(3);
  });
});
