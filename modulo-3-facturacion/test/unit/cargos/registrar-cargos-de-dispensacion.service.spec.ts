// Feature M3-006
import { RegistrarCargosDeDispensacionService } from '../../../src/application/services/cargos/registrar-cargos-de-dispensacion.service';
import { SobreEventoInvalidoError } from '../../../src/domain/errors/error-dominio';
import type { Cargo } from '../../../src/domain/model/cargos/cargo';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { leerDispensacion } from '../../../src/infrastructure/adapters/in/messaging/cargos/leer-dispensacion';
import { avisoDispensacion } from '../../support/productos-dispensados';

const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
const otraLinea = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function preparar() {
  const insertar = jest.fn(async (_cargos: readonly Cargo[], _tx: ContextoTransaccion) => {});
  const servicio = new RegistrarCargosDeDispensacionService({ insertar });
  return { insertar, servicio, dispensacion: leerDispensacion(avisoDispensacion()) };
}

describe('Validación de la dispensación', () => {
  it.each([
    ['moduloOrigen', 'PACIENTES'],
    ['moduloOrigen', 'AGENDA'],
    ['version', 2],
    ['datos', null],
    ['datos.dispensacionId', 'x'],
    ['datos.dispensacionId', undefined],
    ['datos.sedeId', null],
    ['datos.sedeId', 'x'],
    ['datos.dispensadaEn', '2026-12-02T08:30:00'],
    ['datos.dispensadaEn', '2026-02-30T08:30:00Z'],
    ['datos.dispensadaEn', 12],
    ['datos.mascota', null],
    ['datos.tutor', []],
    ['datos.mascota.mascotaId', 'x'],
    ['datos.tutor.tutorId', 123],
    ['datos.mascota.nombre', '  '],
    ['datos.tutor.nombre', null],
    ['datos.tutor.numeroDocumento', '  '],
    ['datos.tutor.tipoDocumento', 'TI'],
    ['datos.items', []],
    ['datos.items', {}],
    ['datos.items', null],
    ['datos.items.0', null],
    // Carácter nulo en cada campo de texto: PostgreSQL no lo guarda.
    ['datos.mascota.nombre', 'Lu\u0000na'],
    ['datos.tutor.nombre', '\u0000'],
    ['datos.tutor.numeroDocumento', '1082\u0000345678'],
    ['datos.items.0.nombre', 'Amoxicilina\u0000'],
  ] as const)('rechaza %s con %p', (ruta, valor) => {
    const aviso = avisoDispensacion();
    const campos = ruta.split('.');
    const ultimo = campos.pop()!;
    let objeto: Record<string, unknown> = aviso;
    for (const campo of campos) objeto = objeto[campo] as Record<string, unknown>;
    objeto[ultimo] = valor;
    expect(() => leerDispensacion(aviso)).toThrow(SobreEventoInvalidoError);
  });

  it.each([
    ['lineaId', 'x'],
    ['lineaId', undefined],
    ['nombre', '  '],
    ['nombre', 3],
    ['categoriaImpuesto', 'OTRO'],
    ['cantidad', 14],
    ['cantidad', '0'],
    ['cantidad', '-1'],
    ['cantidad', '1.001'],
    ['cantidad', '100000000'],
    ['cantidad', '1e2'],
    ['precioBase', 1200],
    ['precioBase', '-0.01'],
    ['precioBase', '0.005'],
    ['precioBase', '10000000000'],
  ] as const)('rechaza en la línea %s con %p', (campo, valor) => {
    const aviso = avisoDispensacion();
    Object.assign(aviso.datos.items[0], { [campo]: valor });
    expect(() => leerDispensacion(aviso)).toThrow(SobreEventoInvalidoError);
  });

  it('rechaza líneas repetidas aunque cambien las mayúsculas del identificador', () => {
    const aviso = avisoDispensacion();
    aviso.datos.items.push({
      ...aviso.datos.items[0],
      lineaId: aviso.datos.items[0].lineaId.toUpperCase(),
    });
    expect(() => leerDispensacion(aviso)).toThrow(SobreEventoInvalidoError);
  });

  it('conserva los textos, acepta los límites y omite los campos que no describen el cargo', () => {
    const aviso = avisoDispensacion();
    Object.assign(aviso.datos, { recetaId: 0, recetaCodigo: null });
    Object.assign(aviso.datos.items[0], {
      productoId: 0,
      loteId: null,
      codigoLote: null,
      unidad: null,
      cantidad: '99999999.99',
      precioBase: '0',
    });
    Object.assign(aviso.datos.mascota, { nombre: ' Luna ' });
    const dispensacion = leerDispensacion(aviso);
    expect(dispensacion.mascota.nombre).toBe(' Luna ');
    expect(dispensacion.items[0]).toEqual({
      lineaId: aviso.datos.items[0].lineaId,
      nombre: 'Amoxicilina 250 mg tabletas',
      cantidad: '99999999.99',
      precioBase: '0',
      categoriaImpuesto: 'EXCLUIDO',
    });
    for (const documento of ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT']) {
      aviso.datos.tutor.tipoDocumento = documento;
      expect(leerDispensacion(aviso).tutor.tipoDocumento).toBe(documento);
    }
  });
});

