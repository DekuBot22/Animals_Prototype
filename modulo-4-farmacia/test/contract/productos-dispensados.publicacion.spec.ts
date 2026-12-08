// Feature M4-009
// Prueba de contrato del evento `PRODUCTOS_DISPENSADOS`, del lado del PUBLICADOR (M4): el sobre que la
// dispensación REAL escribe en el outbox se compara con la tabla de campos y el ejemplo de
// `docs/contratos-integracion.md` (raíz del monorrepo, que manda sobre la copia de la feature). Si el
// contrato cambia y el publicador no, esta prueba falla. Se llama `.spec.ts` (y no `.contract-spec.ts`,
// como dice el plan) porque Jest solo recoge `*.spec.ts`. Incluye `loteId` y `codigoLote` en `null`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { Producto } from '../../src/domain/model/catalogo/producto';
import {
  construirSobre,
  validarSobre,
  type SobreEvento,
} from '../../src/domain/model/shared/sobre-evento';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { crearAppDispensacion, type AppDispensacion } from '../support/app-dispensacion';
import { RAIZ } from '../support/fuentes';
import { datosDeReceta, itemDeReceta } from '../support/receta-emitida';
import { claimsBase, firmarToken, SEDE_1, USUARIO_1 } from '../support/tokens';

const RUTA_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_COPIA = join(
  RAIZ,
  'features/009-dispensar-receta/2-technical/contracts/evento-PRODUCTOS_DISPENSADOS.md',
);

