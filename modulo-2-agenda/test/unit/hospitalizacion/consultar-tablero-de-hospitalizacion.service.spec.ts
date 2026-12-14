// Feature M2-013
import { ConsultarTableroDeHospitalizacionService } from '../../../src/application/services/hospitalizacion/consultar-tablero-de-hospitalizacion.service';
import {
  inicioDelDiaLocalSiguiente,
  nochesTranscurridas,
  Tablero,
  type JaulaDelTablero,
} from '../../../src/domain/model/hospitalizacion/tablero';
import type { DatosContexto } from '../../../src/domain/model/shared/contexto';
import {
  AHORA_TABLERO,
  ESTANCIA_ID,
  ESTANCIA_TABLERO,
  INGRESO_EN,
  JAULA_ID,
  ZONA_TABLERO,
} from '../../support/tablero-hospitalizacion';
import { CLINICA_A, SEDE_1, SEDE_2 } from '../../support/tokens';

const jaula: JaulaDelTablero = {
  jaulaId: JAULA_ID,
  codigo: 'G-01',
  area: 'GENERAL',
  estado: 'ACTIVA',
  ocupante: ESTANCIA_TABLERO,
};

describe('Dominio del tablero de hospitalización', () => {
  it('Medianoche local: dos instantes del mismo día UTC pueden contar una noche', () => {
    expect(nochesTranscurridas(INGRESO_EN, AHORA_TABLERO, ZONA_TABLERO)).toBe(1);
    expect(nochesTranscurridas(INGRESO_EN, new Date('2026-11-30T04:59:59Z'), ZONA_TABLERO)).toBe(0);
    expect(nochesTranscurridas(INGRESO_EN, new Date('2026-11-30T05:00:00Z'), ZONA_TABLERO)).toBe(1);
  });

  it('La zona de la clínica manda incluso si la fecha del servidor es otra', () => {
    const antes = new Date('2026-12-01T14:50:00Z');
    const despues = new Date('2026-12-01T15:10:00Z');
    expect(nochesTranscurridas(antes, despues, 'Asia/Tokyo')).toBe(1);
    expect(nochesTranscurridas(antes, despues, 'America/Bogota')).toBe(0);
  });

  it('Cuenta días de calendario durante un cambio de horario de verano', () => {
    const antes = new Date('2026-03-08T05:00:00Z');
    const despues = new Date('2026-03-09T04:00:00Z');
    expect(nochesTranscurridas(antes, despues, 'America/New_York')).toBe(1);
  });

  it('Usa el primer instante del día siguiente cuando São Paulo salta la medianoche', () => {
    expect(inicioDelDiaLocalSiguiente('2018-11-03', 'America/Sao_Paulo').toISOString()).toBe(
      '2018-11-04T03:00:00.000Z',
    );
  });

  it('Agrupa en orden de dominio, ordena por código y conserva jaulas vacías y fuera de servicio', () => {
    const tablero = new Tablero([
      { ...jaula, area: 'UCI', codigo: 'U-02', ocupante: null },
      { ...jaula, codigo: 'G-10', ocupante: null },
      { ...jaula, codigo: 'G-2', ocupante: null, estado: 'FUERA_DE_SERVICIO' },
      { ...jaula, area: 'AISLAMIENTO', codigo: 'A-01', ocupante: null },
      { ...jaula, codigo: 'G-1' },
    ]).proyectar(AHORA_TABLERO, ZONA_TABLERO, () => '/atenciones');
    expect(
      tablero.areas.map(({ area, jaulas }) => [area, jaulas.map(({ codigo }) => codigo)]),
    ).toEqual([
      ['GENERAL', ['G-1', 'G-2', 'G-10']],
      ['AISLAMIENTO', ['A-01']],
      ['UCI', ['U-02']],
    ]);
    expect(tablero.areas[0].jaulas[0].ocupante).toMatchObject({
      noches: 1,
      requiereAlta: false,
      ingresoEn: '2026-11-29T23:50:00-05:00',
      urlEvolucion: '/atenciones',
    });
    expect(tablero.areas[0].jaulas[1]).toMatchObject({
      estado: 'FUERA_DE_SERVICIO',
      ocupante: null,
    });
    expect(new Tablero([]).proyectar(AHORA_TABLERO, ZONA_TABLERO, () => '')).toEqual({ areas: [] });
  });
});

