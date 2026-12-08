// Feature M4-011
// Reglas puras de cada tipo de alerta con «hoy» fijo (2026-12-04, día local de la clínica): límites de
// «por vencer» (vence hoy, exactamente N días, N+1), existencia 0, lote técnico, vencido, producto con
// mínimo en 0 y la existencia disponible reutilizada de M4-004. Ninguna usa el reloj del servidor.
import {
  alertaDeLote,
  alertaDeStockBajo,
  clasificarLote,
  diasEntre,
  ordenarAlertas,
  resumirAlertas,
  sumarDias,
  type Alerta,
} from '../../../src/domain/model/inventario/alerta';
import {
  configuracionPorDefecto,
  validarCambioDeConfiguracion,
} from '../../../src/domain/model/inventario/configuracion-alertas';
import { Lote } from '../../../src/domain/model/inventario/lote';

const HOY = '2026-12-04';
const CREADO = new Date('2026-01-01T00:00:00Z');
const PRODUCTO = {
  productoId: 'p-1',
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  unidad: 'TABLETA',
};

let n = 0;
const lote = (cantidad: string, vence: string | null, codigo = `L${++n}`): Lote =>
  new Lote({
    id: `aa000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    clinicaId: 'c-1',
    sedeId: 's-1',
    productoId: 'p-1',
    codigoLote: vence === null ? 'SIN-LOTE' : codigo,
    fechaVencimiento: vence,
    cantidadDisponible: cantidad,
    esTecnico: vence === null,
    creadoEn: CREADO,
  });

describe('fechas de calendario', () => {
  it('suma y cuenta días de calendario sin depender de la zona ni del horario de verano', () => {
    expect(sumarDias(HOY, 60)).toBe('2027-02-02');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29');
    expect(diasEntre(HOY, '2027-01-13')).toBe(40);
    expect(diasEntre(HOY, HOY)).toBe(0);
    expect(diasEntre(HOY, '2026-12-03')).toBe(-1);
  });
});

describe('«Por vencer» (decisión: entre hoy y hoy + días de aviso, ambos incluidos)', () => {
  it('vence hoy: es por vencer con 0 días (el día del vencimiento todavía es vigente)', () => {
    const l = lote('5.00', HOY);
    expect(clasificarLote(l, HOY, 60)).toBe('POR_VENCER');
    expect(alertaDeLote('POR_VENCER', l, PRODUCTO, HOY).diasParaVencer).toBe(0);
  });

  it('vence en exactamente N días: es por vencer; en N+1: no', () => {
    expect(clasificarLote(lote('5.00', sumarDias(HOY, 60)), HOY, 60)).toBe('POR_VENCER');
    expect(clasificarLote(lote('5.00', sumarDias(HOY, 61)), HOY, 60)).toBeNull();
    expect(clasificarLote(lote('5.00', sumarDias(HOY, 1)), HOY, 1)).toBe('POR_VENCER');
    expect(clasificarLote(lote('5.00', sumarDias(HOY, 2)), HOY, 1)).toBeNull();
    expect(clasificarLote(lote('5.00', sumarDias(HOY, 365)), HOY, 365)).toBe('POR_VENCER');
    expect(clasificarLote(lote('5.00', sumarDias(HOY, 366)), HOY, 365)).toBeNull();
  });

  it('escenario «Por vencer»: vence en 40 días con aviso a 60 → días = 40 y la fecha del lote', () => {
    const l = lote('12.00', '2027-01-13');
    expect(clasificarLote(l, HOY, 60)).toBe('POR_VENCER');
    expect(alertaDeLote('POR_VENCER', l, PRODUCTO, HOY)).toMatchObject({
      tipo: 'POR_VENCER',
      cantidad: '12.00',
      fechaVencimiento: '2027-01-13',
      diasParaVencer: 40,
      lote: { codigoLote: l.codigoLote },
    });
  });

  it('con existencia 0 no alerta, aunque venza hoy', () => {
    expect(clasificarLote(lote('0.00', HOY), HOY, 60)).toBeNull();
    expect(clasificarLote(lote('0.00', sumarDias(HOY, 10)), HOY, 60)).toBeNull();
  });

  it('el lote técnico (sin fecha) con saldo positivo no vence nunca', () => {
    expect(clasificarLote(lote('9.00', null), HOY, 365)).toBeNull();
  });

  it('cambiar los días cambia el resultado: a 90, los que vencen en 61 a 90 días aparecen', () => {
    const en75 = lote('3.00', sumarDias(HOY, 75));
    expect(clasificarLote(en75, HOY, 60)).toBeNull();
    expect(clasificarLote(en75, HOY, 90)).toBe('POR_VENCER');
  });
});

describe('«Vencido» (fecha anterior a hoy y existencia > 0)', () => {
  it('ayer ya está vencido; hoy no (BR-001: el día de vencimiento sirve)', () => {
    expect(clasificarLote(lote('5.00', '2026-12-03'), HOY, 60)).toBe('VENCIDO');
    expect(clasificarLote(lote('5.00', HOY), HOY, 60)).toBe('POR_VENCER');
  });

  it('escenario «Vencido»: lote vencido con 5 unidades → tipo, cantidad y fecha, sin días', () => {
    const a = alertaDeLote('VENCIDO', lote('5.00', '2026-11-01', 'AMX0825'), PRODUCTO, HOY);
    expect(a).toMatchObject({ tipo: 'VENCIDO', cantidad: '5.00', fechaVencimiento: '2026-11-01' });
    expect(a.diasParaVencer).toBeUndefined();
  });

  it('vencido con existencia 0 no alerta; vencido con saldo negativo es «Existencia negativa», no vencido', () => {
    expect(clasificarLote(lote('0.00', '2026-11-01'), HOY, 60)).toBeNull();
    expect(clasificarLote(lote('-2.00', '2026-11-01'), HOY, 60)).toBe('EXISTENCIA_NEGATIVA');
  });

  it('un lote nunca es a la vez por vencer y vencido (fechas de -3 a +3 días con aviso a 10)', () => {
    for (let d = -3; d <= 3; d += 1) {
      const clase = clasificarLote(lote('1.00', sumarDias(HOY, d)), HOY, 10);
      expect(['VENCIDO', 'POR_VENCER']).toContain(clase);
      expect(clase === 'VENCIDO').toBe(d < 0);
    }
  });
});

describe('«Existencia negativa» (cualquier lote con existencia < 0)', () => {
  it('escenario «Negativo»: el lote técnico en −2 alerta, con su saldo con signo y sin fecha', () => {
    const tecnico = lote('-2.00', null);
    expect(clasificarLote(tecnico, HOY, 60)).toBe('EXISTENCIA_NEGATIVA');
    const a = alertaDeLote('EXISTENCIA_NEGATIVA', tecnico, PRODUCTO, HOY);
    expect(a).toMatchObject({ tipo: 'EXISTENCIA_NEGATIVA', cantidad: '-2.00' });
    expect(a.lote?.codigoLote).toBe('SIN-LOTE');
    expect(a.fechaVencimiento).toBeUndefined();
  });

  it('un lote real negativo, vigente o por vencer, también alerta; el −0,01 cuenta; el 0 no', () => {
    expect(clasificarLote(lote('-3.00', sumarDias(HOY, 200)), HOY, 60)).toBe('EXISTENCIA_NEGATIVA');
    expect(clasificarLote(lote('-0.01', sumarDias(HOY, 5)), HOY, 60)).toBe('EXISTENCIA_NEGATIVA');
    expect(clasificarLote(lote('0.00', null), HOY, 60)).toBeNull();
    expect(clasificarLote(lote('-0.00', null), HOY, 60)).toBeNull();
  });
});

describe('«Stock bajo» (existencia disponible < mínimo, mínimo definido > 0)', () => {
  it('escenario «Bajo mínimo»: mínimo 50 y existencia disponible 30 → 30 de 50', () => {
    const a = alertaDeStockBajo(PRODUCTO, '50.00', [lote('30.00', '2027-06-30')], HOY);
    expect(a).toMatchObject({ tipo: 'STOCK_BAJO', cantidad: '30.00', stockMinimo: '50.00' });
    expect(a?.lote).toBeUndefined();
  });

  it('en el mínimo exacto no alerta; un centavo por debajo, sí', () => {
    expect(alertaDeStockBajo(PRODUCTO, '50.00', [lote('50.00', '2027-06-30')], HOY)).toBeNull();
    expect(alertaDeStockBajo(PRODUCTO, '50.00', [lote('49.99', '2027-06-30')], HOY)).not.toBeNull();
  });

  it('la existencia disponible no cuenta los vencidos, pero sí los negativos y SIN-LOTE', () => {
    // 40 vigentes + 20 vencidos = 40 disponible (< 50): alerta aunque el total físico sea 60.
    const vencidoYVigente = [lote('40.00', '2027-06-30'), lote('20.00', '2026-12-03')];
    expect(alertaDeStockBajo(PRODUCTO, '50.00', vencidoYVigente, HOY)?.cantidad).toBe('40.00');
    // 60 vigentes - 15 negativos del técnico = 45 (< 50).
    const conNegativo = [lote('60.00', '2027-06-30'), lote('-15.00', null)];
    expect(alertaDeStockBajo(PRODUCTO, '50.00', conNegativo, HOY)?.cantidad).toBe('45.00');
  });

  it('sin lotes la existencia es 0 y alerta; el día de vencimiento todavía suma', () => {
    expect(alertaDeStockBajo(PRODUCTO, '5.00', [], HOY)?.cantidad).toBe('0.00');
    expect(alertaDeStockBajo(PRODUCTO, '5.00', [lote('5.00', HOY)], HOY)).toBeNull();
  });

  it('mínimo 0 (no definido) nunca alerta, ni con existencia negativa (decisión 3)', () => {
    expect(alertaDeStockBajo(PRODUCTO, '0.00', [lote('-4.00', null)], HOY)).toBeNull();
    expect(alertaDeStockBajo(PRODUCTO, '0', [], HOY)).toBeNull();
  });
});

describe('orden y resumen', () => {
  const alerta = (tipo: Alerta['tipo'], nombre: string, fecha?: string): Alerta => ({
    tipo,
    producto: { ...PRODUCTO, productoId: nombre, nombre },
    cantidad: '1.00',
    ...(fecha ? { fechaVencimiento: fecha } : {}),
  });

  it('ordena por tipo, luego vencimiento y producto, de forma estable', () => {
    const desordenadas = [
      alerta('VENCIDO', 'B', '2026-11-01'),
      alerta('POR_VENCER', 'B', '2027-01-20'),
      alerta('POR_VENCER', 'A', '2027-01-20'),
      alerta('POR_VENCER', 'Z', '2026-12-10'),
      alerta('EXISTENCIA_NEGATIVA', 'C'),
      alerta('STOCK_BAJO', 'D'),
      alerta('VENCIDO', 'A', '2026-10-01'),
    ];
    expect(ordenarAlertas(desordenadas).map((a) => `${a.tipo}:${a.producto.nombre}`)).toEqual([
      'STOCK_BAJO:D',
      'EXISTENCIA_NEGATIVA:C',
      'POR_VENCER:Z',
      'POR_VENCER:A',
      'POR_VENCER:B',
      'VENCIDO:A',
      'VENCIDO:B',
    ]);
  });

  it('el resumen cuenta por tipo y trae los cuatro tipos aunque estén en 0', () => {
    expect(resumirAlertas([])).toEqual({
      STOCK_BAJO: 0,
      EXISTENCIA_NEGATIVA: 0,
      POR_VENCER: 0,
      VENCIDO: 0,
    });
    expect(
      resumirAlertas([alerta('VENCIDO', 'A'), alerta('VENCIDO', 'B'), alerta('STOCK_BAJO', 'C')]),
    ).toEqual({ STOCK_BAJO: 1, EXISTENCIA_NEGATIVA: 0, POR_VENCER: 0, VENCIDO: 2 });
  });
});

describe('configuración de los días de aviso (FR-003: 1 a 365, por defecto 60)', () => {
  it('sin configuración rige 60 con versión 0', () => {
    expect(configuracionPorDefecto('c-1')).toEqual({
      clinicaId: 'c-1',
      diasAvisoVencimiento: 60,
      version: 0,
    });
  });

  it('acepta 1, 60 y 365 y rechaza 0, 366, decimales, texto, nulo y NaN con el mensaje claro', () => {
    for (const ok of [1, 60, 365]) {
      expect(validarCambioDeConfiguracion(ok, undefined).diasAvisoVencimiento).toBe(ok);
    }
    for (const malo of [0, 366, -5, 1.5, '90', null, undefined, Number.NaN, Infinity]) {
      expect(() => validarCambioDeConfiguracion(malo, undefined)).toThrow(
        expect.objectContaining({
          codigo: 'DATOS_INVALIDOS',
          detalles: [
            {
              campo: 'diasAvisoVencimiento',
              problema: 'Debe ser un número entero de 1 a 365',
            },
          ],
        }),
      );
    }
  });

  it('una versión que no es un entero de 0 en adelante es inválida y se informa junto con los días', () => {
    expect(() => validarCambioDeConfiguracion(90, -1)).toThrow(
      expect.objectContaining({ detalles: [expect.objectContaining({ campo: 'version' })] }),
    );
    expect(() => validarCambioDeConfiguracion(0, 'x')).toThrow(
      expect.objectContaining({
        detalles: [
          expect.objectContaining({ campo: 'diasAvisoVencimiento' }),
          expect.objectContaining({ campo: 'version' }),
        ],
      }),
    );
    expect(validarCambioDeConfiguracion(90, 2)).toEqual({ diasAvisoVencimiento: 90, version: 2 });
  });
});
