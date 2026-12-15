// Feature M3-002
// Feature M3-003
import { ConfigurarRecargosService } from '../../../src/application/services/configuracion/configurar-recargos.service';
import { RecargosService } from '../../../src/application/services/configuracion/recargos.service';
import { CalculadoraRecargo } from '../../../src/domain/model/configuracion/calculadora-recargo';
import {
  validarRegla,
  CATEGORIAS_SERVICIO,
} from '../../../src/domain/model/configuracion/regla-recargo';
import { Decimales } from '../../../src/domain/model/shared/decimal-texto';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { conClinica, datosFiscalesEnMemoria } from '../../support/configuracion-fiscal';
import { NOCHE, FESTIVO, recargosEnMemoria } from '../../support/recargos';
import { CLINICA_A } from '../../support/tokens';

const noche = validarRegla('NOCTURNO', NOCHE);
const festivo = validarRegla('FESTIVO', FESTIVO);
const zona = 'America/Bogota';
const calcular = (hora: string, regla = noche) =>
  CalculadoraRecargo.calcular([regla], 'URGENCIA', hora, false, false);

it.each([
  ['06:59', true],
  ['07:00', false],
  ['18:59', false],
  ['19:00', true],
  ['00:00', true],
  ['23:59', true],
] as const)('Cruce de medianoche a las %s', (hora, aplica) => {
  expect(calcular(hora)?.tipo ?? null).toBe(aplica ? 'NOCTURNO' : null);
});
it('Horario sin cruce incluye inicio y excluye fin', () => {
  const tarde = validarRegla('NOCTURNO', { ...NOCHE, horaInicio: '16:00', horaFin: '18:00' });
  expect(calcular('15:59', tarde)).toBeNull();
  expect(calcular('16:00', tarde)?.tipo).toBe('NOCTURNO');
  expect(calcular('18:00', tarde)).toBeNull();
});
it.each([
  ['25', 'NOCTURNO', '30.00'],
  ['30', 'NOCTURNO', '30.00'],
  ['30.01', 'FESTIVO', '30.01'],
] as const)('Regla del mayor con festivo %s en ambos órdenes', (porcentaje, tipo, esperado) => {
  const especial = { ...festivo, porcentaje };
  for (const reglas of [
    [noche, especial],
    [especial, noche],
  ]) {
    const r = CalculadoraRecargo.calcular(reglas, 'URGENCIA', '23:00', true, false);
    expect(r?.tipo).toBe(tipo);
    expect(r?.porcentaje.toFixed(2)).toBe(esperado);
  }
});
it('Categoría excluida de las dos reglas', () => {
  expect(
    CalculadoraRecargo.calcular([noche, festivo], 'VACUNACION', '23:00', true, true),
  ).toBeNull();
});
it('Festivo durante todo el día y solo si está activo', () => {
  for (const hora of ['00:00', '12:30', '23:59']) {
    expect(CalculadoraRecargo.calcular([festivo], 'URGENCIA', hora, true, false)?.tipo).toBe(
      'FESTIVO',
    );
    expect(
      CalculadoraRecargo.calcular([{ ...festivo, activa: false }], 'URGENCIA', hora, true, true),
    ).toBeNull();
  }
});
it('Acepta todas las categorías de M1 y los extremos de porcentaje, incluso cero activo', () => {
  for (const porcentaje of ['0', '100']) {
    const regla = validarRegla('NOCTURNO', {
      ...NOCHE,
      porcentaje,
      categoriasServicio: [...CATEGORIAS_SERVICIO],
    });
    for (const categoria of CATEGORIAS_SERVICIO) {
      const r = CalculadoraRecargo.calcular([regla], categoria, '20:00', false, false);
      expect(r?.tipo).toBe('NOCTURNO');
      expect(r?.porcentaje.eq(porcentaje)).toBe(true);
    }
  }
});
it('Productos y estancias quedan fuera del contrato de servicios', () => {
  expect(CATEGORIAS_SERVICIO).not.toContain('PRODUCTO');
  expect(CATEGORIAS_SERVICIO).not.toContain('ESTANCIA');
});
it('El sábado a las 23:30 de Bogotá sigue sin recargo aunque en UTC sea domingo', async () => {
  const { contexto, admin, calendario } = preparar();
  jest.spyOn(calendario, 'esFestivo').mockResolvedValue(false);
  await conClinica(contexto, async () => {
    await admin.guardar('FESTIVO', { ...FESTIVO, incluyeDomingos: true });
    expect(await admin.simular('URGENCIA', new Date('2026-12-20T04:30:00Z'))).toEqual({
      tipo: null,
      porcentaje: '0.00',
    });
  });
});
it('Medianoche local en ciclo h23 incluye las 00:30 entre 00:00 y 01:00', async () => {
  const { contexto, admin } = preparar();
  await conClinica(contexto, async () => {
    await admin.guardar('NOCTURNO', { ...NOCHE, horaInicio: '00:00', horaFin: '01:00' });
    expect(await admin.simular('URGENCIA', new Date('2026-12-20T05:30:00Z'))).toEqual({
      tipo: 'NOCTURNO',
      porcentaje: '30.00',
    });
  });
});

