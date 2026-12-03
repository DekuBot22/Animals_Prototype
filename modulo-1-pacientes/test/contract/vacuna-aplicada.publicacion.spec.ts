// Feature M1-010
/* eslint-disable @typescript-eslint/no-explicit-any -- el JSON del contrato y las filas de prueba son dinámicos */
// Prueba de contrato: el `VACUNA_APLICADA` que M1-010 escribe en el outbox coincide con
// `docs/contratos-integracion.md` de la raíz del repositorio, que manda sobre los campos. LEE ese
// documento (routing key, consumidores, tabla de campos de `datos` con sus rutas anidadas y sobre de
// ejemplo) y compara contra el sobre REAL que produce el adaptador (`VacunaAplicadaEventosOutbox` +
// `FabricaSobres` + outbox) y contra los que salen de `POST /api/atenciones/{id}/finalizar` por la
// API, donde además se comprueba que el `ATENCION_FINALIZADA` de M1-009 lleva ahora los insumos
// REALES (los de la API, no los sembrados) tal como los pide su contrato. (Jest solo recoge
// `*.spec.ts`: el plan decía `.contract-spec.ts`, como en M1-003 a M1-009.)
import { readFileSync } from 'node:fs';
import request from 'supertest';
import {
  datosDeVacunaAplicada,
  TIPO_EVENTO_VACUNA_APLICADA,
  VacunaAplicada,
} from '../../src/domain/model/clinica/vacuna-aplicada';
import { PATRON_UUID, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { VacunaAplicadaEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/vacuna-aplicada-eventos.outbox';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { crearAppClinica, type AppClinica } from '../support/app-clinica';
import { problemasContraContrato as problemasDeAtencionFinalizada } from '../support/contrato-atencion-finalizada';
import {
  contrato,
  leerContrato,
  problemasContraContrato,
  RUTA_COPIA_M1_010,
} from '../support/contrato-vacuna-aplicada';
import { productoVacuna } from '../support/farmacia-simulada';
import { claimsBase, firmarToken, SEDE_1 } from '../support/tokens';
import { OutboxDelModulo } from '../support/tutores-memoria';

const ejemplo = contrato.ejemplo;
const d = ejemplo.datos as Record<string, any>;

/** La vacuna aplicada y su contexto con los datos del ejemplo del contrato. */
function vacunaDelEjemplo(cambios: { proximaDosisFecha?: string | null } = {}) {
  const vacuna = new VacunaAplicada({
    id: d.aplicacionId,
    clinicaId: ejemplo.clinicaId,
    sedeId: d.sedeId,
    mascotaId: d.mascota.mascotaId,
    atencionId: d.atencionId,
    insumoLineaId: '66666666-7777-4888-9999-000000000000',
    productoId: d.vacuna.productoId,
    nombreVacuna: d.vacuna.nombre,
    loteId: d.vacuna.loteId,
    codigoLote: d.vacuna.codigoLote,
    dosisCodigo: d.vacuna.dosisCodigo,
    dosisNombre: d.vacuna.dosisNombre,
    aplicadaEn: new Date(d.aplicadaEn),
    proximaDosisFecha:
      cambios.proximaDosisFecha === undefined ? d.proximaDosisFecha : cambios.proximaDosisFecha,
    veterinarioId: '7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910',
    veterinarioNombre: 'Dra. Laura Gómez',
  });
  const mascota = { id: d.mascota.mascotaId, nombre: d.mascota.nombre };
  const tutor = {
    id: d.tutor.tutorId,
    nombre: d.tutor.nombre,
    email: d.tutor.email as string | null,
    telefono: d.tutor.telefono as string | null,
    aceptaRecordatorios: d.tutor.aceptaRecordatorios as boolean,
  };
  return { vacuna, mascota, tutor };
}

/** Publica con el adaptador real (fábrica de sobres + outbox) y devuelve la fila del outbox. */
async function publicar(
  cambios: {
    proximaDosisFecha?: string | null;
    tutor?: Partial<ReturnType<typeof vacunaDelEjemplo>['tutor']>;
  } = {},
  zonaHoraria = ejemplo.zonaHoraria,
) {
  const { vacuna, mascota, tutor } = vacunaDelEjemplo(cambios);
  const contexto = new ContextoPeticionService();
  const outbox = new OutboxDelModulo();
  const adaptador = new VacunaAplicadaEventosOutbox(new FabricaSobres(contexto), outbox);
  await contexto.iniciar(
    {
      clinicaId: ejemplo.clinicaId,
      roles: ['VETERINARIO'],
      sedes: [],
      zonaHoraria,
      correlacionId: ejemplo.correlacionId,
    },
    () =>
      adaptador.vacunaAplicada(
        datosDeVacunaAplicada(
          vacuna,
          mascota,
          d.mascota.especieCodigo,
          { ...tutor, ...cambios.tutor },
          zonaHoraria,
        ),
        new Date(ejemplo.ocurridoEn),
        { __tipo: 'ContextoTransaccion' },
      ),
  );
  expect(outbox.filas).toHaveLength(1);
  return outbox.filas[0];
}

describe('contrato VACUNA_APLICADA (M1-010): lectura de docs/contratos-integracion.md', () => {
  it('la prueba lee el contrato de verdad: M1-010 publica, M2-016 consume y los campos son los del contrato', () => {
    expect(contrato.campos).toHaveLength(19);
    expect(contrato.campos.map((c) => c.campo)).toEqual(
      expect.arrayContaining([
        'aplicacionId',
        'mascota.especieCodigo',
        'tutor.aceptaRecordatorios',
        'vacuna.codigoLote',
        'vacuna.dosisCodigo',
        'proximaDosisFecha',
      ]),
    );
    expect(contrato.campos.filter((c) => !c.obligatorio).map((c) => c.campo)).toEqual([
      'tutor.email',
      'tutor.telefono',
      'proximaDosisFecha',
    ]);
    expect(contrato.exchange).toBe('veterinaria.events');
    expect(contrato.routingKey).toBe('pacientes.vacuna.aplicada');
    expect(contrato.publica).toContain('M1-010');
    expect(contrato.cuando).toContain('se publica un evento por vacuna');
    expect(contrato.consumidores).toEqual(['M2-016']);
    expect(contrato.colas).toEqual(['agenda.vacuna-aplicada']);
    expect(contrato.campos.find((c) => c.campo === 'aplicacionId')!.regla).toContain(
      'idempotencia',
    );
  });

  it('la copia del contrato dentro de la feature no se desvía del documento de la raíz', () => {
    expect(leerContrato(readFileSync(RUTA_COPIA_M1_010, 'utf8'))).toEqual(contrato);
  });
});

describe('contrato VACUNA_APLICADA (M1-010): lo que M1-010 publica', () => {
  it('usa la routing key del contrato, la declarada en la configuración del módulo y la escrita en el outbox', async () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'VACUNA_APLICADA',
      routingKey: contrato.routingKey,
    });
    expect(TIPO_EVENTO_VACUNA_APLICADA).toBe(ejemplo.tipoEvento);
    const fila = await publicar();
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(fila.tipoEvento).toBe('VACUNA_APLICADA');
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

  it('los campos opcionales (correo, teléfono y próxima dosis) viajan como null cuando no hay valor y siguen cumpliendo el contrato', async () => {
    const fila = await publicar({
      proximaDosisFecha: null,
      tutor: { email: null, telefono: null, aceptaRecordatorios: false },
    });
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    expect(fila.sobre.datos).toMatchObject({
      tutor: { email: null, telefono: null, aceptaRecordatorios: false },
      proximaDosisFecha: null,
    });
  });

  it('las fechas llevan el offset de la zona horaria del token (no el de la máquina)', async () => {
    const fila = await publicar({}, 'America/Mexico_City');
    expect(fila.sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(fila.sobre.ocurridoEn).toBe('2026-12-02T09:15:00-06:00');
    expect((fila.sobre.datos as any).aplicadaEn).toBe('2026-12-02T09:10:00-06:00');
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('el evento llega serializable como JSON sin perder nada (es lo que va al outbox y a RabbitMQ)', async () => {
    const fila = await publicar();
    expect(JSON.parse(JSON.stringify(fila.sobre))).toEqual(fila.sobre);
  });

  it('NFR-001: no hay vacuna aplicada sin lote o sin dosis (el dominio lo exige, así que el aviso tampoco puede salir sin ellos)', () => {
    const { vacuna } = vacunaDelEjemplo();
    const datos = { ...vacuna } as any;
    for (const cambio of [
      { codigoLote: '' },
      { loteId: '  ' },
      { dosisCodigo: '' },
      { dosisNombre: ' ' },
    ]) {
      expect(() => new VacunaAplicada({ ...datos, ...cambio })).toThrow();
    }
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
    expect(problemasContraContrato(con({ extra: 1 }))).not.toEqual([]);
    expect(problemasContraContrato(sin('tutor'))).not.toEqual([]);
    expect(problemasContraContrato(sin('proximaDosisFecha'))).not.toEqual([]);
    expect(problemasContraContrato(con({ sedeId: null }))).not.toEqual([]);
    expect(problemasContraContrato(con({ aplicadaEn: '2026-12-02' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ proximaDosisFecha: '2027-13-40' }))).not.toEqual([]);
    expect(
      problemasContraContrato(con({ proximaDosisFecha: '2027-12-02T00:00:00-05:00' })),
    ).not.toEqual([]);
    expect(problemasContraContrato(con({ aplicacionId: 'no-uuid' }))).not.toEqual([]);
    expect(
      problemasContraContrato(con({ tutor: { ...datos.tutor, aceptaRecordatorios: 'si' } })),
    ).not.toEqual([]);
    expect(problemasContraContrato(con({ tutor: { ...datos.tutor, extra: 1 } }))).not.toEqual([]);
    expect(problemasContraContrato(con({ tutor: { ...datos.tutor, tutorId: null } }))).not.toEqual(
      [],
    );
    expect(
      problemasContraContrato(con({ vacuna: { ...datos.vacuna, codigoLote: '' } })),
    ).not.toEqual([]);
    expect(
      problemasContraContrato(con({ vacuna: { ...datos.vacuna, dosisCodigo: null } })),
    ).not.toEqual([]);
    expect(problemasContraContrato({ ...fila.sobre, tipoEvento: 'OTRO' })).not.toEqual([]);
    expect(
      problemasContraContrato({ ...fila.sobre, ocurridoEn: '2026-12-02T10:15:00-06:00' }),
    ).not.toEqual([]);
  });
});

describe('contrato VACUNA_APLICADA (M1-010): los eventos que salen de POST /api/atenciones/{id}/finalizar', () => {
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
        nombre: 'Dra. Laura Gómez',
      }),
    );
  const como = (t: string, r: request.Test, sede: string | null = SEDE_1) =>
    sede
      ? r.set('Authorization', `Bearer ${t}`).set('X-Sede-Id', sede)
      : r.set('Authorization', `Bearer ${t}`);

  async function consultaCompleta(aceptaRecordatorios: boolean) {
    const recepcion = token(['RECEPCIONISTA']);
    const vet = token(['VETERINARIO']);
    const admin = token(['ADMIN_CLINICA']);
    const tutor = (
      await como(recepcion, request(m1.url).post('/api/tutores'), null)
        .send({
          tipoDocumento: 'CC',
          numeroDocumento: '1082345678',
          nombres: 'Ana',
          apellidos: 'Pérez',
          email: 'ana@example.com',
          telefono: '3001234567',
          aceptaRecordatorios,
        })
        .expect(201)
    ).body.tutorId as string;
    const especies = (await como(admin, request(m1.url).get('/api/especies'), null).expect(200))
      .body.items as Array<{ codigo: string; especieId: string }>;
    const canino = especies.find((e) => e.codigo === 'CANINO')!.especieId;
    await como(admin, request(m1.url).put(`/admin/esquemas-vacunacion/${canino}`), null)
      .send({
        nombre: 'Esquema canino',
        dosis: [
          {
            dosisCodigo: 'RABIA',
            nombre: 'Rabia (refuerzo anual)',
            orden: 1,
            edadMinimaSemanas: 12,
            intervaloDias: 365,
          },
        ],
      })
      .expect(200);
    const mascota = (
      await como(recepcion, request(m1.url).post('/api/mascotas'), null)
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
    const abierta = (
      await como(vet, request(m1.url).post('/api/atenciones'))
        .send({ mascotaId: mascota, tipo: 'URGENCIA', citaId: d.atencionId })
        .expect(201)
    ).body;
    return { vet, tutor, mascota, servicio, atencionId: abierta.atencionId as string };
  }

  it('el evento escrito en el outbox por la API cumple el contrato completo, con la correlación de la petición, y ATENCION_FINALIZADA lleva los insumos reales', async () => {
    m1.farmacia.productos = [productoVacuna()];
    const { vet, tutor, mascota, servicio, atencionId } = await consultaCompleta(true);
    const LOTE = 'b2222222-2222-4222-8222-222222222222';

    // Todo por la API: un servicio, una vacuna con dosis y la próxima dosis editada.
    await como(vet, request(m1.url).post(`/api/atenciones/${atencionId}/servicios`), null)
      .send({ servicioId: servicio.servicioId, cantidad: 1 })
      .expect(201);
    const vacuna = (
      await como(vet, request(m1.url).post(`/api/atenciones/${atencionId}/insumos`))
        .send({
          productoId: productoVacuna().productoId,
          loteId: LOTE,
          cantidad: '1',
          dosisCodigo: 'RABIA',
          proximaDosisFecha: '2027-12-02',
        })
        .expect(201)
    ).body;
    expect(vacuna.proximaDosisFecha).toBe('2027-12-02');

    m1.dobles.reloj.fijar(new Date(ejemplo.ocurridoEn));
    await como(vet, request(m1.url).post(`/api/atenciones/${atencionId}/finalizar`), null)
      .set('X-Correlacion-Id', ejemplo.correlacionId)
      .send({ version: 1 })
      .expect(200);

    const filas = m1.dobles.outbox.filas;
    expect(filas.map((f) => f.tipoEvento)).toEqual(['VACUNA_APLICADA', 'ATENCION_FINALIZADA']);

    // VACUNA_APLICADA: cumple el contrato y, salvo lo que genera la clínica, es el del ejemplo.
    const aviso = filas[0];
    expect(aviso.routingKey).toBe(contrato.routingKey);
    expect(problemasContraContrato(aviso.sobre)).toEqual([]);
    expect(aviso.sobre.clinicaId).toBe(ejemplo.clinicaId);
    expect(aviso.sobre.correlacionId).toBe(ejemplo.correlacionId);
    expect(aviso.sobre.ocurridoEn).toBe(ejemplo.ocurridoEn);
    expect(aviso.sobre.datos).toEqual({
      aplicacionId: m1.dobles.vacunas.vacunas[0].id,
      atencionId,
      sedeId: SEDE_1,
      aplicadaEn: ejemplo.ocurridoEn,
      mascota: { mascotaId: mascota, nombre: 'Luna', especieCodigo: 'CANINO' },
      tutor: {
        tutorId: tutor,
        nombre: 'Ana Pérez',
        email: 'ana@example.com',
        telefono: '3001234567',
        aceptaRecordatorios: true,
      },
      vacuna: {
        productoId: productoVacuna().productoId,
        nombre: 'Vacuna antirrábica',
        loteId: LOTE,
        codigoLote: 'L-2027-009',
        dosisCodigo: 'RABIA',
        dosisNombre: 'Rabia (refuerzo anual)',
      },
      proximaDosisFecha: '2027-12-02',
    });

    // ATENCION_FINALIZADA: su prueba de contrato sigue valiendo con insumos REALES (los de la API).
    const finalizada = filas[1];
    expect(problemasDeAtencionFinalizada(finalizada.sobre)).toEqual([]);
    expect((finalizada.sobre.datos as any).insumos).toEqual([
      {
        lineaId: vacuna.lineaId,
        productoId: productoVacuna().productoId,
        loteId: LOTE,
        codigoLote: 'L-2027-009',
        nombre: 'Vacuna antirrábica',
        cantidad: '1',
        unidad: 'dosis',
        facturable: true,
        precioBase: '45000.00',
        categoriaImpuesto: 'EXENTO',
      },
    ]);
  });
});