describe('Registrar cargos de dispensación', () => {
  it('Cargo: 14 tabletas a 1200 dejan un cargo PRODUCTO sin recargo en la cuenta del tutor', async () => {
    const { insertar, servicio, dispensacion } = preparar();
    await servicio.registrar(dispensacion, tx);
    expect(insertar).toHaveBeenCalledTimes(1);
    expect(insertar.mock.calls[0][1]).toBe(tx);
    expect(insertar.mock.calls[0][0]).toEqual([
      {
        clinicaId: '0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55',
        sedeId: '5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a',
        origen: 'DISPENSACION',
        origenId: 'b1c2d3e4-f5a6-4b7c-9d8e-0f1a2b3c4d5e',
        origenLinea: 'c2d3e4f5-a6b7-4c8d-8e9f-1a2b3c4d5e6f',
        tipo: 'PRODUCTO',
        hospitalizacionId: null,
        tutorId: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
        tutorNombre: 'Ana Pérez',
        tutorTipoDocumento: 'CC',
        tutorNumeroDocumento: '1082345678',
        mascotaId: '9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d',
        mascotaNombre: 'Luna',
        codigo: null,
        descripcion: 'Amoxicilina 250 mg tabletas',
        cantidad: '14',
        precioUnitario: '1200.00',
        categoriaServicio: null,
        categoriaImpuesto: 'EXCLUIDO',
        recargoTipo: null,
        recargoPorcentaje: null,
        recargoValor: null,
        fechaServicio: new Date('2026-12-02T13:30:00Z'),
        estado: 'PENDIENTE',
      },
    ]);
  });

  it('T014 el producto no lleva recargo ni categoría de servicio, sea de noche o no', async () => {
    const aviso = avisoDispensacion();
    aviso.datos.dispensadaEn = '2026-12-02T23:30:00-05:00';
    const { insertar, servicio } = preparar();
    await servicio.registrar(leerDispensacion(aviso), tx);
    expect(insertar.mock.calls[0][0][0]).toMatchObject({
      tipo: 'PRODUCTO',
      categoriaServicio: null,
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
      fechaServicio: new Date('2026-12-03T04:30:00Z'),
    });
  });

  it('crea un cargo por línea, en un solo lote ordenado por origen_linea', async () => {
    const { insertar, servicio, dispensacion } = preparar();
    dispensacion.items.push({
      ...dispensacion.items[0],
      lineaId: otraLinea,
      nombre: 'Segundo producto',
    });
    await servicio.registrar(dispensacion, tx);
    expect(insertar).toHaveBeenCalledTimes(1);
    expect(insertar.mock.calls[0][0].map((f) => f.origenLinea)).toEqual([
      otraLinea,
      dispensacion.items[0].lineaId,
    ]);
  });

  it('Dispensación parcial: dos entregas de la misma receta no comparten clave natural', async () => {
    const { insertar, servicio } = preparar();
    const segunda = avisoDispensacion();
    segunda.datos.dispensacionId = otraLinea;
    await servicio.registrar(leerDispensacion(avisoDispensacion()), tx);
    await servicio.registrar(leerDispensacion(segunda), tx);
    const claves = insertar.mock.calls.flatMap(([filas]) =>
      filas.map((f) => [f.origen, f.origenId, f.origenLinea].join('|')),
    );
    expect(new Set(claves).size).toBe(2);
  });

  it.each([
    ['1200.00', '14'],
    ['0', '1'],
  ])(
    'precio %s y cantidad %s se copian tal como llegan (sin redondeo)',
    async (precio, cantidad) => {
      const aviso = avisoDispensacion();
      Object.assign(aviso.datos.items[0], { precioBase: precio, cantidad });
      const { insertar, servicio } = preparar();
      await servicio.registrar(leerDispensacion(aviso), tx);
      expect(insertar.mock.calls[0][0][0]).toMatchObject({ precioUnitario: precio, cantidad });
    },
  );

  describe('Importe máximo de la línea (numeric(12,2))', () => {
    it('rechaza una línea de 6000000000.00 × 2 antes de insertar, con su mensaje', async () => {
      const { insertar, servicio, dispensacion } = preparar();
      Object.assign(dispensacion.items[0], { cantidad: '2', precioBase: '6000000000.00' });
      const error = await servicio.registrar(dispensacion, tx).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SobreEventoInvalidoError);
      expect((error as Error).message).toBe(
        `La línea ${dispensacion.items[0].lineaId} excede el importe máximo permitido.`,
      );
      expect(insertar).not.toHaveBeenCalled();
    });
    it('una línea que se desborda deja sin cargos a las demás del mismo aviso', async () => {
      const { insertar, servicio, dispensacion } = preparar();
      dispensacion.items.push({
        ...dispensacion.items[0],
        lineaId: otraLinea,
        cantidad: '2',
        precioBase: '6000000000.00',
      });
      await expect(servicio.registrar(dispensacion, tx)).rejects.toThrow(SobreEventoInvalidoError);
      expect(insertar).not.toHaveBeenCalled();
    });
    it('acepta exactamente 9999999999.99', async () => {
      const { insertar, servicio, dispensacion } = preparar();
      Object.assign(dispensacion.items[0], { cantidad: '3', precioBase: '3333333333.33' });
      await servicio.registrar(dispensacion, tx);
      expect(insertar.mock.calls[0][0][0]).toMatchObject({ precioUnitario: '3333333333.33' });
    });
    it('rechaza un centavo más', async () => {
      const { insertar, servicio, dispensacion } = preparar();
      Object.assign(dispensacion.items[0], { cantidad: '1', precioBase: '9999999999.99' });
      await servicio.registrar(dispensacion, tx);
      Object.assign(dispensacion.items[0], { cantidad: '1.01' });
      await expect(servicio.registrar(dispensacion, tx)).rejects.toThrow(SobreEventoInvalidoError);
      expect(insertar).toHaveBeenCalledTimes(1);
    });
  });

  it('propaga un fallo transitorio de acceso a datos', async () => {
    const { insertar, servicio, dispensacion } = preparar();
    insertar.mockRejectedValueOnce(new Error('Sin conexión'));
    await expect(servicio.registrar(dispensacion, tx)).rejects.toThrow('Sin conexión');
  });
});
