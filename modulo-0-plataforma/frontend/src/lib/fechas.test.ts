// Feature M0-001
import { describe, expect, it } from 'vitest';
import { formatearFecha, formatearFechaHora, formatearHora, zonaUsable } from './fechas';

describe('fechas en la zona de la clínica', () => {
  const instante = '2026-12-01T20:30:00Z';

  it('formatea en la zona indicada, no en la del navegador', () => {
    expect(formatearFechaHora(instante, 'America/Bogota')).toBe('01 dic 2026 · 15:30');
    expect(formatearFechaHora(instante, 'Europe/Madrid')).toBe('01 dic 2026 · 21:30');
    expect(formatearHora(instante, 'Asia/Tokyo')).toBe('05:30');
  });

  it('cambia el día cuando la zona lo cruza', () => {
    expect(formatearFecha('2026-12-01T03:00:00Z', 'America/Bogota')).toBe('30 nov 2026');
  });

  it('respeta el offset del ISO', () => {
    expect(formatearFechaHora('2026-12-01T15:30:00-05:00', 'America/Bogota')).toBe(
      '01 dic 2026 · 15:30',
    );
  });

  it('zona inválida o vacía usa America/Bogota; fecha inválida da guion', () => {
    expect(zonaUsable('No/Existe')).toBe('America/Bogota');
    expect(zonaUsable(undefined)).toBe('America/Bogota');
    expect(formatearFecha('no-fecha', 'America/Bogota')).toBe('—');
  });
});
