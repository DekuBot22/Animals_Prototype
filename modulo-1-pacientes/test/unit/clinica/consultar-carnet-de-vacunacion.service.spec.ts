// Feature M1-015
// Unitarias de M1-015: el cálculo de la fecha sugerida y del estado de cada dosis pendiente (dominio) y
// el caso de uso con puertos simulados. Todo con fechas y reloj fijos: nada depende de la hora de la
// corrida (lección 4). «Hoy» de la mayoría de las pruebas: 2026-12-03 en Bogotá.
import { ConsultarCarnetDeVacunacionService } from '../../../src/application/services/clinica/consultar-carnet-de-vacunacion.service';
import { ProhibidoError } from '../../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { DosisEsquema } from '../../../src/domain/model/catalogos/esquema-vacunacion';
import {
  calcularPendientes,
  Carnet,
  estadoDeDosis,
  type DosisDeEsquema,
  type VacunaDelCarnet,
} from '../../../src/domain/model/clinica/carnet';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { VacunaAplicada } from '../../../src/domain/model/clinica/vacuna-aplicada';
import { RelojFijo } from '../../support/atenciones-memoria';
import { unaMascota } from '../../support/mascota-ejemplo';

const BOGOTA = 'America/Bogota';
const HOY = '2026-12-03';
const RELOJ_HOY = new Date('2026-12-03T15:00:00Z');

const d = (
  dosisCodigo: string,
  orden: number,
  edadMinimaSemanas: number,
  intervaloDias: number | null,
): DosisDeEsquema => ({
  dosisCodigo,
  nombre: `Dosis ${dosisCodigo}`,
  orden,
  edadMinimaSemanas,
  intervaloDias,
});
const v = (
  dosisCodigo: string,
  aplicadaEn: string,
  id = `v-${dosisCodigo}-${aplicadaEn}`,
): VacunaDelCarnet => ({
  id,
  aplicadaEn: new Date(aplicadaEn),
  nombreVacuna: 'Múltiple',
  dosisCodigo,
  dosisNombre: `Dosis ${dosisCodigo}`,
  codigoLote: 'L-1',
  veterinarioNombre: 'Dra. Laura Gómez',
  proximaDosisFecha: null,
});
const ESQUEMA_3 = [d('D1', 1, 6, 21), d('D2', 2, 9, 21), d('D3', 3, 12, null)];

describe('estadoDeDosis (FR-002)', () => {
  it('Vencida si la fecha sugerida ya pasó; Próxima desde hoy hasta hoy + 30 días; Al día después', () => {
    expect(estadoDeDosis('2026-12-02', HOY)).toBe('VENCIDA');
    expect(estadoDeDosis('2026-12-03', HOY)).toBe('PROXIMA');
    expect(estadoDeDosis('2027-01-02', HOY)).toBe('PROXIMA');
    expect(estadoDeDosis('2027-01-03', HOY)).toBe('AL_DIA');
  });

  it('sin fecha sugerida (mascota sin nacimiento) es Próxima', () => {
    expect(estadoDeDosis(null, HOY)).toBe('PROXIMA');
  });
});

