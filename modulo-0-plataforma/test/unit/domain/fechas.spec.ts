// Feature BASE
import {
  desplazamientoMinutos,
  esFechaHoraConOffset,
  esFechaYmd,
  esZonaHorariaValida,
  fechaConOffset,
  fechaLocal,
  formatearOffset,
  horaLocal,
  inicioDelDiaLocal,
  parsearFechaHoraConOffset,
} from '../../../src/domain/model/shared/fechas';

describe('fechas con offset y zona de la clínica', () => {
  it('conserva los segundos del desplazamiento de Bogotá en 1900', () => {
    const minutos = desplazamientoMinutos(new Date('1900-01-01T12:00:00Z'), 'America/Bogota');
    expect(minutos).toBe(-(4 * 60 + 56 + 16 / 60));
    expect(formatearOffset(minutos)).toBe('-04:56');
  });

  it('sitúa la medianoche de Bogotá en 1900 sin adelantar el cambio de día', () => {
    const inicio = inicioDelDiaLocal('1900-01-01', 'America/Bogota');
    expect(inicio.toISOString()).toBe('1900-01-01T04:56:16.000Z');
    const anterior = new Date(inicio.getTime() - 1000);
    expect(fechaLocal(anterior, 'America/Bogota')).toBe('1899-12-31');
    expect(horaLocal(anterior, 'America/Bogota')).toBe('23:59');
  });

  it('escribe el offset de Bogotá en 1900 en minutos sin cambiar el instante', () => {
    const instante = new Date('1900-01-01T04:56:16Z');
    const texto = fechaConOffset(instante, 'America/Bogota');
    expect(texto).toBe('1900-01-01T00:00:16-04:56');
    expect(Date.parse(texto)).toBe(instante.getTime());
  });

  it('mantiene el desplazamiento y la medianoche de Bogotá en 2026', () => {
    const inicio = inicioDelDiaLocal('2026-01-01', 'America/Bogota');
    expect(inicio.toISOString()).toBe('2026-01-01T05:00:00.000Z');
    expect(desplazamientoMinutos(inicio, 'America/Bogota')).toBe(-300);
    expect(fechaConOffset(inicio, 'America/Bogota')).toBe('2026-01-01T00:00:00-05:00');
  });

  it('escribe el instante con el offset de America/Bogota (-05:00) y sin milisegundos', () => {
    expect(fechaConOffset(new Date('2026-12-01T20:30:00.123Z'), 'America/Bogota')).toBe(
      '2026-12-01T15:30:00-05:00',
    );
  });

  it('cambia el día local cuando UTC ya pasó la medianoche', () => {
    const instante = new Date('2026-12-02T03:30:00Z');
    expect(fechaLocal(instante, 'America/Bogota')).toBe('2026-12-01');
    expect(horaLocal(instante, 'America/Bogota')).toBe('22:30');
  });

  it('respeta el horario de verano de otras zonas', () => {
    expect(fechaConOffset(new Date('2026-07-01T12:00:00Z'), 'America/New_York')).toBe(
      '2026-07-01T08:00:00-04:00',
    );
    expect(fechaConOffset(new Date('2026-12-01T12:00:00Z'), 'America/New_York')).toBe(
      '2026-12-01T07:00:00-05:00',
    );
  });

  it('maneja UTC y offsets con minutos', () => {
    expect(fechaConOffset(new Date('2026-12-01T12:00:00Z'), 'UTC')).toBe(
      '2026-12-01T12:00:00+00:00',
    );
    expect(desplazamientoMinutos(new Date('2026-12-01T12:00:00Z'), 'Asia/Kolkata')).toBe(330);
    expect(formatearOffset(330)).toBe('+05:30');
    expect(formatearOffset(-300)).toBe('-05:00');
  });

  it('valida zonas IANA', () => {
    expect(esZonaHorariaValida('America/Bogota')).toBe(true);
    expect(esZonaHorariaValida('Marte/Olimpo')).toBe(false);
    expect(esZonaHorariaValida('')).toBe(false);
    expect(esZonaHorariaValida(undefined)).toBe(false);
  });

  it('rechaza fechas inválidas al formatear', () => {
    expect(() => fechaConOffset(new Date('nada'), 'UTC')).toThrow(RangeError);
  });

  it('esFechaYmd acepta solo fechas de calendario reales', () => {
    expect(esFechaYmd('2026-12-01')).toBe(true);
    expect(esFechaYmd('2028-02-29')).toBe(true);
    expect(esFechaYmd('2026-02-29')).toBe(false);
    expect(esFechaYmd('2026-13-01')).toBe(false);
    expect(esFechaYmd('01/12/2026')).toBe(false);
    expect(esFechaYmd(20261201)).toBe(false);
  });

  it('parsearFechaHoraConOffset exige offset (o Z) y rechaza fechas imposibles', () => {
    expect(parsearFechaHoraConOffset('2026-12-01T15:30:00-05:00')?.toISOString()).toBe(
      '2026-12-01T20:30:00.000Z',
    );
    expect(parsearFechaHoraConOffset('2026-12-01T20:30:00Z')?.toISOString()).toBe(
      '2026-12-01T20:30:00.000Z',
    );
    expect(parsearFechaHoraConOffset('2026-12-01T20:30:00.250Z')).not.toBeNull();
    expect(parsearFechaHoraConOffset('2026-12-01T15:30:00')).toBeNull();
    expect(parsearFechaHoraConOffset('2026-12-01')).toBeNull();
    expect(parsearFechaHoraConOffset('2026-02-30T10:00:00-05:00')).toBeNull();
    expect(parsearFechaHoraConOffset('2026-12-01T25:00:00-05:00')).toBeNull();
    expect(parsearFechaHoraConOffset('2026-12-01T10:00:00+24:00')).toBeNull();
    expect(esFechaHoraConOffset(123)).toBe(false);
  });

  it('inicioDelDiaLocal devuelve la medianoche local de la clínica', () => {
    expect(inicioDelDiaLocal('2026-12-01', 'America/Bogota').toISOString()).toBe(
      '2026-12-01T05:00:00.000Z',
    );
    // Nueva York cambia a horario estándar el 1 de noviembre de 2026.
    expect(inicioDelDiaLocal('2026-11-01', 'America/New_York').toISOString()).toBe(
      '2026-11-01T04:00:00.000Z',
    );
    expect(inicioDelDiaLocal('2026-11-02', 'America/New_York').toISOString()).toBe(
      '2026-11-02T05:00:00.000Z',
    );
    expect(() => inicioDelDiaLocal('2026-02-30')).toThrow(RangeError);
  });

  it('inicioDelDiaLocal devuelve la 01:00 cuando São Paulo salta la medianoche del 2018-11-04', () => {
    expect(inicioDelDiaLocal('2018-11-04', 'America/Sao_Paulo').toISOString()).toBe(
      '2018-11-04T03:00:00.000Z',
    );
  });

  it('inicioDelDiaLocal devuelve la medianoche tras el atraso de hora de São Paulo', () => {
    expect(inicioDelDiaLocal('2019-02-17', 'America/Sao_Paulo').toISOString()).toBe(
      '2019-02-17T03:00:00.000Z',
    );
  });

  it('inicioDelDiaLocal conserva la medianoche si Nueva York adelanta la hora a las 02:00', () => {
    expect(inicioDelDiaLocal('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
  });

  it('inicioDelDiaLocal rechaza un día omitido y devuelve el inicio de los días vecinos', () => {
    // Samoa saltó el 30 de diciembre de 2011.
    expect(inicioDelDiaLocal('2011-12-29', 'Pacific/Apia').toISOString()).toBe(
      '2011-12-29T10:00:00.000Z',
    );
    expect(() => inicioDelDiaLocal('2011-12-30', 'Pacific/Apia')).toThrow(RangeError);
    expect(inicioDelDiaLocal('2011-12-31', 'Pacific/Apia').toISOString()).toBe(
      '2011-12-30T10:00:00.000Z',
    );
  });
});