function preparar() {
  const contexto = new ContextoPeticionService();
  const { reglas, calendario } = recargosEnMemoria();
  const { transaccion } = datosFiscalesEnMemoria();
  const recargos = new RecargosService(reglas, calendario, transaccion);
  const admin = new ConfigurarRecargosService(contexto, reglas, transaccion, recargos);
  return { contexto, reglas, calendario, transaccion, recargos, admin };
}
it('SC-001 y SC-002 aplica la regla prevista en cada minuto y nunca suma los porcentajes', () => {
  let correctos = 0;
  let sumados = 0;
  for (let minuto = 0; minuto < 1440; minuto++) {
    const hora =
      String(Math.floor(minuto / 60)).padStart(2, '0') + ':' + String(minuto % 60).padStart(2, '0');
    const resultado = CalculadoraRecargo.calcular([noche, festivo], 'URGENCIA', hora, true, false);
    const esNoche = minuto < 420 || minuto >= 1140;
    if (
      resultado?.tipo === (esNoche ? 'NOCTURNO' : 'FESTIVO') &&
      resultado.porcentaje.eq(esNoche ? '30' : '25')
    )
      correctos++;
    if (resultado?.porcentaje.eq('55')) sumados++;
  }
  expect({ correctos, sumados }).toEqual({ correctos: 1440, sumados: 0 });
});

it('Control de versión por tipo y resultado anterior independiente de los cambios', async () => {
  const { contexto, admin, recargos } = preparar();
  await conClinica(contexto, async () => {
    expect(await admin.listar()).toEqual({ items: [] });
    await expect(admin.guardar('NOCTURNO', NOCHE, 1)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    await admin.guardar('NOCTURNO', NOCHE);
    await expect(admin.guardar('NOCTURNO', NOCHE)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    const instante = new Date('2026-12-22T23:00:00-05:00');
    const previo = await recargos.recargo(CLINICA_A, 'URGENCIA', instante, zona);
    expect(previo?.porcentaje).toBeInstanceOf(Decimales);
    await admin.guardar('NOCTURNO', { ...NOCHE, porcentaje: '12.45' }, 1);
    await expect(admin.simular('URGENCIA', instante)).resolves.toEqual({
      tipo: 'NOCTURNO',
      porcentaje: '12.45',
    });
    expect(previo?.porcentaje.toFixed(2)).toBe('30.00');
  });
});
it('NFR-001 y domingo local con incluyeDomingos, aunque en UTC ya sea lunes', async () => {
  const { contexto, admin, recargos } = preparar();
  const instante = new Date('2026-12-21T02:00:00Z');
  await conClinica(contexto, () => admin.guardar('FESTIVO', FESTIVO));
  expect(await recargos.recargo(CLINICA_A, 'URGENCIA', instante, zona)).toBeNull();
  await conClinica(contexto, () =>
    admin.guardar('FESTIVO', { ...FESTIVO, incluyeDomingos: true }, 1),
  );
  expect((await recargos.recargo(CLINICA_A, 'URGENCIA', instante, zona))?.tipo).toBe('FESTIVO');
  expect(await recargos.recargo(CLINICA_A, 'URGENCIA', instante, 'UTC')).toBeNull();
});
it('La misma transacción del inbox llega a reglas y calendario con la fecha local', async () => {
  const { contexto, admin, recargos, reglas, calendario, transaccion } = preparar();
  await conClinica(contexto, () => admin.guardar('FESTIVO', FESTIVO));
  const ejecutar = jest.spyOn(transaccion, 'ejecutar');
  const listar = jest.spyOn(reglas, 'listar');
  const dia = jest.spyOn(calendario, 'esFestivo');
  const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
  const instante = new Date('2026-12-26T04:59:00Z');
  expect((await recargos.recargo(CLINICA_A, 'URGENCIA', instante, zona, tx))?.tipo).toBe('FESTIVO');
  expect(ejecutar).not.toHaveBeenCalled();
  expect(listar.mock.calls[0][1]).toBe(tx);
  expect(dia).toHaveBeenCalledWith(CLINICA_A, '2026-12-25', tx);
  expect(dia.mock.calls[0][2]).toBe(tx);
  await recargos.recargo(CLINICA_A, 'URGENCIA', instante, zona);
  expect(ejecutar).toHaveBeenCalledTimes(1);
  expect(listar.mock.calls[1][1]).toBeDefined();
  expect(dia.mock.calls[1][2]).toBe(listar.mock.calls[1][1]);
});
it.each(['-1', '100.01', '12.000'])(
  'Porcentaje inválido %s se rechaza antes de escribir',
  async (porcentaje) => {
    const { contexto, admin, transaccion } = preparar();
    const ejecutar = jest.spyOn(transaccion, 'ejecutar');
    await expect(
      conClinica(contexto, () => admin.guardar('FESTIVO', { ...FESTIVO, porcentaje })),
    ).rejects.toMatchObject({ codigo: 'PORCENTAJE_INVALIDO' });
    expect(ejecutar).not.toHaveBeenCalled();
  },
);