describe('calcularPendientes (FR-002, FR-004)', () => {
  it('Pendientes: de un esquema de tres dosis con dos aplicadas, la tercera sale con su fecha sugerida y «Vencida»', () => {
    // Nació el 2026-09-01; D1 el 2026-10-13 y D2 el 2026-11-03: D3 = 2026-11-03 + 21 = 2026-11-24.
    const r = calcularPendientes(
      ESQUEMA_3,
      [v('D1', '2026-10-13T15:00:00Z'), v('D2', '2026-11-03T15:00:00Z')],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(r).toEqual([
      {
        dosisCodigo: 'D3',
        dosisNombre: 'Dosis D3',
        fechaSugerida: '2026-11-24',
        estado: 'VENCIDA',
      },
    ]);
  });

  it('la misma dosis es «Próxima» si su fecha cae dentro de los próximos 30 días', () => {
    const r = calcularPendientes(
      ESQUEMA_3,
      [v('D1', '2026-11-20T15:00:00Z'), v('D2', '2026-12-01T15:00:00Z')],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(r).toEqual([
      {
        dosisCodigo: 'D3',
        dosisNombre: 'Dosis D3',
        fechaSugerida: '2026-12-22',
        estado: 'PROXIMA',
      },
    ]);
  });

  it('Al día: una dosis pendiente a más de 30 días queda «Al día» y el carnet está al día', () => {
    const carnet = Carnet.componer(
      [v('D1', '2026-12-01T15:00:00Z')],
      [d('D1', 1, 6, 60), d('D2', 2, 14, null)],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(carnet.pendientes).toEqual([
      { dosisCodigo: 'D2', dosisNombre: 'Dosis D2', fechaSugerida: '2027-01-30', estado: 'AL_DIA' },
    ]);
    expect(carnet.alDia).toBe(true);
  });

  it('el carnet no está al día si hay una dosis próxima o vencida', () => {
    const vencida = Carnet.componer([], [d('D1', 1, 6, null)], '2026-09-01', HOY, BOGOTA);
    expect(vencida.pendientes[0]).toMatchObject({ fechaSugerida: '2026-10-13', estado: 'VENCIDA' });
    expect(vencida.alDia).toBe(false);
    const proxima = Carnet.componer([], [d('D1', 1, 6, null)], '2026-10-30', HOY, BOGOTA);
    expect(proxima.pendientes[0]).toMatchObject({ fechaSugerida: '2026-12-11', estado: 'PROXIMA' });
    expect(proxima.alDia).toBe(false);
  });

  it('FR-004: la primera dosis es nacimiento + edad mínima × 7 días; las pendientes siguientes encadenan el intervalo', () => {
    const r = calcularPendientes(ESQUEMA_3, [], '2026-09-01', HOY, BOGOTA);
    expect(r.map((p) => p.fechaSugerida)).toEqual(['2026-10-13', '2026-11-03', '2026-11-24']);
  });

  it('FR-004: la dosis siguiente parte de la fecha en que se aplicó la anterior (no de la sugerida)', () => {
    // D1 se aplicó tarde (2026-11-10): D2 = 2026-12-01, no 2026-11-03.
    const r = calcularPendientes(
      ESQUEMA_3,
      [v('D1', '2026-11-10T15:00:00Z')],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(r.map((p) => [p.dosisCodigo, p.fechaSugerida])).toEqual([
      ['D2', '2026-12-01'],
      ['D3', '2026-12-22'],
    ]);
  });

  it('Estado con la fecha local: una aplicación a las 22:00 de Bogotá (03:00 UTC del día siguiente) cuenta el día de Bogotá', () => {
    // 2026-11-04T03:00Z = 2026-11-03 22:00 en Bogotá: D2 = 2026-11-03 + 21 = 2026-11-24 (con UTC sería el 25).
    const r = calcularPendientes(
      [d('D1', 1, 6, 21), d('D2', 2, 9, null)],
      [v('D1', '2026-11-04T03:00:00Z')],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(r[0].fechaSugerida).toBe('2026-11-24');
  });

  it('Sin fecha de nacimiento: la primera dosis sale pendiente, sin fecha sugerida y «Próxima»; el carnet no queda al día', () => {
    const carnet = Carnet.componer([], ESQUEMA_3, null, HOY, BOGOTA);
    expect(carnet.pendientes).toEqual([
      { dosisCodigo: 'D1', dosisNombre: 'Dosis D1', fechaSugerida: null, estado: 'PROXIMA' },
      { dosisCodigo: 'D2', dosisNombre: 'Dosis D2', fechaSugerida: null, estado: 'PROXIMA' },
      { dosisCodigo: 'D3', dosisNombre: 'Dosis D3', fechaSugerida: null, estado: 'PROXIMA' },
    ]);
    expect(carnet.alDia).toBe(false);
  });

  it('sin nacimiento pero con la primera aplicada, la siguiente sí tiene fecha (la de la aplicación + intervalo)', () => {
    const r = calcularPendientes(ESQUEMA_3, [v('D1', '2026-11-20T15:00:00Z')], null, HOY, BOGOTA);
    expect(r[0]).toMatchObject({
      dosisCodigo: 'D2',
      fechaSugerida: '2026-12-11',
      estado: 'PROXIMA',
    });
  });

  it('Sin esquema para la especie (sin dosis) no hay pendientes y el carnet está al día', () => {
    const carnet = Carnet.componer([v('X', '2026-11-20T15:00:00Z')], [], '2026-09-01', HOY, BOGOTA);
    expect(carnet.pendientes).toEqual([]);
    expect(carnet.aplicadas).toHaveLength(1);
    expect(carnet.alDia).toBe(true);
  });

  it('si la dosis anterior no tiene intervalo, la siguiente se calcula desde el nacimiento', () => {
    const r = calcularPendientes(
      [d('D1', 1, 6, null), d('D2', 2, 12, null)],
      [],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(r.map((p) => p.fechaSugerida)).toEqual(['2026-10-13', '2026-11-24']);
  });

  it('una dosis aplicada dos veces cuenta la última; una dosis que ya no está en el esquema no es pendiente', () => {
    const r = calcularPendientes(
      [d('D1', 1, 6, 365)],
      [
        v('D1', '2025-01-10T15:00:00Z'),
        v('D1', '2026-02-10T15:00:00Z'),
        v('VIEJA', '2026-01-01T15:00:00Z'),
      ],
      '2024-01-01',
      HOY,
      BOGOTA,
    );
    expect(r).toEqual([]);
  });

  it('las dosis se recorren por `orden`, no por el orden en que llegan', () => {
    const r = calcularPendientes(
      [ESQUEMA_3[2], ESQUEMA_3[0], ESQUEMA_3[1]],
      [],
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(r.map((p) => p.dosisCodigo)).toEqual(['D1', 'D2', 'D3']);
  });
});

describe('Carnet.componer', () => {
  it('las aplicadas salen de la más antigua a la más reciente', () => {
    const carnet = Carnet.componer(
      [v('D2', '2026-11-03T15:00:00Z', 'b'), v('D1', '2026-10-13T15:00:00Z', 'a')],
      ESQUEMA_3,
      '2026-09-01',
      HOY,
      BOGOTA,
    );
    expect(carnet.aplicadas.map((a) => a.id)).toEqual(['a', 'b']);
  });
});

describe('Consultar carnet de vacunación: el caso de uso', () => {
  const ESPECIE = 'e-1';
  const vacunaAplicada = (n: number, dosisCodigo: string, aplicadaEn: string) =>
    new VacunaAplicada({
      id: `va-${n}`,
      clinicaId: 'c-1',
      sedeId: 's-1',
      mascotaId: 'm-1',
      atencionId: `a-${n}`,
      insumoLineaId: `l-${n}`,
      productoId: 'p-1',
      nombreVacuna: 'Múltiple',
      loteId: 'lote-1',
      codigoLote: `L-${n}`,
      dosisCodigo,
      dosisNombre: `Dosis ${dosisCodigo}`,
      aplicadaEn: new Date(aplicadaEn),
      proximaDosisFecha: '2026-12-01',
      veterinarioId: 'v-1',
      veterinarioNombre: 'Dra. Laura Gómez',
    });
  const dosisEsquema = (c: DosisDeEsquema, activa = true) =>
    new DosisEsquema({ id: `id-${c.dosisCodigo}`, activa, ...c });

  function servicio(opciones: {
    mascota?: ReturnType<typeof unaMascota> | null;
    dosis?: DosisEsquema[];
    esquema?: boolean;
    vacunas?: VacunaAplicada[];
    reloj?: Date;
  }) {
    const consultas: Array<[string, unknown[]]> = [];
    const mascota =
      opciones.mascota === undefined ? unaMascota({ especieId: ESPECIE }) : opciones.mascota;
    const vacunas = opciones.vacunas ?? [];
    const casoDeUso = new ConsultarCarnetDeVacunacionService(
      {
        buscar: async (...a: unknown[]) => (consultas.push(['mascota', a]), mascota),
      } as never,
      {
        buscar: async () => ({
          id: 't-1',
          nombres: 'Ana',
          apellidos: 'Pérez',
          telefono: '3001234567',
        }),
      } as never,
      { buscar: async () => ({ id: ESPECIE, nombre: 'Canino' }) } as never,
      { buscar: async () => null } as never,
      {
        buscarPorEspecie: async () =>
          opciones.esquema === false ? null : { id: 'esq-1', especieId: ESPECIE },
      } as never,
      { listar: async () => opciones.dosis ?? [] } as never,
      {
        listarPorMascota: async (...a: unknown[]) => (consultas.push(['vacunas', a]), vacunas),
      } as never,
      new RelojFijo(opciones.reloj ?? RELOJ_HOY),
    );
    return { casoDeUso, consultas };
  }
  const actor = (c: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
    usuarioId: 'u-1',
    clinicaId: 'c-1',
    nombre: 'Recepción',
    roles: ['RECEPCIONISTA'],
    sedes: ['s-1'],
    zonaHoraria: BOGOTA,
    ...c,
  });

  it('Carnet: arma mascota, tutor, aplicadas (con lote, veterinario y próxima dosis), pendientes y alDia', async () => {
    const { casoDeUso, consultas } = servicio({
      mascota: unaMascota({ especieId: ESPECIE, fechaNacimiento: '2026-09-01' }),
      dosis: ESQUEMA_3.map((c) => dosisEsquema(c)),
      vacunas: [
        vacunaAplicada(1, 'D1', '2026-10-13T15:00:00Z'),
        vacunaAplicada(2, 'D2', '2026-11-03T15:00:00Z'),
      ],
    });
    const r = await casoDeUso.consultar(actor(), 'm-1');
    expect(r.mascota).toMatchObject({
      nombre: 'Luna',
      numeroHistoria: 'HC-000001',
      especie: 'Canino',
      raza: null,
    });
    expect(r.tutor).toEqual({ tutorId: 't-1', nombre: 'Ana Pérez', telefono: '3001234567' });
    expect(r.aplicadas[0]).toEqual({
      aplicacionId: 'va-1',
      fecha: '2026-10-13T10:00:00-05:00',
      vacuna: 'Múltiple',
      dosisCodigo: 'D1',
      dosisNombre: 'Dosis D1',
      codigoLote: 'L-1',
      veterinario: 'Dra. Laura Gómez',
      proximaDosisFecha: '2026-12-01',
    });
    expect(r.pendientes).toEqual([
      {
        dosisCodigo: 'D3',
        dosisNombre: 'Dosis D3',
        fechaSugerida: '2026-11-24',
        estado: 'VENCIDA',
      },
    ]);
    expect(r.alDia).toBe(false);
    // La clínica del token acompaña cada lectura.
    expect(consultas).toEqual([
      ['mascota', ['c-1', 'm-1']],
      ['vacunas', ['c-1', 'm-1']],
    ]);
  });

  it('BR-001: la respuesta no trae diagnósticos ni datos clínicos fuera de las vacunas', async () => {
    const { casoDeUso } = servicio({
      mascota: unaMascota({
        especieId: ESPECIE,
        alergias: 'Penicilina',
        condicionesCronicas: 'Diabetes',
      }),
    });
    const texto = JSON.stringify(await casoDeUso.consultar(actor(), 'm-1'));
    expect(texto).not.toMatch(/Penicilina|Diabetes|alergias|diagnostico|pesoKg|microchip/i);
  });

  it('Sin esquema para su especie: muestra solo lo aplicado y queda al día', async () => {
    const { casoDeUso } = servicio({
      esquema: false,
      vacunas: [vacunaAplicada(1, 'D1', '2026-10-13T15:00:00Z')],
    });
    const r = await casoDeUso.consultar(actor(), 'm-1');
    expect(r.aplicadas).toHaveLength(1);
    expect(r.pendientes).toEqual([]);
    expect(r.alDia).toBe(true);
  });

  it('una mascota fallecida se consulta igual (como la historia clínica)', async () => {
    const { casoDeUso } = servicio({
      mascota: unaMascota({ especieId: ESPECIE, estado: 'FALLECIDA' }),
      vacunas: [vacunaAplicada(1, 'D1', '2026-10-13T15:00:00Z')],
    });
    const r = await casoDeUso.consultar(actor(), 'm-1');
    expect(r.mascota.estado).toBe('FALLECIDA');
    expect(r.aplicadas).toHaveLength(1);
  });

  it('las dosis inactivas del esquema no son pendientes', async () => {
    const { casoDeUso } = servicio({
      dosis: [dosisEsquema(d('D1', 1, 6, null), false)],
    });
    expect((await casoDeUso.consultar(actor(), 'm-1')).pendientes).toEqual([]);
  });

  it('Estado con la fecha local de la clínica: a las 22:00 del 3 de dic en Bogotá (UTC ya es 4) hoy sigue siendo el 3', async () => {
    const dosis = [dosisEsquema(d('D1', 1, 6, null))];
    // Nació el 2026-10-21: D1 = 6 semanas (42 días) después = 2026-12-02.
    const nacida = unaMascota({ especieId: ESPECIE, fechaNacimiento: '2026-10-21' });
    const noche = servicio({ mascota: nacida, dosis, reloj: new Date('2026-12-04T03:00:00Z') });
    const r1 = await noche.casoDeUso.consultar(actor(), 'm-1');
    expect(r1.pendientes[0]).toMatchObject({ fechaSugerida: '2026-12-02', estado: 'VENCIDA' });
    // Una dosis para el 2026-12-03 sigue «Próxima» a las 22:00 de ese día en Bogotá (no «Vencida»).
    const hoyMismo = servicio({
      mascota: unaMascota({ especieId: ESPECIE, fechaNacimiento: '2026-10-22' }),
      dosis,
      reloj: new Date('2026-12-04T03:00:00Z'),
    });
    expect((await hoyMismo.casoDeUso.consultar(actor(), 'm-1')).pendientes[0]).toMatchObject({
      fechaSugerida: '2026-12-03',
      estado: 'PROXIMA',
    });
  });

  it('una mascota que no existe en la clínica es MASCOTA_NO_ENCONTRADA; sin clínica en el token, PROHIBIDO', async () => {
    const { casoDeUso } = servicio({ mascota: null });
    await expect(casoDeUso.consultar(actor(), 'm-9')).rejects.toBeInstanceOf(
      MascotaNoEncontradaError,
    );
    await expect(casoDeUso.consultar(actor({ clinicaId: null }), 'm-1')).rejects.toBeInstanceOf(
      ProhibidoError,
    );
  });
});
