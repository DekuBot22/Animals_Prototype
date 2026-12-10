// Feature M2-001
import { GestionarHorariosDeVeterinariosService } from '../../../src/application/services/horarios/gestionar-horarios-de-veterinarios.service';
import {
  AgendaVeterinario,
  horarioCubre,
} from '../../../src/domain/model/horarios/agenda-veterinario';
import { esCitaActiva } from '../../../src/domain/model/horarios/cita-en-agenda';
import type { DatosContexto } from '../../../src/domain/model/shared/contexto';
import {
  cita,
  DATOS_M0,
  FRANJA,
  HorariosEnMemoria,
  INSTANTE,
  VETERINARIO,
  VET_M0,
} from '../../support/horarios';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

describe('Dominio de horarios', () => {
  it('acepta 00:00 y 24:00 y franjas contiguas sin superposición', () => {
    const primera = { ...FRANJA, horaInicio: '00:00', horaFin: '08:00' };
    const ultima = { ...FRANJA, sedeId: SEDE_2, horaInicio: '12:00', horaFin: '24:00' };
    expect(AgendaVeterinario.reemplazarFranjas([ultima, FRANJA, primera])).toEqual([
      primera,
      FRANJA,
      ultima,
    ]);
  });

  it.each([
    { horaInicio: '08:05' },
    { horaInicio: '23:00', horaFin: '01:00' },
    { horaInicio: '24:00', horaFin: '23:45' },
    { horaFin: '24:15' },
    { horaFin: '08:00' },
    { diaSemana: 0 },
    { diaSemana: 8 },
  ])('rechaza una franja inválida %j', (cambio) => {
    expect(() => AgendaVeterinario.reemplazarFranjas([{ ...FRANJA, ...cambio }])).toThrow(
      expect.objectContaining({ codigo: 'FRANJA_INVALIDA' }),
    );
  });

  it('rechaza superposición en un mismo día y admite las mismas horas en otro día', () => {
    expect(() => AgendaVeterinario.reemplazarFranjas([FRANJA, FRANJA])).toThrow(
      expect.objectContaining({ codigo: 'FRANJA_SUPERPUESTA' }),
    );
    expect(AgendaVeterinario.reemplazarFranjas([FRANJA, { ...FRANJA, diaSemana: 2 }])).toHaveLength(
      2,
    );
  });

  it('comprueba toda la cita en la zona de la clínica y une franjas contiguas de la misma sede', () => {
    const rango = cita({
      inicio: new Date('2026-12-22T04:30:00Z'),
      fin: new Date('2026-12-22T05:00:00Z'),
    });
    const franjas = [
      { ...FRANJA, horaInicio: '22:00', horaFin: '23:45' },
      { ...FRANJA, horaInicio: '23:45', horaFin: '24:00' },
    ];
    expect(horarioCubre(franjas, SEDE_1, rango, 'America/Bogota')).toBe(true);
    expect(horarioCubre(franjas, SEDE_1, rango, 'UTC')).toBe(false);
    expect(
      horarioCubre(
        [franjas[0], { ...franjas[1], sedeId: SEDE_2 }],
        SEDE_1,
        rango,
        'America/Bogota',
      ),
    ).toBe(false);
    expect(
      horarioCubre(
        franjas,
        SEDE_1,
        { ...rango, fin: new Date('2026-12-22T05:00:00.001Z') },
        'America/Bogota',
      ),
    ).toBe(false);
  });

  it.each(['PROGRAMADA', 'EN_SALA', 'EN_ATENCION'])(
    'Cita activa en estado %s, incluidas las urgencias',
    (estado) => {
      expect(esCitaActiva({ estado, tipo: 'PROGRAMADA' })).toBe(true);
      expect(esCitaActiva({ estado, tipo: 'URGENCIA' })).toBe(true);
      expect(esCitaActiva({ estado, tipo: 'OTRA' })).toBe(false);
      expect(esCitaActiva({ estado: 'CANCELADA', tipo: 'PROGRAMADA' })).toBe(false);
    },
  );
});

