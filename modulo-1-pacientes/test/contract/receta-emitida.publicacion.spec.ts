// Feature M1-011
/* eslint-disable @typescript-eslint/no-explicit-any -- el JSON del contrato y las filas de prueba son dinámicos */
// Prueba de contrato (T016): el `RECETA_EMITIDA` que M1-011 escribe en el outbox coincide con
// `docs/contratos-integracion.md` de la raíz del repositorio, que manda sobre los campos. LEE ese
// documento (routing key, consumidores, tabla de campos de `datos` con sus rutas anidadas y `items[]`,
// y sobre de ejemplo) y compara contra el sobre REAL que produce el adaptador
// (`RecetaEventosOutbox` + `FabricaSobres` + outbox) y contra el que sale de
// `POST /api/atenciones/{id}/finalizar` por la API. (Jest solo recoge `*.spec.ts`: el plan decía
// `.contract-spec.ts`, como en M1-003 a M1-010.)
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { ItemReceta } from '../../src/domain/model/clinica/item-receta';
import {
  datosDeRecetaEmitida,
  Receta,
  TIPO_EVENTO_RECETA_EMITIDA,
} from '../../src/domain/model/clinica/receta';
import { DocumentoIdentidad } from '../../src/domain/model/registro/documento-identidad';
import { PATRON_UUID, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { RecetaEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/receta-eventos.outbox';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { RegistroDeExtensionesDeReceta } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-receta';
import { crearAppClinica, type AppClinica } from '../support/app-clinica';
import {
  contrato,
  leerContrato,
  problemasContraContrato,
  RUTA_COPIA_M1_011,
} from '../support/contrato-receta-emitida';
import { productoAntibiotico } from '../support/farmacia-simulada';
import { claimsBase, firmarToken, SEDE_1 } from '../support/tokens';
import { OutboxDelModulo } from '../support/tutores-memoria';

const ejemplo = contrato.ejemplo;
const d = ejemplo.datos as Record<string, any>;

/** La receta emitida con los datos del ejemplo del contrato. */
function recetaDelEjemplo(cambios: { productoId?: string | null; cantidad?: string } = {}) {
  const item = d.items[0];
  const receta = new Receta({
    id: d.recetaId,
    clinicaId: ejemplo.clinicaId,
    sedeId: d.sedeId,
    atencionId: d.atencionId,
    codigo: d.codigo,
    mascotaId: d.mascota.mascotaId,
    tutorId: d.tutor.tutorId,
    veterinarioId: d.veterinario.usuarioId,
    veterinarioNombre: d.veterinario.nombre,
    tarjetaProfesional: d.veterinario.tarjetaProfesional,
    estado: 'EMITIDA',
    emitidaEn: new Date(d.emitidaEn),
    venceEnDias: 30,
    venceEn: d.venceEn,
    observaciones: null,
    version: 2,
    items: [
      new ItemReceta({
        id: item.itemId,
        clinicaId: ejemplo.clinicaId,
        recetaId: d.recetaId,
        productoId: cambios.productoId === undefined ? item.productoId : cambios.productoId,
        descripcion: item.descripcion,
        cantidad: cambios.cantidad ?? '14.00',
        unidad: item.unidad,
        indicaciones: item.indicaciones,
      }),
    ],
  });
  const mascota = { id: d.mascota.mascotaId, nombre: d.mascota.nombre };
  const tutor = {
    id: d.tutor.tutorId,
    nombre: d.tutor.nombre,
    documento: DocumentoIdentidad.de(d.tutor.tipoDocumento, d.tutor.numeroDocumento),
  };
  return { receta, mascota, tutor };
}

/** Publica con el adaptador real (fábrica de sobres + outbox) y devuelve la fila del outbox. */
async function publicar(
  cambios: { productoId?: string | null; cantidad?: string } = {},
  zonaHoraria = ejemplo.zonaHoraria,
) {
  const { receta, mascota, tutor } = recetaDelEjemplo(cambios);
  const contexto = new ContextoPeticionService();
  const outbox = new OutboxDelModulo();
  const adaptador = new RecetaEventosOutbox(new FabricaSobres(contexto), outbox);
  await contexto.iniciar(
    {
      clinicaId: ejemplo.clinicaId,
      roles: ['VETERINARIO'],
      sedes: [],
      zonaHoraria,
      correlacionId: ejemplo.correlacionId,
    },
    () =>
      adaptador.recetaEmitida(
        datosDeRecetaEmitida(receta, mascota, d.mascota.especieCodigo, tutor, zonaHoraria),
        new Date(ejemplo.ocurridoEn),
        { __tipo: 'ContextoTransaccion' },
      ),
  );
  expect(outbox.filas).toHaveLength(1);
  return outbox.filas[0];
}

describe('contrato RECETA_EMITIDA (M1-011): lectura de docs/contratos-integracion.md', () => {
  it('la prueba lee el contrato de verdad: M1-011 publica, M4-008 consume y los campos son los del contrato', () => {
    expect(contrato.campos).toHaveLength(23);
    expect(contrato.campos.map((c) => c.campo)).toEqual(
      expect.arrayContaining([
        'recetaId',
        'codigo',
        'venceEn',
        'veterinario.tarjetaProfesional',
        'items[]',
        'items[].itemId',
        'items[].productoId',
        'items[].indicaciones',
      ]),
    );
    expect(contrato.campos.filter((c) => !c.obligatorio).map((c) => c.campo)).toEqual([
      'items[].productoId',
    ]);
    expect(contrato.exchange).toBe('veterinaria.events');
    expect(contrato.routingKey).toBe('pacientes.receta.emitida');
    expect(contrato.publica).toContain('M1-011');
    expect(contrato.consumidores).toEqual(['M4-008']);
    expect(contrato.colas).toEqual(['farmacia.receta-emitida']);
    expect(contrato.campos.find((c) => c.campo === 'recetaId')!.regla).toContain('idempotencia');
  });

  it('la copia del contrato dentro de la feature no se desvía del documento de la raíz', () => {
    expect(leerContrato(readFileSync(RUTA_COPIA_M1_011, 'utf8'))).toEqual(contrato);
  });
});

describe('contrato RECETA_EMITIDA (M1-011): lo que M1-011 publica', () => {
  it('usa la routing key del contrato, la declarada en la configuración del módulo y la escrita en el outbox', async () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'RECETA_EMITIDA',
      routingKey: contrato.routingKey,
    });
    expect(TIPO_EVENTO_RECETA_EMITIDA).toBe(ejemplo.tipoEvento);
    const fila = await publicar();
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(fila.tipoEvento).toBe('RECETA_EMITIDA');
  });

  it('con los datos del ejemplo, el sobre es IGUAL al de ejemplo salvo el eventoId (nuevo en cada publicación)', async () => {
    const fila = await publicar();
    expect(fila.sobre).toEqual({ ...ejemplo, eventoId: fila.sobre.eventoId });
    expect(PATRON_UUID.test(fila.sobre.eventoId)).toBe(true);
    expect(fila.sobre.eventoId).not.toBe(ejemplo.eventoId);
  });

  it('cumple cada fila de la tabla de campos (tipo y obligatoriedad) y no agrega campos', async () => {
    const fila = await publicar();
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('un medicamento externo viaja con productoId null y sigue cumpliendo el contrato', async () => {
    const fila = await publicar({ productoId: null });
    expect((fila.sobre.datos as any).items[0].productoId).toBeNull();
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('la cantidad viaja como texto decimal sin ceros de más ("14.00" -> "14", "1.50" -> "1.5")', async () => {
    expect(((await publicar()).sobre.datos as any).items[0].cantidad).toBe('14');
    const media = await publicar({ cantidad: '1.50' });
    expect((media.sobre.datos as any).items[0].cantidad).toBe('1.5');
    expect(problemasContraContrato(media.sobre)).toEqual([]);
  });

  it('las fechas llevan el offset de la zona horaria del token (no el de la máquina)', async () => {
    const fila = await publicar({}, 'America/Mexico_City');
    expect(fila.sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(fila.sobre.ocurridoEn).toBe('2026-12-01T22:40:00-06:00');
    expect((fila.sobre.datos as any).emitidaEn).toBe('2026-12-01T22:40:00-06:00');
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('el evento llega serializable como JSON sin perder nada (es lo que va al outbox y a RabbitMQ)', async () => {
    const fila = await publicar();
    expect(JSON.parse(JSON.stringify(fila.sobre))).toEqual(fila.sobre);
  });

  it('el aviso no sale de una receta sin emitir ni sin ítems', () => {
    const { receta, mascota, tutor } = recetaDelEjemplo();
    const borrador = new Receta({
      ...receta,
      estado: 'BORRADOR',
      codigo: null,
      emitidaEn: null,
      venceEn: null,
    });
    expect(() =>
      datosDeRecetaEmitida(borrador, mascota, 'CANINO', tutor, 'America/Bogota'),
    ).toThrow();
    expect(() =>
      datosDeRecetaEmitida(receta.conItems([]), mascota, 'CANINO', tutor, 'America/Bogota'),
    ).toThrow();
  });

  it('la comprobación no es vacía: detecta campos de más o de menos, anidados, valores fuera del contrato y fechas mal formadas', async () => {
    const fila = await publicar();
    const datos = fila.sobre.datos as Record<string, any>;
    const con = (cambios: Record<string, unknown>): SobreEvento => ({
      ...fila.sobre,
      datos: { ...datos, ...cambios },
    });
    const sin = (campo: string): SobreEvento => {
      const { [campo]: _quitado, ...resto } = datos;
      return { ...fila.sobre, datos: resto };
    };
    const conItem = (cambios: Record<string, unknown>): SobreEvento =>
      con({ items: [{ ...datos.items[0], ...cambios }] });
    expect(problemasContraContrato(con({ extra: 1 }))).not.toEqual([]);
    expect(problemasContraContrato(sin('tutor'))).not.toEqual([]);
    expect(problemasContraContrato(sin('items'))).not.toEqual([]);
    expect(problemasContraContrato(con({ items: [] }))).not.toEqual([]);
    expect(problemasContraContrato(con({ sedeId: null }))).not.toEqual([]);
    expect(problemasContraContrato(con({ emitidaEn: '2026-12-01' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ venceEn: '2026-13-40' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ venceEn: '2026-12-31T00:00:00-05:00' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ venceEn: '2026-12-01' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ codigo: 'RX-45' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ recetaId: 'no-uuid' }))).not.toEqual([]);
    expect(
      problemasContraContrato(con({ tutor: { ...datos.tutor, tipoDocumento: '' } })),
    ).not.toEqual([]);
    expect(problemasContraContrato(con({ tutor: { ...datos.tutor, extra: 1 } }))).not.toEqual([]);
    expect(
      problemasContraContrato(
        con({ veterinario: { ...datos.veterinario, tarjetaProfesional: null } }),
      ),
    ).not.toEqual([]);
    expect(problemasContraContrato(conItem({ cantidad: 14 }))).not.toEqual([]);
    expect(problemasContraContrato(conItem({ cantidad: '0' }))).not.toEqual([]);
    expect(problemasContraContrato(conItem({ cantidad: '1.234' }))).not.toEqual([]);
    expect(problemasContraContrato(conItem({ productoId: 'no-uuid' }))).not.toEqual([]);
    expect(problemasContraContrato(conItem({ indicaciones: '' }))).not.toEqual([]);
    expect(problemasContraContrato(conItem({ extra: 1 }))).not.toEqual([]);
    expect(problemasContraContrato({ ...fila.sobre, tipoEvento: 'OTRO' })).not.toEqual([]);
    expect(
      problemasContraContrato({ ...fila.sobre, ocurridoEn: '2026-12-01T22:40:00-06:00' }),
    ).not.toEqual([]);
  });
});

describe('contrato RECETA_EMITIDA (M1-011): el evento que sale de POST /api/atenciones/{id}/finalizar', () => {
  let m1: AppClinica;
  beforeAll(async () => {
    m1 = await crearAppClinica();
  });
  afterAll(async () => {
    await m1.app.close();
    await m1.farmacia.cerrar();
  });

  const token = (roles: string[]) =>
    firmarToken(
      m1.par,
      claimsBase({
        roles,
        clinicaId: ejemplo.clinicaId,
        sedes: [SEDE_1],
        nombre: d.veterinario.nombre,
        tarjetaProfesional: d.veterinario.tarjetaProfesional,
      }),
    );
  const como = (t: string, r: request.Test, sede: string | null = SEDE_1) =>
    sede
      ? r.set('Authorization', `Bearer ${t}`).set('X-Sede-Id', sede)
      : r.set('Authorization', `Bearer ${t}`);

  it('el evento escrito en el outbox por la API cumple el contrato completo, con la correlación de la petición, y sale antes que ATENCION_FINALIZADA', async () => {
    m1.dobles.reiniciar();
    m1.app.get(RegistroDeExtensionesDeReceta).registrar();
    const producto = productoAntibiotico({ productoId: d.items[0].productoId });
    m1.farmacia.productos = [producto];
    const recepcion = token(['RECEPCIONISTA']);
    const vet = token(['VETERINARIO']);
    const admin = token(['ADMIN_CLINICA']);
    const tutor = (
      await como(recepcion, request(m1.url).post('/api/tutores'), null)
        .send({
          tipoDocumento: d.tutor.tipoDocumento,
          numeroDocumento: d.tutor.numeroDocumento,
          nombres: 'Ana',
          apellidos: 'Pérez',
          email: 'ana@example.com',
          telefono: '3001234567',
        })
        .expect(201)
    ).body.tutorId as string;
    const canino = (
      (await como(admin, request(m1.url).get('/api/especies'), null).expect(200)).body
        .items as Array<{ codigo: string; especieId: string }>
    ).find((e) => e.codigo === d.mascota.especieCodigo)!.especieId;
    const mascota = (
      await como(recepcion, request(m1.url).post('/api/mascotas'), null)
        .send({
          tutorId: tutor,
          nombre: d.mascota.nombre,
          especieId: canino,
          sexo: 'HEMBRA',
          esterilizado: false,
          tamano: 'MEDIANO',
          fechaNacimiento: '2020-03-01',
        })
        .expect(201)
    ).body.mascotaId as string;
    const servicio = (
      await como(admin, request(m1.url).post('/admin/servicios'), null)
        .send({
          codigo: 'URG-001',
          nombre: 'Consulta de urgencia',
          categoria: 'URGENCIA',
          duracionMin: 30,
          agendable: true,
          precioBase: '95000',
          categoriaImpuesto: 'GENERAL',
        })
        .expect(201)
    ).body;
    const atencionId = (
      await como(vet, request(m1.url).post('/api/atenciones'))
        .send({ mascotaId: mascota, tipo: 'URGENCIA' })
        .expect(201)
    ).body.atencionId as string;
    await como(vet, request(m1.url).post(`/api/atenciones/${atencionId}/servicios`), null)
      .send({ servicioId: servicio.servicioId, cantidad: 1 })
      .expect(201);
    // El contador va en 44: la siguiente es RX-000045, como en el ejemplo.
    m1.dobles.mascotas.contadores.set(`${ejemplo.clinicaId}|RECETA`, 44);
    await como(vet, request(m1.url).put(`/api/atenciones/${atencionId}/receta`))
      .send({
        version: 1,
        items: [
          {
            productoId: d.items[0].productoId,
            descripcion: d.items[0].descripcion,
            cantidad: d.items[0].cantidad,
            unidad: d.items[0].unidad,
            indicaciones: d.items[0].indicaciones,
          },
        ],
      })
      .expect(200);

    m1.dobles.reloj.fijar(new Date(ejemplo.ocurridoEn));
    await como(vet, request(m1.url).post(`/api/atenciones/${atencionId}/finalizar`), null)
      .set('X-Correlacion-Id', ejemplo.correlacionId)
      .send({ version: 1 })
      .expect(200);

    const filas = m1.dobles.outbox.filas;
    expect(filas.map((f) => f.tipoEvento)).toEqual(['RECETA_EMITIDA', 'ATENCION_FINALIZADA']);
    const aviso = filas[0];
    expect(aviso.routingKey).toBe(contrato.routingKey);
    expect(problemasContraContrato(aviso.sobre)).toEqual([]);
    expect(aviso.sobre.clinicaId).toBe(ejemplo.clinicaId);
    expect(aviso.sobre.correlacionId).toBe(ejemplo.correlacionId);
    expect(aviso.sobre.ocurridoEn).toBe(ejemplo.ocurridoEn);
    const receta = [...m1.dobles.recetas.recetas.values()][0];
    expect(aviso.sobre.datos).toEqual({
      recetaId: receta.id,
      codigo: 'RX-000045',
      atencionId,
      sedeId: SEDE_1,
      emitidaEn: ejemplo.ocurridoEn,
      venceEn: d.venceEn,
      mascota: { mascotaId: mascota, nombre: d.mascota.nombre, especieCodigo: 'CANINO' },
      tutor: {
        tutorId: tutor,
        nombre: 'Ana Pérez',
        tipoDocumento: d.tutor.tipoDocumento,
        numeroDocumento: d.tutor.numeroDocumento,
      },
      veterinario: {
        usuarioId: expect.stringMatching(PATRON_UUID),
        nombre: d.veterinario.nombre,
        tarjetaProfesional: d.veterinario.tarjetaProfesional,
      },
      items: [
        {
          itemId: expect.stringMatching(PATRON_UUID),
          productoId: d.items[0].productoId,
          descripcion: d.items[0].descripcion,
          cantidad: '14',
          unidad: d.items[0].unidad,
          indicaciones: d.items[0].indicaciones,
        },
      ],
    });
  });
});
