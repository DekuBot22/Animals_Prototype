// Feature M1-002
// Dominio de los servicios clínicos: precio como decimal exacto, precios por tamaño con su regla de
// resolución (FR-005), validaciones de FR-002 y detección del cambio de precio (FR-003).
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { PrecioInvalidoError } from '../../../src/domain/errors/precio-invalido.error';
import { HistorialPrecio } from '../../../src/domain/model/catalogos/historial-precio';
import { PrecioBase } from '../../../src/domain/model/catalogos/precio-base';
import { PreciosPorTamano } from '../../../src/domain/model/catalogos/precios-por-tamano';
import { ServicioClinico } from '../../../src/domain/model/catalogos/servicio-clinico';

const base = {
  id: 's-1',
  clinicaId: 'c-1',
  codigo: 'CONS-GEN',
  nombre: 'Consulta general',
  categoria: 'CONSULTA',
  duracionMin: 30,
  agendable: true,
  precioBase: '60000',
  categoriaImpuesto: 'GENERAL',
};
const crear = (cambios: Record<string, unknown> = {}) =>
  ServicioClinico.crear({ ...base, ...cambios });
const detallesDe = (fn: () => unknown): string[] => {
  try {
    fn();
  } catch (error) {
    return ((error as DatosInvalidosError).detalles ?? []).map((d) => d.campo);
  }
  return [];
};

describe('PrecioBase (NFR-002: decimales exactos)', () => {
  it('acepta texto decimal >= 0 con hasta 2 decimales y lo normaliza a 2 decimales', () => {
    expect(PrecioBase.de('60000').valor).toBe('60000.00');
    expect(PrecioBase.de('0').valor).toBe('0.00');
    expect(PrecioBase.de('0.10').valor).toBe('0.10');
    expect(PrecioBase.de('9999999999.99').valor).toBe('9999999999.99');
  });

  it.each([
    '-1',
    '10.123',
    '',
    'abc',
    '1e3',
    ' 5',
    '10000000000.00',
    60000,
    0.1,
    null,
    undefined,
    {},
  ])('rechaza %p con PRECIO_INVALIDO', (valor) => {
    expect(() => PrecioBase.de(valor)).toThrow(PrecioInvalidoError);
  });

  it('compara por valor y sin errores de coma flotante', () => {
    expect(PrecioBase.de('0.10').igual(PrecioBase.de('0.1'))).toBe(true);
    expect(PrecioBase.de('0.1').igual(PrecioBase.de('0.20'))).toBe(false);
    expect(PrecioBase.de('0.10').valor).not.toBe(String(0.1 + 0.2));
  });
});

