// Feature M3-011
// Feature M3-012
import { AbrirYCerrarCajaService } from '../../../src/application/services/caja/abrir-y-cerrar-caja.service';
import { importeCaja, calcularArqueo } from '../../../src/domain/model/caja/sesion-caja';
import { PagosDeSesionNeutro } from '../../../src/infrastructure/adapters/out/caja/pagos-de-sesion-neutro';
import { cajaEnMemoria, MEDIANOCHE, OTRO_CAJERO } from '../../support/caja';
import { TransaccionMemoria } from '../../support/dobles';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

describe('Dominio de caja', () => {
  it.each([
    ['0', '0.00'],
    ['0.1', '0.10'],
    ['9999999999.99', '9999999999.99'],
  ])('normaliza %s', (valor, esperado) => expect(importeCaja(valor, 'baseInicial')).toBe(esperado));
  it.each(['-0.01', '10000000000', '0.001', '1e2', '1,3', '', ' 1', 'NaN'])(
    'rechaza el decimal %s',
    (valor) => {
      expect(() => importeCaja(valor, 'efectivoContado')).toThrow(
        expect.objectContaining({ codigo: 'VALOR_INVALIDO', http: 400 }),
      );
    },
  );
  it('el adaptador neutro entrega los cuatro medios en cero y el esperado admite devoluciones superiores al efectivo', async () => {
    const { pagos, totalesPorMedio: t } = await new PagosDeSesionNeutro().resumen();
    expect(pagos).toEqual([]);
    expect(Object.keys(t).sort()).toEqual([
      'EFECTIVO',
      'TARJETA_CREDITO',
      'TARJETA_DEBITO',
      'TRANSFERENCIA',
    ]);
    for (const medio of Object.values(t))
      expect(medio).toEqual({ pagos: '0.00', devoluciones: '0.00', neto: '0.00' });
    t.EFECTIVO = { pagos: '0.20', devoluciones: '0.40', neto: '-0.20' };
    t.TRANSFERENCIA = { pagos: '12.00', devoluciones: '0.00', neto: '12.00' };
    expect(calcularArqueo('0.10', '0.00', t)).toMatchObject({
      efectivoEsperado: '-0.10',
      diferencia: '0.10',
    });
  });
});

async function preparar() {
  const datos = {
    clinicaId: CLINICA_A,
    usuarioId: USUARIO_1,
    nombre: 'Ana Pérez',
    sedeActiva: SEDE_1,
    roles: ['CAJERO'],
    sedes: [SEDE_1],
    zonaHoraria: 'America/Bogota',
    correlacionId: 'x',
  };
  const contexto = {
    obtener: () => datos,
    obtenerOpcional: () => datos,
    clinicaId: () => datos.clinicaId,
  };
  const reloj = { ahora: () => new Date(MEDIANOCHE) };
  const { acceso, filas } = cajaEnMemoria(reloj.ahora);
  const pagos = { resumen: jest.fn().mockResolvedValue(await new PagosDeSesionNeutro().resumen()) };
  const servicio = new AbrirYCerrarCajaService(
    contexto,
    new TransaccionMemoria(),
    reloj,
    acceso,
    pagos,
  );
  const { sesionCajaId: id } = await servicio.abrir('100.00');
  const bloquear = jest.spyOn(acceso, 'bloquear');
  const guardar = jest.spyOn(acceso, 'cerrar');
  return { servicio, datos, filas, pagos, id, bloquear, guardar };
}

const cierre = { version: 1, efectivoContado: '98' };
describe('AbrirYCerrarCajaService', () => {
  it('Mi caja admite el máximo y rechaza una centésima de exceso', async () => {
    const t = await preparar();
    t.filas[0].baseInicial = '9999999999.99';
    expect((await t.servicio.actual()).efectivoEsperado).toBe('9999999999.99');
    const resumen = await new PagosDeSesionNeutro().resumen();
    resumen.totalesPorMedio.EFECTIVO = { pagos: '0.01', devoluciones: '0.00', neto: '0.01' };
    t.pagos.resumen.mockResolvedValue(resumen);
    await expect(t.servicio.actual()).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      http: 400,
    });
  });
  it.each([
    ['2027-01-01T04:59:59.999Z', true],
    [MEDIANOCHE, false],
  ] as const)('deDiasAnteriores al abrir a las %s en el borde local', async (instante, valor) => {
    const t = await preparar();
    t.filas[0].abiertaEn = new Date(instante);
    expect((await t.servicio.actual()).deDiasAnteriores).toBe(valor);
  });
  it.each([
    ['UUID inválido', 'SESION_CAJA_NO_ENCONTRADA', 404],
    ['otra clínica', 'SESION_CAJA_NO_ENCONTRADA', 404],
    ['otro cajero', 'PROHIBIDO', 403],
    ['cerrada antes de versión', 'SESION_CAJA_CERRADA', 409],
    ['versión distinta', 'VERSION_EN_CONFLICTO', 409],
  ] as const)('cierre con %s respeta la prioridad y no escribe', async (caso, codigo, http) => {
    const t = await preparar();
    const s = t.filas[0];
    if (caso === 'otra clínica') s.clinicaId = SEDE_1;
    if (caso === 'otro cajero' || caso === 'otra clínica') s.cajeroId = OTRO_CAJERO;
    if (caso !== 'versión distinta') s.estado = 'CERRADA';
    await expect(
      t.servicio.cerrar(caso === 'UUID inválido' ? 'x' : t.id, { ...cierre, version: 2 }),
    ).rejects.toMatchObject({ codigo, http });
    expect(t.bloquear).toHaveBeenCalledTimes(caso === 'UUID inválido' ? 0 : 1);
    expect(t.pagos.resumen).not.toHaveBeenCalled();
    expect(t.guardar).not.toHaveBeenCalled();
  });
  it('no permite cerrar una sesión abierta de otro cajero con la versión correcta', async () => {
    const t = await preparar();
    t.datos.usuarioId = OTRO_CAJERO;
    await expect(t.servicio.cerrar(t.id, cierre)).rejects.toMatchObject({
      codigo: 'PROHIBIDO',
      http: 403,
    });
    expect(t.filas[0].estado).toBe('ABIERTA');
    expect(t.guardar).not.toHaveBeenCalled();
  });
  it('bloquea, resume y guarda con el mismo tx, incrementa la versión y recorta observaciones', async () => {
    const t = await preparar();
    const arqueo = await t.servicio.cerrar(t.id, {
      ...cierre,
      observaciones: '  Falta efectivo  ',
    });
    const tx = t.bloquear.mock.calls[0][2];
    expect(tx).toBeDefined();
    expect(t.pagos.resumen.mock.calls[0][2]).toBe(tx);
    expect(t.guardar.mock.calls[0][4]).toBe(tx);
    expect(t.filas[0]).toMatchObject({
      ...arqueo,
      diferencia: '-2.00',
      observaciones: 'Falta efectivo',
      version: 2,
      estado: 'CERRADA',
    });
  });
  it('guarda las observaciones vacías como null', async () => {
    const t = await preparar();
    await t.servicio.cerrar(t.id, { ...cierre, observaciones: '   ' });
    expect(t.filas[0].observaciones).toBeNull();
  });
  it('un fallo del resumen interrumpe el cierre antes de guardar', async () => {
    const t = await preparar();
    t.pagos.resumen.mockRejectedValueOnce(new Error('fallo del resumen'));
    await expect(t.servicio.cerrar(t.id, cierre)).rejects.toThrow('fallo del resumen');
    expect(t.guardar).not.toHaveBeenCalled();
  });
});
