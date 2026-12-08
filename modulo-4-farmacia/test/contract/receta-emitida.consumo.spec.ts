// Feature M4-008
// Prueba de contrato del evento `RECETA_EMITIDA`, del lado del CONSUMIDOR (M4): el sobre de ejemplo y
// los campos de `datos` se LEEN de `docs/contratos-integracion.md` (raíz del monorrepo, que manda sobre la
// copia de la feature): si el contrato cambia y el consumidor no, esta prueba falla. El consumidor real
// procesa el ejemplo y manda a la DLQ un sobre sin `clinicaId`. Se llama `.spec.ts` (y no
// `.contract-spec.ts`, como dice el plan) porque Jest solo recoge `*.spec.ts`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Producto } from '../../src/domain/model/catalogo/producto';
import { leerRecetaEmitida } from '../../src/domain/model/dispensacion/receta-dispensar';
import { validarSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { crearAppDispensacion, type AppDispensacion } from '../support/app-dispensacion';
import { RAIZ } from '../support/fuentes';

const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/008-registrar-receta-por-dispensar/2-technical/contracts/evento-RECETA_EMITIDA.md',
);

/** La sección del evento: `###` en el documento común, `##` en la copia del módulo. */
function seccionDelEvento(texto: string): string {
  const encabezado = /^(#{2,3}) `RECETA_EMITIDA` \(`RecetaEmitida`\)$/m.exec(texto);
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

/** Aplana los nombres de campo del ejemplo como los escribe el contrato (`items[].itemId`). */
function rutasDelEjemplo(valor: unknown, prefijo = ''): string[] {
  if (Array.isArray(valor)) return valor.flatMap((v) => rutasDelEjemplo(v, `${prefijo}[]`));
  if (typeof valor === 'object' && valor !== null) {
    return Object.entries(valor).flatMap(([k, v]) =>
      typeof v === 'object' && v !== null
        ? rutasDelEjemplo(v, prefijo ? `${prefijo}.${k}` : k)
        : [prefijo ? `${prefijo}.${k}` : k],
    );
  }
  return [prefijo];
}

const textoRaiz = readFileSync(RUTA_CONTRATO_RAIZ, 'utf8');
const seccionRaiz = seccionDelEvento(textoRaiz);
const camposRaiz = leerCampos(seccionRaiz);
const ejemplo = leerEjemplo(seccionRaiz);
const datosEjemplo = ejemplo.datos as { recetaId: string; items: Array<Record<string, unknown>> };

describe('contrato RECETA_EMITIDA (consumidor M4-008): lo que dice la raíz', () => {
  it('la copia del contrato de la feature trae el mismo ejemplo y los mismos campos que la raíz', () => {
    const copia = seccionDelEvento(readFileSync(RUTA_CONTRATO_MODULO, 'utf8'));
    expect(leerEjemplo(copia)).toEqual(ejemplo);
    expect([...leerCampos(copia).entries()]).toEqual([...camposRaiz.entries()]);
  });

  it('M4-008 figura como consumidor en la cola y la routing key que usa modulo.config.ts', () => {
    expect(seccionRaiz).toContain(
      '| `M4-008` | Farmacia e Inventario | `farmacia.receta-emitida` | Registrar receta por dispensar |',
    );
    expect(seccionRaiz).toContain('`pacientes.receta.emitida` en el exchange `veterinaria.events`');
    expect(MODULO.colasConsumidas.find((c) => c.tipoEvento === 'RECETA_EMITIDA')).toMatchObject({
      feature: 'M4-008',
      cola: 'farmacia.receta-emitida',
      routingKey: 'pacientes.receta.emitida',
    });
  });

  it('el ejemplo es un SobreEvento válido y su evento y módulo de origen son los del contrato', () => {
    expect(validarSobre(ejemplo).valido).toBe(true);
    expect(ejemplo).toMatchObject({ tipoEvento: 'RECETA_EMITIDA', moduloOrigen: 'PACIENTES' });
  });

  it('los campos que el consumidor usa existen en el contrato con el tipo y la obligatoriedad que asume', () => {
    for (const campo of [
      'recetaId',
      'atencionId',
      'sedeId',
      'mascota.mascotaId',
      'tutor.tutorId',
      'veterinario.usuarioId',
      'items[].itemId',
    ]) {
      expect(camposRaiz.get(campo)).toMatchObject({ tipo: 'uuid', obligatorio: 'Sí' });
    }
    expect(camposRaiz.get('recetaId')!.regla).toContain('idempotencia');
    expect(camposRaiz.get('codigo')).toMatchObject({ tipo: 'string', obligatorio: 'Sí' });
    expect(camposRaiz.get('codigo')!.regla).toContain('RX-000123');
    expect(camposRaiz.get('emitidaEn')).toMatchObject({ tipo: 'datetime', obligatorio: 'Sí' });
    expect(camposRaiz.get('venceEn')).toMatchObject({ tipo: 'date', obligatorio: 'Sí' });
    expect(camposRaiz.get('tutor.tipoDocumento')!.regla).toContain(
      '`CC`, `CE`, `NIT`, `PASAPORTE`, `PPT`',
    );
    expect(camposRaiz.get('items[]')).toMatchObject({ obligatorio: 'Sí' });
    expect(camposRaiz.get('items[]')!.regla).toContain('Al menos uno');
    expect(camposRaiz.get('items[].cantidad')).toMatchObject({
      tipo: 'decimal',
      obligatorio: 'Sí',
    });
    expect(camposRaiz.get('items[].cantidad')!.regla).toContain('> 0, máx. 2 decimales');
  });

  it('el productoId del ítem es opcional: nulo si el medicamento no está en el catálogo (se compra afuera)', () => {
    expect(camposRaiz.get('items[].productoId')).toMatchObject({ tipo: 'uuid', obligatorio: 'No' });
    expect(camposRaiz.get('items[].productoId')!.regla).toContain('se compra afuera');
  });

  it('cada campo de datos del ejemplo está en la tabla del contrato y viceversa', () => {
    const delContrato = [...camposRaiz.keys()]
      .map((k) => k.replace(/\[\]$/, ''))
      .filter((k) => !['mascota', 'tutor', 'veterinario', 'items'].includes(k))
      .sort();
    const delEjemplo = [...new Set(rutasDelEjemplo(ejemplo.datos))].sort();
    expect(delEjemplo).toEqual(delContrato);
  });

  it('el lector de M4 acepta el ejemplo tal cual y toma de él la receta, el vencimiento y la cantidad', () => {
    const lectura = leerRecetaEmitida(ejemplo.datos);
    expect(lectura.recetaId).toBe(datosEjemplo.recetaId);
    expect(lectura.venceEn).toBe('2026-12-31');
    expect(lectura.items).toHaveLength(1);
    expect(lectura.items[0]).toMatchObject({
      itemId: datosEjemplo.items[0].itemId,
      productoId: datosEjemplo.items[0].productoId,
      cantidad: '14',
    });
  });

  it('el lector acepta el ítem sin productoId, como dice el contrato', () => {
    const { productoId: _quitado, ...sinProducto } = datosEjemplo.items[0];
    const lectura = leerRecetaEmitida({ ...datosEjemplo, items: [sinProducto] });
    expect(lectura.items[0].productoId).toBeNull();
  });
});

describe('contrato RECETA_EMITIDA (consumidor M4-008): el consumidor real con el ejemplo', () => {
  let m4: AppDispensacion;
  const clinicaId = ejemplo.clinicaId;
  const itemEjemplo = datosEjemplo.items[0] as { itemId: string; productoId: string };

  beforeAll(async () => {
    m4 = await crearAppDispensacion();
  });
  afterAll(async () => {
    await m4.app.close();
  });

  const entregar = async (contenido: unknown) => {
    const canal = new CanalFalso();
    const mensaje = mensajeFalso(contenido);
    await m4.consumidor.manejarMensaje(canal as never, mensaje as never);
    return { canal, mensaje };
  };

  it('procesa el ejemplo del contrato: la receta RX-000045 queda «Pendiente» con su ítem de amoxicilina dispensable, y hace ack', async () => {
    m4.productos.productos.set(
      itemEjemplo.productoId,
      Producto.crear(
        {
          id: itemEjemplo.productoId,
          clinicaId,
          codigo: 'AMOXI-250',
          nombre: 'Amoxicilina 250 mg tabletas',
          presentacion: 'Caja x 14',
          categoria: 'MEDICAMENTO',
          unidad: 'TABLETA',
          facturableEnAtencion: true,
          precioBase: '1200',
          categoriaImpuesto: 'EXCLUIDO',
        },
        new Date('2026-12-04T15:30:00Z'),
      ),
    );
    const { canal, mensaje } = await entregar(ejemplo);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.recetas.recetas.get(datosEjemplo.recetaId)).toMatchObject({
      clinicaId,
      codigo: 'RX-000045',
      estado: 'PENDIENTE',
    });
    expect(m4.recetas.itemsDe(datosEjemplo.recetaId)[0]).toMatchObject({
      productoId: itemEjemplo.productoId,
      dispensable: true,
      cantidadPendiente: '14.00',
    });
    expect(m4.eventosProcesados.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
  });

  it('el reenvío del ejemplo con otro eventoId no duplica la receta', async () => {
    const { canal } = await entregar({
      ...ejemplo,
      eventoId: 'a3a3a3a3-0000-4000-8000-0000000000f1',
    });
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.recetas.recetas.size).toBe(1);
    expect(m4.recetas.items).toHaveLength(1);
  });

  it('manda a la DLQ como RECHAZADO un sobre sin clinicaId', async () => {
    const { clinicaId: _omitida, ...sinClinica } = ejemplo;
    const { canal } = await entregar({
      ...sinClinica,
      eventoId: 'a3a3a3a3-0000-4000-8000-000000000001',
    });
    const dlq = canal.publicaciones.find((p) => p.routingKey === 'farmacia.receta-emitida.dlq');
    expect(dlq).toBeDefined();
    expect(dlq!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' },
    });
    expect(String((dlq!.opciones.headers as Record<string, unknown>)['x-motivo'])).toContain(
      'clinicaId',
    );
  });
});
