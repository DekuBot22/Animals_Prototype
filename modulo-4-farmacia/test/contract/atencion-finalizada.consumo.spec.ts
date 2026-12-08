// Feature M4-007
// Prueba de contrato del evento `ATENCION_FINALIZADA`, del lado del CONSUMIDOR (M4): el sobre de
// ejemplo y los campos de `insumos[]` se LEEN de `docs/contratos-integracion.md` (raíz del monorrepo,
// que manda sobre la copia de la feature): si el contrato cambia y el consumidor no, esta prueba
// falla. El consumidor real procesa el ejemplo y manda a la DLQ un sobre sin `clinicaId`. Se llama
// `.spec.ts` (y no `.contract-spec.ts`, como dice el plan) porque Jest solo recoge `*.spec.ts`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Producto } from '../../src/domain/model/catalogo/producto';
import { leerInsumosDeAtencion } from '../../src/domain/model/inventario/salida-atencion';
import { validarSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { RAIZ } from '../support/fuentes';

const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/007-descontar-insumos-aplicados/2-technical/contracts/evento-ATENCION_FINALIZADA.md',
);

/** La sección del evento: `###` en el documento común, `##` en la copia del módulo. */
function seccionDelEvento(texto: string): string {
  const encabezado = /^(#{2,3}) `ATENCION_FINALIZADA` \(`AtencionFinalizada`\)$/m.exec(texto);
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
  atencionId: string;
  sedeId: string;
  insumos: Array<Record<string, unknown>>;
};

describe('contrato ATENCION_FINALIZADA (consumidor M4-007): lo que dice la raíz', () => {
  it('la copia del contrato de la feature trae el mismo ejemplo y los mismos campos que la raíz', () => {
    const copia = seccionDelEvento(readFileSync(RUTA_CONTRATO_MODULO, 'utf8'));
    expect(leerEjemplo(copia)).toEqual(ejemplo);
    expect([...leerCampos(copia).entries()]).toEqual([...camposRaiz.entries()]);
  });

  it('M4-007 figura como consumidor en la cola y la routing key que usa modulo.config.ts', () => {
    expect(seccionRaiz).toContain(
      '| `M4-007` | Farmacia e Inventario | `farmacia.atencion-finalizada` | Descontar insumos aplicados |',
    );
    expect(seccionRaiz).toContain(
      '`pacientes.atencion.finalizada` en el exchange `veterinaria.events`',
    );
    expect(
      MODULO.colasConsumidas.find((c) => c.tipoEvento === 'ATENCION_FINALIZADA'),
    ).toMatchObject({
      feature: 'M4-007',
      cola: 'farmacia.atencion-finalizada',
      routingKey: 'pacientes.atencion.finalizada',
    });
  });

  it('el ejemplo es un SobreEvento válido y su evento y módulo de origen son los del contrato', () => {
    expect(validarSobre(ejemplo).valido).toBe(true);
    expect(ejemplo).toMatchObject({ tipoEvento: 'ATENCION_FINALIZADA', moduloOrigen: 'PACIENTES' });
  });

  it('los campos de insumos[] que el consumidor usa existen en el contrato con el tipo y la obligatoriedad que asume', () => {
    expect(camposRaiz.get('atencionId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('sedeId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('finalizadaEn')).toMatchObject({ tipo: 'datetime', obligatorio: 'Sí' });
    expect(camposRaiz.get('insumos[]')).toMatchObject({ obligatorio: 'Sí' });
    expect(camposRaiz.get('insumos[]')!.regla).toContain('vacío');
    expect(camposRaiz.get('insumos[].lineaId')).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    expect(camposRaiz.get('insumos[].productoId')).toMatchObject({
      tipo: 'uuid',
      obligatorio: 'Sí',
    });
    expect(camposRaiz.get('insumos[].loteId')!.tipo).toBe('uuid | null');
    expect(camposRaiz.get('insumos[].loteId')!.regla).toContain('manejaLote = false');
    expect(camposRaiz.get('insumos[].codigoLote')!.regla).toContain(
      '`null` exactamente cuando `loteId` es `null`',
    );
    expect(camposRaiz.get('insumos[].cantidad')).toMatchObject({
      tipo: 'decimal',
      obligatorio: 'Sí',
    });
    expect(camposRaiz.get('insumos[].cantidad')!.regla).toContain('> 0');
    expect(camposRaiz.get('insumos[].facturable')).toMatchObject({ tipo: 'boolean' });
  });

  it('cada campo de insumos[] del ejemplo está en la tabla del contrato y viceversa', () => {
    const delContrato = [...camposRaiz.keys()]
      .filter((k) => k.startsWith('insumos[].'))
      .map((k) => k.slice('insumos[].'.length))
      .sort();
    expect(Object.keys(datosEjemplo.insumos[0]).sort()).toEqual(delContrato);
  });

  it('la decisión de diseño del contrato (lote técnico para productos sin lote) sigue en la raíz', () => {
    expect(seccionRaiz).toContain(
      'Farmacia descuenta las unidades sin lote de su lote técnico «sin lote» de la sede',
    );
  });

  it('el lector de M4 acepta el ejemplo tal cual y toma de él la atención, la sede y la línea', () => {
    const lectura = leerInsumosDeAtencion(ejemplo.datos);
    expect(lectura.atencionId).toBe(datosEjemplo.atencionId);
    expect(lectura.sedeId).toBe(datosEjemplo.sedeId);
    expect(lectura.salidas).toHaveLength(1);
    expect(lectura.salidas[0]).toMatchObject({
      lineaId: datosEjemplo.insumos[0].lineaId,
      productoId: datosEjemplo.insumos[0].productoId,
      loteId: datosEjemplo.insumos[0].loteId,
      cantidad: '1.00',
    });
  });

  it('el lector acepta un insumo de producto sin lote (loteId y codigoLote nulos), como dice el contrato', () => {
    const datos = {
      ...datosEjemplo,
      insumos: [{ ...datosEjemplo.insumos[0], loteId: null, codigoLote: null }],
    };
    expect(leerInsumosDeAtencion(datos).salidas[0].esSinLote).toBe(true);
  });
});

describe('contrato ATENCION_FINALIZADA (consumidor M4-007): el consumidor real con el ejemplo', () => {
  let m4: AppInventario;
  const clinicaId = ejemplo.clinicaId;
  const insumoEjemplo = datosEjemplo.insumos[0] as {
    productoId: string;
    loteId: string;
    lineaId: string;
  };

  beforeAll(async () => {
    m4 = await crearAppInventario({ eventos: true });
  });
  afterAll(async () => {
    await m4.app.close();
  });

  const entregar = async (contenido: unknown) => {
    const canal = new CanalFalso();
    const mensaje = mensajeFalso(contenido);
    await m4.consumidor!.manejarMensaje(canal as never, mensaje as never);
    return { canal, mensaje };
  };

  it('procesa el ejemplo del contrato: descuenta 1 ampolla del lote L2309A y hace ack', async () => {
    m4.inventario.sembrarLote({
      id: insumoEjemplo.loteId,
      clinicaId,
      sedeId: datosEjemplo.sedeId,
      productoId: insumoEjemplo.productoId,
      codigoLote: 'L2309A',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '10.00',
    });
    const { canal, mensaje } = await entregar(ejemplo);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.inventario.lotes.get(insumoEjemplo.loteId)?.cantidadDisponible).toBe('9.00');
    expect(m4.eventosProcesados!.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
  });

  it('procesa el ejemplo con un producto sin lote (loteId nulo): descuenta del lote técnico SIN-LOTE de la sede', async () => {
    const productoSinLote = 'dd44ee55-ff66-4a77-8b88-c9d0e1f2a3b4';
    m4.productos.productos.set(
      productoSinLote,
      Producto.crear(
        {
          id: productoSinLote,
          clinicaId,
          codigo: 'GASAS-1',
          nombre: 'Gasas estériles',
          presentacion: 'Paquete',
          categoria: 'INSUMO',
          unidad: 'UNIDAD',
          facturableEnAtencion: false,
          precioBase: '500',
          categoriaImpuesto: 'GENERAL',
        },
        new Date('2026-12-04T15:30:00Z'),
      ),
    );
    const tecnico = m4.inventario.sembrarLote({
      id: 'aa11bb22-cc33-4d44-8e55-ff6677889911',
      clinicaId,
      sedeId: datosEjemplo.sedeId,
      productoId: productoSinLote,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      cantidadDisponible: '30.00',
    });
    const sobre = {
      ...ejemplo,
      eventoId: '7d2d3f8f-3b4c-4c9f-8b62-1a4f3d2e0b21',
      datos: {
        ...datosEjemplo,
        insumos: [
          {
            ...datosEjemplo.insumos[0],
            lineaId: '22222222-3333-4444-8555-666666666666',
            productoId: productoSinLote,
            loteId: null,
            codigoLote: null,
            cantidad: '2',
            facturable: false,
          },
        ],
      },
    };
    const { canal } = await entregar(sobre);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.inventario.lotes.get(tecnico.id)?.cantidadDisponible).toBe('28.00');
  });

  it('manda a la DLQ como RECHAZADO un sobre sin clinicaId', async () => {
    const { clinicaId: _omitida, ...sinClinica } = ejemplo;
    const { canal } = await entregar({
      ...sinClinica,
      eventoId: 'a3a3a3a3-0000-4000-8000-000000000001',
    });
    const dlq = canal.publicaciones.find(
      (p) => p.routingKey === 'farmacia.atencion-finalizada.dlq',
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
