// Feature M4-010
// Prueba de contrato del evento `VENTA_MOSTRADOR_REGISTRADA`, del lado del CONSUMIDOR (M4): el sobre de
// ejemplo y los campos de `items[]` se LEEN de `docs/contratos-integracion.md` (raíz del monorrepo, que
// manda sobre la copia de la feature): si el contrato cambia y el consumidor no, esta prueba falla. El
// consumidor real procesa el ejemplo y manda a la DLQ un sobre sin `clinicaId`. Se llama `.spec.ts` (y no
// `.contract-spec.ts`, como dice el plan) porque Jest solo recoge `*.spec.ts`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Producto } from '../../src/domain/model/catalogo/producto';
import { leerVentaMostrador } from '../../src/domain/model/inventario/salida-venta';
import { validarSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { RAIZ } from '../support/fuentes';

const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/010-descontar-productos-vendidos/2-technical/contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md',
);

/** La sección del evento: `###` en el documento común, `##` en la copia del módulo. */
function seccionDelEvento(texto: string): string {
  const encabezado = /^(#{2,3}) `VENTA_MOSTRADOR_REGISTRADA` \(`VentaMostradorRegistrada`\)$/m.exec(
    texto,
  );
  expect(encabezado).not.toBeNull();
  const inicio = encabezado!.index + encabezado![0].length;
  const nivel = encabezado![1].length;
  const resto = texto.slice(inicio);
  const fin = resto.search(new RegExp(`\\n#{2,${nivel}} (?!#)`));
  return resto.slice(0, fin >= 0 ? fin : undefined);
}

interface CampoDelContrato {
  tipo: string;
  obligatorio: string;
  regla: string;
}

function leerCampos(seccion: string): Map<string, CampoDelContrato> {
  const campos = new Map<string, CampoDelContrato>();
  const tabla = seccion.slice(seccion.indexOf('| Campo | Tipo | Obligatorio | Regla |'));
  for (const linea of tabla.split('\n').slice(2)) {
    if (!linea.startsWith('|')) break;
    const celdas = linea
      .replace(/\\\|/g, '¦')
      .split('|')
      .slice(1, -1)
      .map((c) => c.replace(/¦/g, '|').trim());
    if (celdas.length < 4) continue;
    campos.set(celdas[0], { tipo: celdas[1], obligatorio: celdas[2], regla: celdas[3] });
  }
  return campos;
}

function leerEjemplo(seccion: string): SobreEvento {
  const bloque = /```json\n([\s\S]*?)\n```/.exec(seccion);
  expect(bloque).not.toBeNull();
  return JSON.parse(bloque![1]) as SobreEvento;
}

const textoRaiz = readFileSync(RUTA_CONTRATO_RAIZ, 'utf8');
const seccionRaiz = seccionDelEvento(textoRaiz);
const camposRaiz = leerCampos(seccionRaiz);
const ejemplo = leerEjemplo(seccionRaiz);
const datosEjemplo = ejemplo.datos as {
  ventaId: string;
  sedeId: string;
  items: Array<Record<string, unknown>>;
};