describe('GestionarHorariosDeVeterinariosService', () => {
  function preparar() {
    const ctx: DatosContexto = {
      clinicaId: CLINICA_A,
      usuarioId: USUARIO_1,
      roles: ['ADMIN_CLINICA'],
      sedes: [SEDE_1],
      zonaHoraria: 'America/Bogota',
      correlacionId: 'corr',
    };
    const contexto = { clinicaId: () => CLINICA_A, obtener: () => ctx, obtenerOpcional: () => ctx };
    const horarios = new HorariosEnMemoria();
    const plataforma = {
      veterinariosActivos: jest.fn(async () => [VET_M0]),
      sedes: jest.fn(async () => DATOS_M0.sedes),
      clinica: jest.fn(async () => DATOS_M0.clinica),
    };
    const citas = { listar: jest.fn(async () => []) };
    return {
      horarios,
      plataforma,
      citas,
      servicio: new GestionarHorariosDeVeterinariosService(
        contexto,
        horarios,
        plataforma,
        citas,
        () => INSTANTE,
      ),
    };
  }

  it('rechaza sedes inactivas o no asignadas aunque aparezcan en la clínica', async () => {
    const { servicio, horarios, plataforma, citas } = preparar();
    plataforma.sedes.mockResolvedValueOnce([
      DATOS_M0.sedes[0],
      { ...DATOS_M0.sedes[1], activa: false },
    ]);
    const franja = { ...FRANJA, sedeId: SEDE_2 };
    await expect(servicio.reemplazarFranjas(VETERINARIO, [franja])).rejects.toMatchObject({
      codigo: 'SEDE_NO_ENCONTRADA',
    });
    plataforma.veterinariosActivos.mockResolvedValueOnce([{ ...VET_M0, sedes: [SEDE_1] }]);
    await expect(servicio.reemplazarFranjas(VETERINARIO, [franja])).rejects.toMatchObject({
      codigo: 'SEDE_NO_ENCONTRADA',
    });
    expect(await horarios.obtenerAgenda(CLINICA_A, VETERINARIO)).toBeNull();
    expect(citas.listar).not.toHaveBeenCalled();
  });

  it('exige la versión existente y permite borrar todas las franjas mediante una lista vacía', async () => {
    const { servicio, horarios } = preparar();
    await servicio.reemplazarFranjas(VETERINARIO, [FRANJA]);
    await expect(servicio.reemplazarFranjas(VETERINARIO, [])).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    await expect(servicio.reemplazarFranjas(VETERINARIO, [], 0)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    await expect(servicio.reemplazarFranjas(VETERINARIO, [], 1)).resolves.toEqual({
      version: 2,
      citasFueraDeHorario: [],
    });
    expect(await horarios.obtenerAgenda(CLINICA_A, VETERINARIO)).toMatchObject({
      franjas: [],
      version: 2,
    });
  });

  it('permite quitar las franjas de un retirado con la versión vigente y conserva su copia', async () => {
    const { servicio, horarios, plataforma } = preparar();
    await horarios.reemplazarFranjas(CLINICA_A, VET_M0, [FRANJA], 0, INSTANTE);
    await horarios.sincronizarVeterinarios(CLINICA_A, [], INSTANTE);
    plataforma.veterinariosActivos.mockResolvedValue([]);
    const anterior = await horarios.obtenerAgenda(CLINICA_A, VETERINARIO);
    expect(anterior).toMatchObject({ activoEnM0: false, franjas: [FRANJA], version: 1 });
    await expect(servicio.reemplazarFranjas(VETERINARIO, [FRANJA], 1)).rejects.toMatchObject({
      codigo: 'VETERINARIO_NO_ENCONTRADO',
    });
    await expect(servicio.reemplazarFranjas(VETERINARIO, [], 0)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    expect(await horarios.obtenerAgenda(CLINICA_A, VETERINARIO)).toEqual(anterior);
    await expect(servicio.reemplazarFranjas(VETERINARIO, [], 1)).resolves.toEqual({
      version: 2,
      citasFueraDeHorario: [],
    });
    expect(await horarios.obtenerAgenda(CLINICA_A, VETERINARIO)).toEqual({
      ...anterior,
      activoEnM0: false,
      franjas: [],
      version: 2,
    });
  });
});