function seccionDelEvento(texto: string): string {
  const encabezado = /^(#{2,3}) `PRODUCTOS_DISPENSADOS` \(`ProductosDispensados`\)$/m.exec(texto);
  expect(encabezado).not.toBeNull();
  const inicio = encabezado!.index + encabezado![0].length;
  const nivel = encabezado![1].length;
  const resto = texto.slice(inicio);
  const fin = resto.search(new RegExp(`\\n#{2,${nivel}} (?!#)`));
  return resto.slice(0, fin >= 0 ? fin : undefined);
}

interface Campo {
  tipo: string;
  obligatorio: string;
  regla: string;
}
function leerCampos(seccion: string): Map<string, Campo> {
  const campos = new Map<string, Campo>();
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
/** Aplana como el contrato (`items[].loteId`). */
function hojas(valor: unknown, prefijo = ''): string[] {
  if (Array.isArray(valor)) return valor.flatMap((v) => hojas(v, `${prefijo}[]`));
  if (typeof valor === 'object' && valor !== null) {
    return Object.entries(valor).flatMap(([k, v]) => hojas(v, prefijo ? `${prefijo}.${k}` : k));
  }
  return [prefijo];
}

const textoRaiz = readFileSync(RUTA_RAIZ, 'utf8');
const seccion = seccionDelEvento(textoRaiz);
const campos = leerCampos(seccion);
const ejemplo = leerEjemplo(seccion);

interface DatosDelAviso {
  dispensacionId: string;
  recetaId: string;
  recetaCodigo: string;
  sedeId: string;
  dispensadaEn: string;
  mascota: { mascotaId: string };
  tutor: { tutorId: string; tipoDocumento: string };
  items: Array<Record<string, string | null>>;
}

let m4: AppDispensacion;
let contador = 0;
const uuid = () => `fe900000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

/** Dispensa de verdad y devuelve el sobre que quedó en el outbox. */
async function publicar(conLote: boolean): Promise<SobreEvento> {
  const clinicaId = uuid();
  const producto = uuid();
  m4.productos.productos.set(
    producto,
    Producto.crear(
      {
        id: producto,
        clinicaId,
        codigo: 'P-1',
        nombre: conLote ? 'Amoxicilina 250 mg tabletas' : 'Gasas estériles',
        presentacion: 'Caja',
        categoria: conLote ? 'MEDICAMENTO' : 'INSUMO',
        unidad: conLote ? 'TABLETA' : 'UNIDAD',
        facturableEnAtencion: true,
        precioBase: '1200',
        categoriaImpuesto: 'EXCLUIDO',
      },
      new Date('2026-12-04T15:30:00Z'),
    ),
  );
  const lote = m4.inventario.sembrarLote({
    id: uuid(),
    clinicaId,
    sedeId: SEDE_1,
    productoId: producto,
    codigoLote: conLote ? 'AMX0925' : 'SIN-LOTE',
    fechaVencimiento: conLote ? '2027-03-31' : null,
    cantidadDisponible: '50',
  });
  const recetaId = uuid();
  const itemId = uuid();
  const sobre = construirSobre({
    tipoEvento: 'RECETA_EMITIDA',
    moduloOrigen: 'PACIENTES',
    clinicaId,
    zonaHoraria: 'America/Bogota',
    correlacionId: uuid(),
    ocurridoEn: new Date('2026-12-04T15:20:00Z'),
    eventoId: uuid(),
    datos: datosDeReceta({
      recetaId,
      items: [itemDeReceta({ itemId, productoId: producto, cantidad: '14' })],
    }),
  });
  await m4.consumidor.manejarMensaje(new CanalFalso() as never, mensajeFalso(sobre) as never);
  const token = firmarToken(
    m4.par,
    claimsBase({ roles: ['AUX_FARMACIA'], clinicaId, sedes: [SEDE_1], sub: USUARIO_1 }),
  );
  const r = await request(m4.url)
    .post(`/api/recetas-por-dispensar/${recetaId}/dispensaciones`)
    .set('Authorization', `Bearer ${token}`)
    .set('X-Sede-Id', SEDE_1)
    .send({
      items: [conLote ? { itemId, loteId: lote.id, cantidad: '14' } : { itemId, cantidad: '14' }],
    });
  expect(r.status).toBe(201);
  const filas = m4.outbox.filas.filter((f) => f.sobre.clinicaId === clinicaId);
  expect(filas).toHaveLength(1);
  expect(filas[0].routingKey).toBe('farmacia.productos.dispensados');
  return filas[0].sobre;
}

beforeAll(async () => {
  m4 = await crearAppDispensacion();
}, 60000);
afterAll(async () => {
  await m4.app.close();
});

describe('contrato PRODUCTOS_DISPENSADOS (publicador M4-009): lo que dice la raíz', () => {
  it('la copia del contrato de la feature trae el mismo ejemplo y los mismos campos que la raíz', () => {
    const copia = seccionDelEvento(readFileSync(RUTA_COPIA, 'utf8'));
    expect(leerEjemplo(copia)).toEqual(ejemplo);
    expect([...leerCampos(copia).entries()]).toEqual([...campos.entries()]);
  });

  it('el ejemplo es un SobreEvento válido; M4-009 publica con la routing key y el módulo del contrato', () => {
    expect(validarSobre(ejemplo).valido).toBe(true);
    expect(ejemplo).toMatchObject({
      tipoEvento: 'PRODUCTOS_DISPENSADOS',
      moduloOrigen: 'FARMACIA',
    });
    expect(seccion).toContain(
      '`farmacia.productos.dispensados` en el exchange `veterinaria.events`',
    );
    expect(seccion).toContain(
      '| `M3-006` | Facturación y Caja | `facturacion.productos-dispensados` |',
    );
    expect(
      MODULO.eventosPublicados.find((e) => e.tipoEvento === 'PRODUCTOS_DISPENSADOS'),
    ).toMatchObject({
      routingKey: 'farmacia.productos.dispensados',
    });
  });

  it('loteId y codigoLote son anulables solo cuando el producto no maneja lote, y van juntos', () => {
    expect(campos.get('items[].loteId')!.tipo).toContain('null');
    expect(campos.get('items[].codigoLote')!.tipo).toContain('null');
    expect(campos.get('items[].codigoLote')!.regla).toContain(
      '`null` exactamente cuando `loteId` es `null`',
    );
    expect(campos.get('items[].cantidad')).toMatchObject({ tipo: 'decimal', obligatorio: 'Sí' });
    expect(campos.get('items[]')!.regla).toContain('Al menos uno');
  });

  it('el sobre real de una dispensación con lote es válido y tiene EXACTAMENTE los campos del contrato', async () => {
    const sobre = await publicar(true);
    expect(validarSobre(sobre).valido).toBe(true);
    expect(sobre).toMatchObject({
      tipoEvento: 'PRODUCTOS_DISPENSADOS',
      version: 1,
      moduloOrigen: 'FARMACIA',
      zonaHoraria: 'America/Bogota',
    });
    expect(Object.keys(sobre).sort()).toEqual(Object.keys(ejemplo).sort());
    const delSobre = hojas(sobre.datos).sort();
    const delEjemplo = hojas(ejemplo.datos).sort();
    expect(delSobre).toEqual(delEjemplo);
    // Cada campo del sobre figura en la tabla del contrato (por su nombre aplanado) y viceversa.
    const delContrato = [...campos.keys()].filter((k) => !k.endsWith('[]')).sort();
    expect(delSobre).toEqual(delContrato);
  });

  it('los valores del sobre real respetan los formatos del contrato (uuid, decimales como texto, fechas con offset)', async () => {
    const sobre = await publicar(true);
    const d = sobre.datos as DatosDelAviso;
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    for (const id of [
      d.dispensacionId,
      d.recetaId,
      d.sedeId,
      d.mascota.mascotaId,
      d.tutor.tutorId,
    ]) {
      expect(id).toMatch(UUID);
    }
    expect(d.dispensadaEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/);
    expect(d.recetaCodigo).toMatch(/^RX-\d+$/);
    expect(['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT']).toContain(d.tutor.tipoDocumento);
    expect(d.items.length).toBeGreaterThanOrEqual(1);
    for (const i of d.items) {
      expect(i.lineaId).toMatch(UUID);
      expect(i.productoId).toMatch(UUID);
      expect(i.loteId).toMatch(UUID);
      expect(i.codigoLote).toBe('AMX0925');
      expect(i.cantidad).toMatch(/^\d+(\.\d{1,2})?$/);
      expect(i.precioBase).toMatch(/^\d+(\.\d{1,2})?$/);
      expect(typeof i.cantidad).toBe('string');
      expect(typeof i.precioBase).toBe('string');
      expect(['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO']).toContain(i.categoriaImpuesto);
    }
    const ej = ejemplo.datos as DatosDelAviso;
    expect(ej.items[0].cantidad).toMatch(/^\d+(\.\d{1,2})?$/);
  });

  it('un producto sin manejo de lote publica loteId y codigoLote en null (los demás campos igual)', async () => {
    const sobre = await publicar(false);
    expect(validarSobre(sobre).valido).toBe(true);
    const [item] = (sobre.datos as { items: Array<Record<string, unknown>> }).items;
    expect(item.loteId).toBeNull();
    expect(item.codigoLote).toBeNull();
    expect(Object.keys(item).sort()).toEqual(
      Object.keys((ejemplo.datos as { items: Array<Record<string, unknown>> }).items[0]).sort(),
    );
    expect(hojas(sobre.datos).sort()).toEqual(hojas(ejemplo.datos).sort());
  });
});