describe('contrato VENTA_MOSTRADOR_REGISTRADA (consumidor M4-010): lo que dice la raíz', () => {
  it('la copia del contrato de la feature trae el mismo ejemplo y los mismos campos que la raíz', () => {
    const copia = seccionDelEvento(readFileSync(RUTA_CONTRATO_MODULO, 'utf8'));
    expect(leerEjemplo(copia)).toEqual(ejemplo);
    expect([...leerCampos(copia).entries()]).toEqual([...camposRaiz.entries()]);
  });

  it('M4-010 figura como consumidor en la cola y la routing key que usa modulo.config.ts', () => {
    expect(seccionRaiz).toContain(
      '| `M4-010` | Farmacia e Inventario | `farmacia.venta-mostrador-registrada` | Descontar productos vendidos |',
    );
    expect(seccionRaiz).toContain(
      '`facturacion.venta-mostrador.registrada` en el exchange `veterinaria.events`',
    );
    expect(
      MODULO.colasConsumidas.find((c) => c.tipoEvento === 'VENTA_MOSTRADOR_REGISTRADA'),
    ).toMatchObject({
      feature: 'M4-010',
      cola: 'farmacia.venta-mostrador-registrada',
      routingKey: 'facturacion.venta-mostrador.registrada',
    });
  });

  it('el ejemplo es un SobreEvento válido y su evento y módulo de origen son los del contrato', () => {
    expect(validarSobre(ejemplo).valido).toBe(true);
    expect(ejemplo).toMatchObject({
      tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA',
      moduloOrigen: 'FACTURACION',
    });
  });

  it('los campos que el consumidor usa existen en el contrato con el tipo y la obligatoriedad que asume', () => {
    expect(camposRaiz.get('ventaId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('sedeId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('registradaEn')).toMatchObject({ tipo: 'datetime', obligatorio: 'Sí' });
    expect(camposRaiz.get('items[]')).toMatchObject({ obligatorio: 'Sí' });
    expect(camposRaiz.get('items[]')!.regla).toContain('Al menos uno');
    expect(camposRaiz.get('items[].lineaId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('items[].lineaId')!.regla).toContain('Clave de idempotencia');
    expect(camposRaiz.get('items[].productoId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('items[].cantidad')).toMatchObject({
      tipo: 'decimal',
      obligatorio: 'Sí',
    });
    expect(camposRaiz.get('items[].cantidad')!.regla).toContain('> 0');
    expect(camposRaiz.get('items[].cantidad')!.regla).toContain('máx. 2 decimales');
    expect(camposRaiz.get('items[].unidad')).toMatchObject({ tipo: 'string', obligatorio: 'Sí' });
  });

  it('el contrato no trae lote en las líneas: M4 elige los lotes (FEFO) y la sede es la de la venta', () => {
    expect([...camposRaiz.keys()].filter((k) => /lote/i.test(k))).toEqual([]);
    expect(camposRaiz.get('sedeId')!.regla).toContain('M4 descuenta de sus lotes');
  });

  it('cada campo de items[] del ejemplo está en la tabla del contrato y viceversa', () => {
    const delContrato = [...camposRaiz.keys()]
      .filter((k) => k.startsWith('items[].'))
      .map((k) => k.slice('items[].'.length))
      .sort();
    expect(Object.keys(datosEjemplo.items[0]).sort()).toEqual(delContrato);
  });

  it('el lector de M4 acepta el ejemplo tal cual y toma de él la venta, la sede y la línea', () => {
    const lectura = leerVentaMostrador(ejemplo.datos);
    expect(lectura.ventaId).toBe(datosEjemplo.ventaId);
    expect(lectura.sedeId).toBe(datosEjemplo.sedeId);
    expect(lectura.salidas).toHaveLength(1);
    expect(lectura.salidas[0]).toMatchObject({
      lineaId: datosEjemplo.items[0].lineaId,
      productoId: datosEjemplo.items[0].productoId,
      cantidad: '2.00',
      unidad: 'BOLSA',
    });
  });

  it('el lector respeta la regla de la cantidad del contrato: > 0 y máximo 2 decimales', () => {
    const con = (cantidad: unknown) =>
      leerVentaMostrador({
        ...datosEjemplo,
        items: [{ ...datosEjemplo.items[0], cantidad }],
      });
    expect(con('0.25').salidas[0].cantidad).toBe('0.25');
    for (const mala of ['0', '-1', '0.125', 2]) expect(() => con(mala)).toThrow();
  });
});

describe('contrato VENTA_MOSTRADOR_REGISTRADA (consumidor M4-010): el consumidor real con el ejemplo', () => {
  let m4: AppInventario;
  const clinicaId = ejemplo.clinicaId;
  const itemEjemplo = datosEjemplo.items[0] as { productoId: string; lineaId: string };

  beforeAll(async () => {
    m4 = await crearAppInventario({ eventos: true });
    m4.productos.productos.set(
      itemEjemplo.productoId,
      Producto.crear(
        {
          id: itemEjemplo.productoId,
          clinicaId,
          codigo: 'ALIM-15',
          nombre: 'Alimento perro adulto 15 kg',
          presentacion: 'Bolsa',
          categoria: 'ALIMENTO',
          unidad: 'BOLSA',
          facturableEnAtencion: false,
          manejaLote: true,
          precioBase: '35000',
          categoriaImpuesto: 'GENERAL',
        },
        new Date('2026-12-04T15:30:00Z'),
      ),
    );
  });
  afterAll(async () => {
    await m4.app.close();
  });

  const entregar = async (contenido: unknown) => {
    const canal = new CanalFalso();
    const mensaje = mensajeFalso(contenido);
    await m4.consumidorVenta!.manejarMensaje(canal as never, mensaje as never);
    return { canal, mensaje };
  };

  it('procesa el ejemplo del contrato: descuenta 2 bolsas del lote vigente de la sede y hace ack', async () => {
    const lote = m4.inventario.sembrarLote({
      id: 'aa11bb22-cc33-4d44-8e55-ff6677889900',
      clinicaId,
      sedeId: datosEjemplo.sedeId,
      productoId: itemEjemplo.productoId,
      codigoLote: 'AL2701',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '10.00',
    });
    const { canal, mensaje } = await entregar(ejemplo);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.inventario.lotes.get(lote.id)?.cantidadDisponible).toBe('8.00');
    expect(m4.eventosProcesados!.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(m4.inventario.movimientos[0]).toMatchObject({
      tipo: 'SALIDA_VENTA',
      origenTipo: 'VENTA_MOSTRADOR',
      origenId: datosEjemplo.ventaId,
      origenLineaId: itemEjemplo.lineaId,
    });
  });

  it('el reenvío del ejemplo (mismo evento) no descuenta otra vez', async () => {
    const { canal } = await entregar(ejemplo);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.inventario.movimientos).toHaveLength(1);
  });

  it('manda a la DLQ como RECHAZADO un sobre sin clinicaId', async () => {
    const { clinicaId: _omitida, ...sinClinica } = ejemplo;
    const { canal } = await entregar({
      ...sinClinica,
      eventoId: 'a3a3a3a3-0000-4000-8000-000000000010',
    });
    const dlq = canal.publicaciones.find(
      (p) => p.routingKey === 'farmacia.venta-mostrador-registrada.dlq',
    );
    expect(dlq).toBeDefined();
    expect(dlq!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' },
    });
    expect(String((dlq!.opciones.headers as Record<string, unknown>)['x-motivo'])).toContain(
      'clinicaId',
    );
  });
});
