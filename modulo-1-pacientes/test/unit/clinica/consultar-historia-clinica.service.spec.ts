// Feature M1-013
// Feature M1-014
// Unitarias de M1-013: el filtro, la unión ordenada de las fuentes, el rechazo de borradores, la curva
// de peso y el caso de uso con el doble en memoria del acceso a datos (sin Nest ni base). Todo con
// fechas fijas: nada depende de la hora de la corrida. M1-014: las adendas debajo de cada atención.
import { DatosInvalidosError, ProhibidoError } from '../../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { ConsultarHistoriaClinicaService } from '../../../src/application/services/clinica/consultar-historia-clinica.service';
import { Adenda } from '../../../src/domain/model/clinica/adenda';
import { Atencion } from '../../../src/domain/model/clinica/atencion';
import {
  compararRegistros,
  exigirPaginaRecorrible,
  HistoriaClinica,
  MAXIMO_DE_REGISTROS_RECORRIBLES,
  puntoDePeso,
  registroDeAtencion,
  validarFiltroDeHistoria,
  type RegistroDeHistoria,
} from '../../../src/domain/model/clinica/historia-clinica';
import { ExamenFisico } from '../../../src/domain/model/clinica/examen-fisico';
import { VacunaAplicada } from '../../../src/domain/model/clinica/vacuna-aplicada';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { MascotaRepositoryPort } from '../../../src/domain/ports/out/registro/mascota.repository.port';
import { AdendasMemoria, AlmacenAdendas } from '../../support/adendas-memoria';
import { AlmacenAtenciones, RelojFijo } from '../../support/atenciones-memoria';
import { AlmacenConsentimientos } from '../../support/consentimientos-memoria';
import { HistoriaClinicaMemoria } from '../../support/historia-clinica-memoria';
import { unaMascota } from '../../support/mascota-ejemplo';
import { AlmacenRecetas } from '../../support/recetas-memoria';
import { AlmacenVacunas } from '../../support/vacunas-memoria';

const CLINICA = 'c-1';
const MASCOTA = 'm-1';
const BOGOTA = 'America/Bogota';
const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: 'v-1',
  clinicaId: CLINICA,
  nombre: 'Dra. Laura Gómez',
  roles: ['VETERINARIO'],
  sedes: ['s-1'],
  zonaHoraria: BOGOTA,
  ...cambios,
});

const finalizada = (n: number, cuando: Date, peso?: string, mascotaId = MASCOTA): Atencion =>
  Atencion.iniciar(
    {
      id: `a-${String(n).padStart(4, '0')}`,
      clinicaId: CLINICA,
      sedeId: 's-1',
      mascotaId,
      tutorId: 't-1',
      tipo: 'CONSULTA',
      motivo: `Motivo ${n}`,
      veterinarioId: 'v-1',
      veterinarioNombre: 'Dra. Laura Gómez',
    },
    cuando,
  )
    .conBorrador({ motivo: `Motivo ${n}`, examenFisico: peso ? { pesoKg: peso } : undefined })
    .finalizar(cuando);

const borrador = (n: number): Atencion =>
  Atencion.iniciar(
    {
      id: `b-${n}`,
      clinicaId: CLINICA,
      sedeId: 's-1',
      mascotaId: MASCOTA,
      tutorId: 't-1',
      tipo: 'CONSULTA',
      veterinarioId: 'v-2',
      veterinarioNombre: 'Dr. Pablo Ruiz',
    },
    new Date('2026-12-01T10:00:00Z'),
  );

const vacuna = (n: number, cuando: Date, atencionId: string): VacunaAplicada =>
  new VacunaAplicada({
    id: `v-${String(n).padStart(4, '0')}`,
    clinicaId: CLINICA,
    sedeId: 's-1',
    mascotaId: MASCOTA,
    atencionId,
    insumoLineaId: `l-${n}`,
    productoId: 'p-1',
    nombreVacuna: 'Triple canina',
    loteId: 'lote-1',
    codigoLote: 'L-2027-009',
    dosisCodigo: 'REFUERZO',
    dosisNombre: 'Refuerzo anual',
    aplicadaEn: cuando,
    proximaDosisFecha: null,
    veterinarioId: 'v-1',
    veterinarioNombre: 'Dra. Laura Gómez',
  });

function armar() {
  const adendas = new AlmacenAdendas();
  const reloj = new RelojFijo(new Date('2026-12-03T15:00:00Z'));
  const adendasMemoria = new AdendasMemoria(adendas, reloj);
  const atenciones = new AlmacenAtenciones();
  const vacunas = new AlmacenVacunas();
  const doble = new HistoriaClinicaMemoria(
    atenciones,
    vacunas,
    new AlmacenRecetas(),
    new AlmacenConsentimientos(),
  );
  const mascotas = {
    buscar: async (clinicaId: string, id: string) =>
      clinicaId === CLINICA && id === MASCOTA
        ? unaMascota({ id: MASCOTA, clinicaId: CLINICA })
        : null,
  } as unknown as MascotaRepositoryPort;
  return {
    atenciones,
    vacunas,
    adendas,
    adendasMemoria,
    reloj,
    doble,
    servicio: new ConsultarHistoriaClinicaService(doble, mascotas, adendasMemoria),
  };
}