describe('PreciosPorTamano (FR-005)', () => {
  const precioBase = PrecioBase.de('50000');
  const porTamano = PreciosPorTamano.de({ GRANDE: '70000', PEQUENO: '40000.5' });

  it('un perro grande usa el precio de GRANDE', () => {
    expect(porTamano.resolverPrecio(precioBase, 'GRANDE').valor).toBe('70000.00');
  });

  it('si el tamaño no tiene precio propio (o no hay tamaño) se usa el precio base', () => {
    expect(porTamano.resolverPrecio(precioBase, 'MEDIANO').valor).toBe('50000.00');
    expect(porTamano.resolverPrecio(precioBase, 'GIGANTE').valor).toBe('50000.00');
    expect(porTamano.resolverPrecio(precioBase, 'NO_APLICA').valor).toBe('50000.00');
    expect(porTamano.resolverPrecio(precioBase, null).valor).toBe('50000.00');
    expect(porTamano.resolverPrecio(precioBase, undefined).valor).toBe('50000.00');
    expect(PreciosPorTamano.vacio().resolverPrecio(precioBase, 'GRANDE').valor).toBe('50000.00');
  });

  it('un precio por tamaño de 0 es válido y gana sobre el precio base', () => {
    expect(PreciosPorTamano.de({ PEQUENO: '0' }).resolverPrecio(precioBase, 'PEQUENO').valor).toBe(
      '0.00',
    );
  });

  it('aObjeto solo trae los tamaños con precio, en orden fijo y con 2 decimales', () => {
    expect(porTamano.aObjeto()).toEqual({ PEQUENO: '40000.50', GRANDE: '70000.00' });
    expect(Object.keys(porTamano.aObjeto())).toEqual(['PEQUENO', 'GRANDE']);
  });

  it('un tamaño desconocido es DATOS_INVALIDOS y un importe malo es PRECIO_INVALIDO con su campo', () => {
    expect(detallesDe(() => PreciosPorTamano.de({ ENORME: '1' }))).toEqual([
      'preciosPorTamano.ENORME',
    ]);
    expect(() => PreciosPorTamano.de({ GRANDE: '-5' })).toThrow(PrecioInvalidoError);
    expect(() => PreciosPorTamano.de({ GRANDE: 70000 })).toThrow(PrecioInvalidoError);
    expect(() => PreciosPorTamano.de([])).toThrow(DatosInvalidosError);
    expect(() => PreciosPorTamano.de('x')).toThrow(DatosInvalidosError);
  });

  it('null o ausente es sin precios por tamaño; igual compara por valor', () => {
    expect(PreciosPorTamano.de(null).aObjeto()).toEqual({});
    expect(PreciosPorTamano.de(undefined).aObjeto()).toEqual({});
    expect(
      PreciosPorTamano.de({ GRANDE: '1' }).igual(PreciosPorTamano.de({ GRANDE: '1.00' })),
    ).toBe(true);
    expect(PreciosPorTamano.de({ GRANDE: '1' }).igual(PreciosPorTamano.de({ MEDIANO: '1' }))).toBe(
      false,
    );
    expect(PreciosPorTamano.de({ GRANDE: '1' }).igual(PreciosPorTamano.vacio())).toBe(false);
  });
});

describe('ServicioClinico (FR-001, FR-002)', () => {
  it('nace activo, sin archivar, en versión 1 y con precio normalizado', () => {
    const s = crear();
    expect(s).toMatchObject({
      codigo: 'CONS-GEN',
      activo: true,
      archivadoEn: null,
      version: 1,
      requiereConsentimiento: false,
    });
    expect(s.precioBase.valor).toBe('60000.00');
  });

  it.each([5, 30, 480])('acepta la duración %p', (duracionMin) => {
    expect(crear({ duracionMin }).duracionMin).toBe(duracionMin);
  });

  it.each([0, 4, 7, 12, 485, 481, -5, 30.5, '30', null])(
    'rechaza la duración %p',
    (duracionMin) => {
      expect(detallesDe(() => crear({ duracionMin }))).toEqual(['duracionMin']);
    },
  );

  it.each(['A', 'cons-gen', 'CONS GEN', 'CONS_GEN', 'A'.repeat(21), '', null])(
    'rechaza el código %p',
    (codigo) => {
      expect(detallesDe(() => crear({ codigo }))).toEqual(['codigo']);
    },
  );

  it('recorta el código y el nombre; acepta dígitos y guiones', () => {
    const s = crear({ codigo: ' CX-01 ', nombre: '  Consulta  ' });
    expect(s.codigo).toBe('CX-01');
    expect(s.nombre).toBe('Consulta');
  });

  it('valida categoría, categoría de impuesto, nombre y banderas, juntando todos los campos malos', () => {
    expect(
      detallesDe(() =>
        crear({
          nombre: '',
          categoria: 'X',
          categoriaImpuesto: 'Y',
          agendable: 'si',
          requiereConsentimiento: 'no',
        }),
      ).sort(),
    ).toEqual(['agendable', 'categoria', 'categoriaImpuesto', 'nombre', 'requiereConsentimiento']);
    expect(detallesDe(() => crear({ nombre: 'x'.repeat(101) }))).toEqual(['nombre']);
  });

  it('el precio malo es PRECIO_INVALIDO aunque haya otros campos malos', () => {
    expect(() => crear({ precioBase: '-1', categoria: 'X' })).toThrow(PrecioInvalidoError);
  });

  it('un precio 0 es válido (control gratuito)', () => {
    expect(crear({ precioBase: '0' }).precioBase.valor).toBe('0.00');
  });

  it('una cirugía nace con requiere consentimiento, y se puede indicar otra cosa', () => {
    expect(crear({ categoria: 'CIRUGIA' }).requiereConsentimiento).toBe(true);
    expect(
      crear({ categoria: 'CIRUGIA', requiereConsentimiento: false }).requiereConsentimiento,
    ).toBe(false);
    expect(
      crear({ categoria: 'CONSULTA', requiereConsentimiento: true }).requiereConsentimiento,
    ).toBe(true);
    expect(crear({ categoria: 'LABORATORIO' }).requiereConsentimiento).toBe(false);
  });

  it('resolverPrecio delega en los precios por tamaño', () => {
    const s = crear({ preciosPorTamano: { GRANDE: '70000' } });
    expect(s.resolverPrecio('GRANDE').valor).toBe('70000.00');
    expect(s.resolverPrecio('PEQUENO').valor).toBe('60000.00');
  });
});