function preparar(datos: Partial<DatosContexto> = {}) {
  const contexto: DatosContexto = {
    clinicaId: CLINICA_A,
    sedes: [SEDE_1],
    sedeActiva: SEDE_1,
    zonaHoraria: ZONA_TABLERO,
    roles: ['VETERINARIO'],
    correlacionId: 'correlacion',
    ...datos,
  };
  const consultas = {
    tablero: jest.fn().mockResolvedValue([jaula]),
    detalle: jest.fn().mockResolvedValue(ESTANCIA_TABLERO),
    historial: jest.fn().mockResolvedValue({ items: [], total: 0, pagina: 1, tamanoPagina: 20 }),
  };
  const reloj = jest.fn(() => AHORA_TABLERO);
  const servicio = new ConsultarTableroDeHospitalizacionService(
    { clinicaId: () => CLINICA_A, obtener: () => contexto, obtenerOpcional: () => contexto },
    consultas,
    reloj,
    'https://pacientes.example.com/',
  );
  return { servicio, consultas, reloj };
}

describe('ConsultarTableroDeHospitalizacionService', () => {
  it('Proyecta el tablero de la clínica y sede con un solo instante y construye el enlace de evolución', async () => {
    const { consultas, servicio, reloj } = preparar();
    const { areas } = await servicio.tablero();
    expect(consultas.tablero).toHaveBeenCalledWith(CLINICA_A, SEDE_1);
    expect(reloj).toHaveBeenCalledTimes(1);
    expect(areas[0].jaulas[0].ocupante?.urlEvolucion).toBe(
      `https://pacientes.example.com/atenciones?mascotaId=${ESTANCIA_TABLERO.mascotaId}&hospitalizacionId=${ESTANCIA_ID}`,
    );
  });

  it('Sin sede activa el tablero devuelve SEDE_NO_PERMITIDA sin consultar', async () => {
    const { consultas, servicio } = preparar({ sedeActiva: undefined });
    await expect(servicio.tablero()).rejects.toMatchObject({
      http: 403,
      codigo: 'SEDE_NO_PERMITIDA',
    });
    expect(consultas.tablero).not.toHaveBeenCalled();
  });

  it('404 de otra sede aunque la hospitalización exista en la clínica', async () => {
    const { servicio } = preparar({ sedes: [SEDE_2] });
    await expect(servicio.detalle(ESTANCIA_ID)).rejects.toMatchObject({
      http: 404,
      codigo: 'HOSPITALIZACION_NO_ENCONTRADA',
    });
  });

  it('Tras el alta usa las noches y el offset de las fechas de la estancia', async () => {
    const { servicio, consultas, reloj } = preparar();
    consultas.detalle.mockResolvedValue({
      ...ESTANCIA_TABLERO,
      estado: 'CERRADA',
      altaEn: INGRESO_EN,
      motivoAlta: 'MEJORIA',
    });
    await expect(servicio.detalle(ESTANCIA_ID)).resolves.toMatchObject({
      estado: 'CERRADA',
      altaEn: '2026-11-29T23:50:00-05:00',
      noches: 0,
    });
    expect(reloj).not.toHaveBeenCalled();
  });

  it('Historial filtra por la sede activa, con fin exclusivo y límites locales que respetan DST', async () => {
    const { servicio, consultas } = preparar({
      zonaHoraria: 'America/New_York',
      sedes: [SEDE_1, SEDE_2],
      sedeActiva: SEDE_2,
    });
    await servicio.historial({
      desde: '2026-03-08',
      hasta: '2026-03-08',
      estado: 'ACTIVA',
      pagina: 2,
      tamanoPagina: 5,
    });
    expect(consultas.historial).toHaveBeenCalledWith(CLINICA_A, {
      sedes: [SEDE_2],
      estado: 'ACTIVA',
      inicio: new Date('2026-03-08T05:00:00Z'),
      finExclusivo: new Date('2026-03-09T04:00:00Z'),
      pagina: 2,
      tamanoPagina: 5,
    });
  });

  it('Historial sin cabecera consulta todas las sedes del token con la paginación de la base', async () => {
    const { servicio, consultas } = preparar({ sedeActiva: undefined, sedes: [SEDE_1, SEDE_2] });
    await servicio.historial({});
    expect(consultas.historial).toHaveBeenCalledWith(
      CLINICA_A,
      expect.objectContaining({
        sedes: [SEDE_1, SEDE_2],
        pagina: 1,
        tamanoPagina: 20,
      }),
    );
  });

  it('Historial acepta el último día representable como AAAA-MM-DD', async () => {
    const { servicio, consultas } = preparar();
    await servicio.historial({ hasta: '9999-12-31' });
    expect(consultas.historial).toHaveBeenCalledWith(
      CLINICA_A,
      expect.objectContaining({ finExclusivo: new Date('+010000-01-01T05:00:00Z') }),
    );
  });
});