describe('validarFiltroDeHistoria', () => {
  it('sin filtro: todos los tipos y sin límites de fecha', () => {
    const f = validarFiltroDeHistoria({}, BOGOTA);
    expect(f.tipos).toEqual(['ATENCION', 'VACUNA', 'RECETA', 'CONSENTIMIENTO']);
    expect(f.desde).toBeNull();
    expect(f.hasta).toBeNull();
  });

  it('las fechas son días de la clínica: desde su primer instante, hasta el último del día', () => {
    const f = validarFiltroDeHistoria(
      { tipo: 'VACUNA', desde: '2026-12-01', hasta: '2026-12-01' },
      BOGOTA,
    );
    expect(f.tipos).toEqual(['VACUNA']);
    expect(f.desde?.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(f.hasta?.toISOString()).toBe('2026-12-02T05:00:00.000Z');
  });

  it('junta todos los problemas en un DATOS_INVALIDOS', () => {
    try {
      validarFiltroDeHistoria({ tipo: 'CITA', desde: '01/12/2026', hasta: 'ayer' }, BOGOTA);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect((error as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual([
        'tipo',
        'desde',
        'hasta',
      ]);
    }
    expect(() =>
      validarFiltroDeHistoria({ desde: '2026-12-02', hasta: '2026-12-01' }, BOGOTA),
    ).toThrow(DatosInvalidosError);
  });

  it('no deja recorrer más de 100000 registros', () => {
    expect(exigirPaginaRecorrible({ pagina: 1, tamanoPagina: 20 })).toBe(20);
    expect(() =>
      exigirPaginaRecorrible({ pagina: MAXIMO_DE_REGISTROS_RECORRIBLES, tamanoPagina: 2 }),
    ).toThrow(DatosInvalidosError);
  });
});

describe('dominio de la historia', () => {
  it('FR-004: un borrador nunca es un registro de la historia', () => {
    expect(() => registroDeAtencion(borrador(1))).toThrow(/solo incluye atenciones finalizadas/);
    const r = registroDeAtencion(finalizada(1, new Date('2026-12-01T15:00:00Z')));
    expect(r).toMatchObject({ tipo: 'ATENCION', referenciaId: 'a-0001', atencionId: 'a-0001' });
    expect(r.resumen).toBe('Consulta: Motivo 1');
  });

  it('ordena de más reciente a más antigua y desempata por tipo y luego por identificador descendente', () => {
    const base = { atencionId: 'x', veterinarioNombre: null, detalle: {}, resumen: '' };
    const t = new Date('2026-12-01T15:00:00Z');
    const r = (tipo: RegistroDeHistoria['tipo'], id: string, fecha = t): RegistroDeHistoria => ({
      ...base,
      tipo,
      referenciaId: id,
      fecha,
    });
    const lista = [
      r('CONSENTIMIENTO', 'k'),
      r('VACUNA', 'b'),
      r('VACUNA', 'c'),
      r('RECETA', 'z'),
      r('ATENCION', 'a'),
      r('ATENCION', 'old', new Date('2026-11-01T00:00:00Z')),
    ].sort(compararRegistros);
    expect(lista.map((x) => x.referenciaId)).toEqual(['a', 'z', 'c', 'b', 'k', 'old']);
  });

  it('FR-003: la curva toma el peso de cada atención finalizada y omite las que no lo midieron', () => {
    const fecha = new Date('2026-12-01T15:00:00Z');
    expect(puntoDePeso('a-1', fecha, ExamenFisico.desde({ pesoKg: '12.4' }))).toEqual({
      atencionId: 'a-1',
      fecha,
      pesoKg: '12.40',
    });
    expect(puntoDePeso('a-1', fecha, null)).toBeNull();
    expect(puntoDePeso('a-1', null, ExamenFisico.desde({ pesoKg: '12.4' }))).toBeNull();
  });

  it('une las fuentes, corta la página y entrega la curva de la más antigua a la más reciente', () => {
    const a = (n: number) => registroDeAtencion(finalizada(n, new Date(Date.UTC(2026, 10, n, 12))));
    const historia = HistoriaClinica.componer(
      [{ total: 3, registros: [a(3), a(2), a(1)] }],
      [
        { atencionId: 'a-3', fecha: new Date('2026-11-03T12:00:00Z'), pesoKg: '13.00' },
        { atencionId: 'a-1', fecha: new Date('2026-11-01T12:00:00Z'), pesoKg: '12.00' },
      ],
      { pagina: 2, tamanoPagina: 2 },
    );
    expect(historia.registros.map((r) => r.referenciaId)).toEqual(['a-0001']);
    expect(historia.total).toBe(3);
    expect(historia.curvaDePeso.map((p) => p.pesoKg)).toEqual(['12.00', '13.00']);
  });
});

describe('ConsultarHistoriaClinicaService', () => {
  it('Línea de tiempo: atenciones y vacunas mezcladas, de más reciente a más antigua, con hora de la clínica', async () => {
    const { atenciones, vacunas, servicio } = armar();
    const a1 = finalizada(1, new Date('2026-12-01T15:00:00Z'));
    const a2 = finalizada(2, new Date('2026-12-02T15:00:00Z'), '12.40');
    atenciones.atenciones.set(a1.id, a1);
    atenciones.atenciones.set(a2.id, a2);
    vacunas.vacunas.push(vacuna(1, new Date('2026-12-01T16:00:00Z'), a1.id));

    const res = await servicio.consultar(actor(), MASCOTA, {});
    expect(res.items.map((i) => [i.tipo, i.referenciaId])).toEqual([
      ['ATENCION', 'a-0002'],
      ['VACUNA', 'v-0001'],
      ['ATENCION', 'a-0001'],
    ]);
    expect(res.items[0].fecha).toBe('2026-12-02T10:00:00-05:00');
    expect(res.total).toBe(3);
    expect(res.curvaPeso).toEqual([
      { atencionId: 'a-0002', fecha: '2026-12-02T10:00:00-05:00', pesoKg: '12.40' },
    ]);
  });

  it('Borradores: una atención en borrador no aparece ni cuenta en el total', async () => {
    const { atenciones, servicio } = armar();
    const a = finalizada(1, new Date('2026-12-01T15:00:00Z'));
    const b = borrador(1);
    atenciones.atenciones.set(a.id, a);
    atenciones.atenciones.set(b.id, b);
    const res = await servicio.consultar(actor(), MASCOTA, {});
    expect(res.items.map((i) => i.referenciaId)).toEqual(['a-0001']);
    expect(res.total).toBe(1);
  });

  it('el filtro por tipo solo consulta la fuente pedida', async () => {
    const { atenciones, doble, servicio } = armar();
    const a = finalizada(1, new Date('2026-12-01T15:00:00Z'));
    atenciones.atenciones.set(a.id, a);
    await servicio.consultar(actor(), MASCOTA, { tipo: 'VACUNA' });
    expect(doble.lecturas).toEqual({
      atenciones: 0,
      vacunas: 1,
      recetas: 0,
      consentimientos: 0,
      curva: 1,
    });
  });

  it('NFR-001: con 200 atenciones la primera página pide solo sus primeros 20 a cada fuente y sigue ordenada', async () => {
    const { atenciones, doble, servicio } = armar();
    for (let n = 1; n <= 200; n++) {
      const a = finalizada(n, new Date(Date.UTC(2026, 0, 1, 0, n)));
      atenciones.atenciones.set(a.id, a);
    }
    const res = await servicio.consultar(actor(), MASCOTA, {});
    expect(doble.limites).toEqual([20, 20, 20, 20]);
    expect(res.total).toBe(200);
    expect(res.items).toHaveLength(20);
    expect(res.items[0].referenciaId).toBe('a-0200');
    expect(res.items[19].referenciaId).toBe('a-0181');
    const ultima = await servicio.consultar(actor(), MASCOTA, { pagina: '10' });
    expect(ultima.items[19].referenciaId).toBe('a-0001');
  });

  it('el rango de fechas incluye todo el día hasta (hora de la clínica) y deja fuera lo demás', async () => {
    const { atenciones, servicio } = armar();
    // 2 dic 22:30 en Bogotá = 3 dic 03:30Z; 3 dic 00:10 en Bogotá = 3 dic 05:10Z.
    const dentro = finalizada(1, new Date('2026-12-03T03:30:00Z'));
    const fuera = finalizada(2, new Date('2026-12-03T05:10:00Z'));
    atenciones.atenciones.set(dentro.id, dentro);
    atenciones.atenciones.set(fuera.id, fuera);
    const res = await servicio.consultar(actor(), MASCOTA, {
      desde: '2026-12-02',
      hasta: '2026-12-02',
    });
    expect(res.items.map((i) => i.referenciaId)).toEqual(['a-0001']);
  });

  it('MASCOTA_NO_ENCONTRADA si no existe o es de otra clínica; PROHIBIDO sin clínica', async () => {
    const { servicio } = armar();
    await expect(servicio.consultar(actor(), 'otra', {})).rejects.toBeInstanceOf(
      MascotaNoEncontradaError,
    );
    await expect(
      servicio.consultar(actor({ clinicaId: 'c-2' }), MASCOTA, {}),
    ).rejects.toBeInstanceOf(MascotaNoEncontradaError);
    await expect(
      servicio.consultar(actor({ clinicaId: null }), MASCOTA, {}),
    ).rejects.toBeInstanceOf(ProhibidoError);
  });

  it('una mascota sin registros clínicos devuelve una página vacía', async () => {
    const { servicio } = armar();
    const res = await servicio.consultar(actor(), MASCOTA, {});
    expect(res).toEqual({ items: [], pagina: 1, tamanoPagina: 20, total: 0, curvaPeso: [] });
  });
});

describe('M1-014 · adendas en la historia clínica (caso de uso)', () => {
  it('SC-001: cada atención trae sus adendas con autor y hora de la clínica, de la más antigua a la más reciente', async () => {
    const { atenciones, adendasMemoria, reloj, servicio } = armar();
    const a1 = finalizada(1, new Date('2026-12-01T15:00:00Z'));
    const a2 = finalizada(2, new Date('2026-12-02T15:00:00Z'));
    atenciones.atenciones.set(a1.id, a1);
    atenciones.atenciones.set(a2.id, a2);
    const nueva = (id: string, atencionId: string, texto: string) => ({
      id,
      clinicaId: CLINICA,
      atencionId,
      texto,
      autorId: 'v-9',
      autorNombre: 'Dr. Carlos Ruiz',
    });
    await adendasMemoria.crear(nueva('d-2', a1.id, 'Segunda aclaración de la atención 1'));
    reloj.fijar(new Date('2026-12-03T14:00:00Z'));
    await adendasMemoria.crear(nueva('d-3', a1.id, 'Tercera aclaración de la atención 1'));
    reloj.fijar(new Date('2026-12-03T13:00:00Z'));
    await adendasMemoria.crear(nueva('d-1', a1.id, 'Primera aclaración, guardada antes'));

    const res = await servicio.consultar(actor(), MASCOTA, {});
    const [r2, r1] = res.items;
    expect(r2.referenciaId).toBe(a2.id);
    expect(r2.adendas).toEqual([]);
    // Se guardaron en el orden d-2, d-3, d-1, pero salen por hora de creación.
    expect(r1.adendas).toEqual([
      {
        adendaId: 'd-1',
        texto: 'Primera aclaración, guardada antes',
        autorId: 'v-9',
        autorNombre: 'Dr. Carlos Ruiz',
        creadaEn: '2026-12-03T08:00:00-05:00',
      },
      expect.objectContaining({ adendaId: 'd-3', creadaEn: '2026-12-03T09:00:00-05:00' }),
      expect.objectContaining({ adendaId: 'd-2', creadaEn: '2026-12-03T10:00:00-05:00' }),
    ]);
    // Las adendas no son registros aparte: no cambian el total.
    expect(res.total).toBe(2);
  });

  it('las adendas de otra clínica no aparecen y los registros que no son atención no llevan el campo', async () => {
    const { atenciones, vacunas, adendas, servicio } = armar();
    const a = finalizada(1, new Date('2026-12-01T15:00:00Z'));
    atenciones.atenciones.set(a.id, a);
    vacunas.vacunas.push(vacuna(1, new Date('2026-12-01T16:00:00Z'), a.id));
    adendas.adendas.push(
      new Adenda({
        id: 'd-x',
        clinicaId: 'otra-clinica',
        atencionId: a.id,
        texto: 'Adenda de otra clínica con el mismo id de atención',
        autorId: 'v-1',
        autorNombre: 'Otro',
        creadaEn: new Date('2026-12-03T15:00:00Z'),
      }),
    );
    const res = await servicio.consultar(actor(), MASCOTA, {});
    const vac = res.items.find((i) => i.tipo === 'VACUNA')!;
    expect(vac).not.toHaveProperty('adendas');
    expect(res.items.find((i) => i.tipo === 'ATENCION')!.adendas).toEqual([]);
  });

  it('con el filtro por otro tipo no se leen adendas de atenciones que no se muestran', async () => {
    const { atenciones, adendasMemoria, servicio } = armar();
    const a = finalizada(1, new Date('2026-12-01T15:00:00Z'));
    atenciones.atenciones.set(a.id, a);
    await adendasMemoria.crear({
      id: 'd-1',
      clinicaId: CLINICA,
      atencionId: a.id,
      texto: 'Aclaración que no debe salir',
      autorId: 'v-1',
      autorNombre: 'Dra. Laura Gómez',
    });
    const res = await servicio.consultar(actor(), MASCOTA, { tipo: 'VACUNA' });
    expect(JSON.stringify(res)).not.toContain('Aclaración que no debe salir');
  });
});
