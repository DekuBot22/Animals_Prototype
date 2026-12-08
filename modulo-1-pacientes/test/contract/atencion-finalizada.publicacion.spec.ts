// Feature M1-009
/* eslint-disable @typescript-eslint/no-explicit-any -- el JSON del contrato y las filas de prueba son dinámicos */
// Prueba de contrato: el `ATENCION_FINALIZADA` que M1-009 escribe en el outbox coincide con
// `docs/contratos-integracion.md` de la raíz del repositorio, que manda sobre los campos. LEE ese
// documento (routing key, consumidores, tabla de campos de `datos` con sus rutas anidadas y sobre
// de ejemplo) y compara contra el sobre REAL que produce el adaptador (`AtencionEventosOutbox` +
// `FabricaSobres` + outbox) y contra el que sale de `POST /api/atenciones/{id}/finalizar` por la
// API. (Jest solo recoge `*.spec.ts`, como en M1-003 a M1-005.)
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { Atencion } from '../../src/domain/model/clinica/atencion';
import {
  datosDeAtencionFinalizada,
  TIPO_EVENTO_ATENCION_FINALIZADA,
} from '../../src/domain/model/clinica/atencion-finalizada';
import type { ContextoFinalizacionAtencion } from '../../src/domain/model/clinica/contexto-finalizacion-atencion';
import type { Tutor } from '../../src/domain/model/registro/tutor';
import { PATRON_UUID, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { AtencionEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/atencion-eventos.outbox';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { crearAppAtencion, type AppAtencion } from '../support/app-atencion';
import {
  contrato,
  leerContrato,
  problemasContraContrato,
  RUTA_COPIA_M1_009,
} from '../support/contrato-atencion-finalizada';
import { unaLineaDeInsumo, unaLineaDeServicio } from '../support/lineas-ejemplo';
import { unaMascota } from '../support/mascota-ejemplo';
import { claimsBase, firmarToken, SEDE_1 } from '../support/tokens';
import { OutboxDelModulo } from '../support/tutores-memoria';

const ejemplo = contrato.ejemplo;
const d = ejemplo.datos as Record<string, any>;

/** El contexto de finalización con los datos del ejemplo del contrato. */
function contextoDelEjemplo(
  cambios: { tipo?: string; hospitalizacionId?: string | null; insumoSinLote?: boolean } = {},
) {
  const tipo = (cambios.tipo ?? d.tipo) as Atencion['tipo'];
  const atencion = new Atencion({
    id: d.atencionId,
    clinicaId: ejemplo.clinicaId,
    sedeId: d.sedeId,
    mascotaId: d.mascota.mascotaId,
    tutorId: d.tutor.tutorId,
    tipo,
    estado: 'FINALIZADA',
    citaId: d.citaId,
    hospitalizacionId:
      cambios.hospitalizacionId === undefined ? d.hospitalizacionId : cambios.hospitalizacionId,
    veterinarioId: d.veterinario.usuarioId,
    veterinarioNombre: d.veterinario.nombre,
    iniciadaEn: new Date(d.iniciadaEn),
    finalizadaEn: new Date(d.finalizadaEn),
    motivo: null,
    anamnesis: null,
    diagnosticoPresuntivo: null,
    diagnosticoDefinitivo: null,
    planTratamiento: null,
    observaciones: null,
    examenFisico: null,
    version: 2,
  });
  const mascota = unaMascota({
    id: d.mascota.mascotaId,
    clinicaId: ejemplo.clinicaId,
    nombre: d.mascota.nombre,
    tamano: d.mascota.tamano,
  });
  const tutor = {
    id: d.tutor.tutorId,
    nombre: d.tutor.nombre,
    documento: { tipo: d.tutor.tipoDocumento, numero: d.tutor.numeroDocumento },
  } as unknown as Tutor;
  const s = d.servicios[0];
  const i = d.insumos[0];
  const contexto: ContextoFinalizacionAtencion = {
    atencion,
    mascota,
    tutor,
    especieCodigo: d.mascota.especieCodigo,
    servicios: [
      unaLineaDeServicio({
        id: s.lineaId,
        clinicaId: ejemplo.clinicaId,
        atencionId: atencion.id,
        servicioId: s.servicioId,
        codigo: s.codigo,
        nombre: s.nombre,
        categoriaServicio: s.categoriaServicio,
        cantidad: Number(s.cantidad),
        precioBase: s.precioBase,
        categoriaImpuesto: s.categoriaImpuesto,
      }),
    ],
    insumos: [
      unaLineaDeInsumo({
        id: i.lineaId,
        clinicaId: ejemplo.clinicaId,
        atencionId: atencion.id,
        productoId: i.productoId,
        loteId: cambios.insumoSinLote ? null : i.loteId,
        codigoLote: cambios.insumoSinLote ? null : i.codigoLote,
        nombre: i.nombre,
        unidad: i.unidad,
        cantidad: '1.00',
        facturable: i.facturable,
        precioBase: i.precioBase,
        categoriaImpuesto: i.categoriaImpuesto,
      }),
    ],
    actor: { usuarioId: d.veterinario.usuarioId, nombre: d.veterinario.nombre } as any,
    ahora: new Date(d.finalizadaEn),
  };
  return contexto;
}

/** Publica con el adaptador real (fábrica de sobres + outbox) y devuelve la fila del outbox. */
async function publicar(
  contextoFin: ContextoFinalizacionAtencion,
  zonaHoraria = ejemplo.zonaHoraria,
) {
  const contexto = new ContextoPeticionService();
  const outbox = new OutboxDelModulo();
  const adaptador = new AtencionEventosOutbox(new FabricaSobres(contexto), outbox);
  await contexto.iniciar(
    {
      clinicaId: ejemplo.clinicaId,
      roles: ['VETERINARIO'],
      sedes: [],
      zonaHoraria,
      correlacionId: ejemplo.correlacionId,
    },
    () =>
      adaptador.atencionFinalizada(
        datosDeAtencionFinalizada(contextoFin, zonaHoraria),
        contextoFin.ahora,
        { __tipo: 'ContextoTransaccion' },
      ),
  );
  expect(outbox.filas).toHaveLength(1);
  return outbox.filas[0];
}

describe('contrato ATENCION_FINALIZADA (M1-009): lectura de docs/contratos-integracion.md', () => {
  it('la prueba lee el contrato de verdad: M1-009 publica, M2-010, M3-004 y M4-007 consumen y los campos son los del contrato', () => {
    expect(contrato.campos).toHaveLength(37);
    expect(contrato.campos.map((c) => c.campo)).toEqual(
      expect.arrayContaining([
        'atencionId',
        'mascota.especieCodigo',
        'tutor.numeroDocumento',
        'servicios[].precioBase',
        'insumos[].loteId',
      ]),
    );
    expect(contrato.campos.filter((c) => !c.obligatorio).map((c) => c.campo)).toEqual([
      'citaId',
      'hospitalizacionId',
    ]);
    expect(contrato.exchange).toBe('veterinaria.events');
    expect(contrato.routingKey).toBe('pacientes.atencion.finalizada');
    expect(contrato.publica).toContain('M1-009');
    expect(contrato.consumidores).toEqual(['M2-010', 'M3-004', 'M4-007']);
    expect(contrato.colas).toEqual([
      'agenda.atencion-finalizada',
      'facturacion.atencion-finalizada',
      'farmacia.atencion-finalizada',
    ]);
    expect(contrato.campos.find((c) => c.campo === 'servicios[].lineaId')!.regla).toContain(
      'idempotencia',
    );
  });

  it('la copia del contrato dentro de la feature no se desvía del documento de la raíz', () => {
    expect(leerContrato(readFileSync(RUTA_COPIA_M1_009, 'utf8'))).toEqual(contrato);
  });
});

describe('contrato ATENCION_FINALIZADA (M1-009): lo que M1-009 publica', () => {
  it('usa la routing key del contrato, la declarada en la configuración del módulo y la escrita en el outbox', async () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'ATENCION_FINALIZADA',
      routingKey: contrato.routingKey,
    });
    expect(TIPO_EVENTO_ATENCION_FINALIZADA).toBe(ejemplo.tipoEvento);
    const fila = await publicar(contextoDelEjemplo());
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(fila.tipoEvento).toBe('ATENCION_FINALIZADA');
  });

  it('con los datos del ejemplo, el sobre es IGUAL al de ejemplo salvo el eventoId (nuevo en cada publicación)', async () => {
    const fila = await publicar(contextoDelEjemplo());
    expect(fila.sobre).toEqual({ ...ejemplo, eventoId: fila.sobre.eventoId });
    expect(PATRON_UUID.test(fila.sobre.eventoId)).toBe(true);
    expect(fila.sobre.eventoId).not.toBe(ejemplo.eventoId);
  });

  it('cumple cada fila de la tabla de campos (tipo, obligatoriedad y reglas) y no agrega campos', async () => {
    const fila = await publicar(contextoDelEjemplo());
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('insumo de un producto sin manejo de lote: loteId y codigoLote van en null y el sobre cumple el contrato', async () => {
    const fila = await publicar(contextoDelEjemplo({ insumoSinLote: true }));
    const insumo = (fila.sobre.datos as Record<string, any>).insumos[0];
    expect(insumo.loteId).toBeNull();
    expect(insumo.codigoLote).toBeNull();
    expect(Object.keys(insumo).sort()).toEqual(Object.keys(d.insumos[0]).sort());
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('el contrato declara «uuid | null» y «string | null» solo para loteId y codigoLote de los insumos', () => {
    const conNulo = contrato.campos.filter((c) => c.admiteNulo).map((c) => c.campo);
    expect(conNulo).toEqual(['insumos[].loteId', 'insumos[].codigoLote']);
    expect(contrato.campos.find((c) => c.campo === 'insumos[].loteId')).toMatchObject({
      tipo: 'uuid',
      obligatorio: true,
    });
  });

  it('una evolución lleva la hospitalización y cumple el contrato; sin cita, citaId es nulo', async () => {
    const fila = await publicar(
      contextoDelEjemplo({
        tipo: 'EVOLUCION',
        hospitalizacionId: 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80',
      }),
    );
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    expect(fila.sobre.datos).toMatchObject({
      tipo: 'EVOLUCION',
      hospitalizacionId: 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80',
    });
  });

  it('las fechas llevan el offset de la zona horaria del token (no el de la máquina)', async () => {
    const fila = await publicar(contextoDelEjemplo(), 'America/Mexico_City');
    expect(fila.sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(fila.sobre.ocurridoEn).toBe('2026-12-01T22:40:00-06:00');
    const datos = fila.sobre.datos as { iniciadaEn: string; finalizadaEn: string };
    expect(datos.iniciadaEn).toBe('2026-12-01T21:55:00-06:00');
    expect(datos.finalizadaEn).toBe('2026-12-01T22:40:00-06:00');
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('el evento llega serializable como JSON sin perder nada (es lo que va al outbox y a RabbitMQ)', async () => {
    const fila = await publicar(contextoDelEjemplo());
    expect(JSON.parse(JSON.stringify(fila.sobre))).toEqual(fila.sobre);
  });

  it('no genera datos de una atención sin finalizar, sin servicios o con un servicio sin precio congelado', () => {
    const base = contextoDelEjemplo();
    const borrador = new Atencion({
      ...(base.atencion as any),
      estado: 'BORRADOR',
      finalizadaEn: null,
    });
    expect(() =>
      datosDeAtencionFinalizada({ ...base, atencion: borrador }, 'America/Bogota'),
    ).toThrow();
    expect(() => datosDeAtencionFinalizada({ ...base, servicios: [] }, 'America/Bogota')).toThrow();
    expect(() =>
      datosDeAtencionFinalizada(
        { ...base, servicios: [unaLineaDeServicio({ precioBase: null })] },
        'America/Bogota',
      ),
    ).toThrow();
  });

  it('la comprobación no es vacía: detecta campos de más o de menos, anidados, valores fuera del contrato y fechas mal formadas', async () => {
    const fila = await publicar(contextoDelEjemplo());
    const datos = fila.sobre.datos as Record<string, any>;
    const con = (cambios: Record<string, unknown>): SobreEvento => ({
      ...fila.sobre,
      datos: { ...datos, ...cambios },
    });
    const sin = (campo: string): SobreEvento => {
      const { [campo]: _quitado, ...resto } = datos;
      return { ...fila.sobre, datos: resto };
    };
    const servicio = (cambios: Record<string, unknown>) =>
      con({ servicios: [{ ...datos.servicios[0], ...cambios }] });
    expect(problemasContraContrato(con({ tipo: 'OTRO' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ extra: 1 }))).not.toEqual([]);
    expect(problemasContraContrato(sin('veterinario'))).not.toEqual([]);
    expect(problemasContraContrato(sin('citaId'))).not.toEqual([]);
    expect(problemasContraContrato(con({ sedeId: null }))).not.toEqual([]);
    expect(problemasContraContrato(con({ mascota: { ...datos.mascota, extra: 1 } }))).not.toEqual(
      [],
    );
    expect(
      problemasContraContrato(con({ mascota: { ...datos.mascota, tamano: 'ENORME' } })),
    ).not.toEqual([]);
    expect(problemasContraContrato(servicio({ precioBase: 95000 }))).not.toEqual([]);
    expect(problemasContraContrato(servicio({ cantidad: '1.234' }))).not.toEqual([]);
    expect(problemasContraContrato(servicio({ categoriaServicio: 'OTRA' }))).not.toEqual([]);
    expect(problemasContraContrato(servicio({ lineaId: 'no-uuid' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ servicios: [] }))).not.toEqual([]);
    expect(
      problemasContraContrato(con({ insumos: [{ ...datos.insumos[0], facturable: 'si' }] })),
    ).not.toEqual([]);
    expect(problemasContraContrato(con({ iniciadaEn: '2026-12-01' }))).not.toEqual([]);
    expect(
      problemasContraContrato(con({ hospitalizacionId: 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80' })),
    ).not.toEqual([]);
    expect(problemasContraContrato({ ...fila.sobre, tipoEvento: 'OTRO' })).not.toEqual([]);
  });

  it('null se acepta solo en loteId y codigoLote de un insumo, y siempre los dos juntos', async () => {
    const fila = await publicar(contextoDelEjemplo());
    const datos = fila.sobre.datos as Record<string, any>;
    const insumo = (cambios: Record<string, unknown>): SobreEvento => ({
      ...fila.sobre,
      datos: { ...datos, insumos: [{ ...datos.insumos[0], ...cambios }] },
    });
    expect(problemasContraContrato(insumo({ loteId: null, codigoLote: null }))).toEqual([]);
    expect(problemasContraContrato(insumo({ loteId: null }))).not.toEqual([]);
    expect(problemasContraContrato(insumo({ codigoLote: null }))).not.toEqual([]);
    expect(problemasContraContrato(insumo({ productoId: null }))).not.toEqual([]);
    expect(problemasContraContrato(insumo({ nombre: null }))).not.toEqual([]);
    expect(problemasContraContrato(insumo({ loteId: 'no-uuid' }))).not.toEqual([]);
    const sinClaves = { ...datos.insumos[0] };
    delete sinClaves.loteId;
    expect(
      problemasContraContrato({
        ...fila.sobre,
        datos: { ...datos, insumos: [sinClaves] },
      }),
    ).not.toEqual([]);
  });
});

describe('contrato ATENCION_FINALIZADA (M1-009): el evento que sale de POST /api/atenciones/{id}/finalizar', () => {
  let m1: AppAtencion;
  beforeAll(async () => {
    m1 = await crearAppAtencion();
  });
  afterAll(async () => {
    await m1.app.close();
  });

  it('el evento escrito en el outbox por la API cumple el contrato completo, con la correlación de la petición', async () => {
    const token = (roles: string[]) =>
      firmarToken(m1.par, claimsBase({ roles, clinicaId: ejemplo.clinicaId, sedes: [SEDE_1] }));
    const como = (t: string, r: request.Test) =>
      r.set('Authorization', `Bearer ${t}`).set('X-Sede-Id', SEDE_1);
    const recepcion = token(['RECEPCIONISTA']);
    const vet = token(['VETERINARIO']);
    const admin = token(['ADMIN_CLINICA']);

    const tutor = (
      await como(recepcion, request(m1.url).post('/api/tutores'))
        .send({
          tipoDocumento: 'CC',
          numeroDocumento: '1082345678',
          nombres: 'Ana',
          apellidos: 'Pérez',
        })
        .expect(201)
    ).body.tutorId as string;
    const canino = (
      (await como(admin, request(m1.url).get('/api/especies')).expect(200)).body.items as Array<{
        codigo: string;
        especieId: string;
      }>
    ).find((e) => e.codigo === 'CANINO')!.especieId;
    const mascota = (
      await como(recepcion, request(m1.url).post('/api/mascotas'))
        .send({
          tutorId: tutor,
          nombre: 'Luna',
          especieId: canino,
          sexo: 'HEMBRA',
          esterilizado: false,
          tamano: 'MEDIANO',
          fechaNacimiento: '2020-03-01',
        })
        .expect(201)
    ).body.mascotaId as string;
    const servicio = (
      await como(admin, request(m1.url).post('/admin/servicios'))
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
    const abierta = (
      await como(vet, request(m1.url).post('/api/atenciones'))
        .send({ mascotaId: mascota, tipo: 'URGENCIA', citaId: d.citaId })
        .expect(201)
    ).body;
    const { LineaServicio } = await import('../../src/domain/model/clinica/linea-servicio-insumo');
    m1.dobles.atenciones.serviciosDeAtencion.push(
      new LineaServicio({
        id: d.servicios[0].lineaId,
        clinicaId: ejemplo.clinicaId,
        atencionId: abierta.atencionId,
        servicioId: servicio.servicioId,
        codigo: 'URG-001',
        nombre: 'Consulta de urgencia',
        categoriaServicio: 'URGENCIA',
        cantidad: 1,
        precioBase: null,
        categoriaImpuesto: 'GENERAL',
        requiereConsentimiento: false,
      }),
    );
    m1.dobles.atenciones.insumosDeAtencion.push(
      unaLineaDeInsumo({ clinicaId: ejemplo.clinicaId, atencionId: abierta.atencionId }),
    );
    m1.dobles.reloj.avanzarMinutos(45);
    await como(vet, request(m1.url).post(`/api/atenciones/${abierta.atencionId}/finalizar`))
      .set('X-Correlacion-Id', ejemplo.correlacionId)
      .send({ version: abierta.version })
      .expect(200);

    const filas = m1.dobles.outbox.filas;
    expect(filas).toHaveLength(1);
    const fila = filas[0];
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    expect(fila.sobre.clinicaId).toBe(ejemplo.clinicaId);
    expect(fila.sobre.correlacionId).toBe(ejemplo.correlacionId);
    expect(fila.sobre.ocurridoEn).toBe(ejemplo.ocurridoEn);
    // Salvo lo que genera la clínica (ids de tutor, mascota, atención, servicio y usuario), es el del ejemplo.
    expect(fila.sobre.datos).toMatchObject({
      atencionId: abierta.atencionId,
      tipo: 'URGENCIA',
      citaId: d.citaId,
      hospitalizacionId: null,
      iniciadaEn: d.iniciadaEn,
      finalizadaEn: d.finalizadaEn,
      mascota: { mascotaId: mascota, nombre: 'Luna', especieCodigo: 'CANINO', tamano: 'MEDIANO' },
      tutor: {
        tutorId: tutor,
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
      },
      servicios: [
        {
          lineaId: d.servicios[0].lineaId,
          codigo: 'URG-001',
          cantidad: '1',
          precioBase: '95000.00',
        },
      ],
      insumos: [d.insumos[0]],
    });
  });
});