describe('ServicioClinico: editar, detectar cambio de precio y archivar', () => {
  const { id: _id, clinicaId: _c, codigo: _k, ...editables } = base;
  const nuevo = (cambios: Record<string, unknown> = {}) => ({ ...editables, ...cambios });

  it('conDatos reemplaza los campos editables y deja el código, el estado y la versión', () => {
    const s = crear().conDatos(nuevo({ nombre: 'Consulta', precioBase: '65000' }));
    expect(s).toMatchObject({ codigo: 'CONS-GEN', nombre: 'Consulta', activo: true, version: 1 });
    expect(s.precioBase.valor).toBe('65000.00');
    expect(s.preciosPorTamano.aObjeto()).toEqual({});
  });

  it('detecta un cambio de precio base o de precio por tamaño, y no uno de otro campo', () => {
    const s = crear({ preciosPorTamano: { GRANDE: '70000' } });
    expect(
      s.cambioElPrecioRespectoDe(
        s.conDatos(nuevo({ precioBase: '65000', preciosPorTamano: { GRANDE: '70000' } })),
      ),
    ).toBe(true);
    expect(
      s.cambioElPrecioRespectoDe(s.conDatos(nuevo({ preciosPorTamano: { GRANDE: '71000' } }))),
    ).toBe(true);
    expect(s.cambioElPrecioRespectoDe(s.conDatos(nuevo({ preciosPorTamano: {} })))).toBe(true);
    expect(
      s.cambioElPrecioRespectoDe(
        s.conDatos(
          nuevo({
            nombre: 'Otro',
            duracionMin: 45,
            preciosPorTamano: { GRANDE: '70000.00' },
            precioBase: '60000.00',
          }),
        ),
      ),
    ).toBe(false);
  });

  it('archivar marca inactivo con la fecha y no cambia nada más; el original no se muta', () => {
    const s = crear();
    const ahora = new Date('2026-12-01T20:30:00Z');
    const a = s.archivar(ahora);
    expect(a).toMatchObject({ activo: false, archivadoEn: ahora, codigo: 'CONS-GEN' });
    expect(a.archivado).toBe(true);
    expect(s.archivado).toBe(false);
  });
});

describe('HistorialPrecio (FR-003)', () => {
  it('registra el valor anterior y el nuevo, quién y el servicio', () => {
    const antes = ServicioClinico.crear({ ...base, preciosPorTamano: { GRANDE: '70000' } });
    const despues = antes.conDatos({
      nombre: base.nombre,
      categoria: base.categoria,
      duracionMin: base.duracionMin,
      agendable: base.agendable,
      precioBase: '65000',
      categoriaImpuesto: base.categoriaImpuesto,
    });
    const entrada = HistorialPrecio.registrar({
      id: 'h-1',
      antes,
      despues,
      cambiadoPor: 'u-1',
      cambiadoPorNombre: 'Ana',
    });
    expect(entrada).toMatchObject({
      id: 'h-1',
      clinicaId: 'c-1',
      servicioId: 's-1',
      cambiadoPor: 'u-1',
      cambiadoPorNombre: 'Ana',
      cambiadoEn: null,
    });
    expect([entrada.precioAnterior.valor, entrada.precioNuevo.valor]).toEqual([
      '60000.00',
      '65000.00',
    ]);
    expect(entrada.preciosPorTamanoAnterior.aObjeto()).toEqual({ GRANDE: '70000.00' });
    expect(entrada.preciosPorTamanoNuevo.aObjeto()).toEqual({});
  });
});
