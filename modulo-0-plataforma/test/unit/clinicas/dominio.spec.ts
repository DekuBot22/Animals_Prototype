// Feature M0-002
// Dominio de clínicas: NIT, zona horaria, límites del plan y las transiciones de la clínica.
import { Clinica } from '../../../src/domain/model/clinicas/clinica';
import { Nit } from '../../../src/domain/model/clinicas/nit';
import {
  asegurarQueCabeEnPlan,
  cabeEnPlan,
  esPlan,
  LIMITES_PLAN,
} from '../../../src/domain/model/clinicas/plan-suscripcion';
import { ZonaHoraria } from '../../../src/domain/model/clinicas/zona-horaria';
import { ErrorDominio } from '../../../src/domain/errors/error-dominio';

function clinica(cambios: Partial<ConstructorParameters<typeof Clinica>[0]> = {}): Clinica {
  return new Clinica({
    id: 'c-1',
    razonSocial: 'Patitas SAS',
    nombreComercial: 'Patitas',
    nit: '9001234567',
    zonaHoraria: 'America/Bogota',
    plan: 'PRO',
    estado: 'ACTIVA',
    motivoSuspension: null,
    version: 3,
    ...cambios,
  });
}

describe('Nit (caso límite: el NIT se normaliza antes de comparar)', () => {
  it.each([
    ['900.123.456-7', '9001234567'],
    ['900 123 456 - 7', '9001234567'],
    ['  9001234567  ', '9001234567'],
    ['9001234567', '9001234567'],
  ])('«%s» queda como %s', (entrada, esperado) => {
    expect(Nit.desde(entrada).valor).toBe(esperado);
  });

  it('con puntos y sin ellos es el mismo NIT', () => {
    expect(Nit.desde('900.123.456-7').valor).toBe(Nit.desde('9001234567').valor);
  });

  it.each(['', '   ', 'abc', '900.123.45A-7', '12345678901234567890123'])(
    'rechaza «%s» con DATOS_INVALIDOS en el campo nit',
    (entrada) => {
      try {
        Nit.desde(entrada);
        throw new Error('debía lanzar');
      } catch (error) {
        expect(error).toBeInstanceOf(ErrorDominio);
        expect((error as ErrorDominio).codigo).toBe('DATOS_INVALIDOS');
        expect((error as ErrorDominio).detalles?.[0].campo).toBe('nit');
      }
    },
  );
});

describe('ZonaHoraria (FR-006 y escenario «Registro sin zona horaria»)', () => {
  it('sin zona queda la hora de Colombia', () => {
    expect(ZonaHoraria.desde().valor).toBe('America/Bogota');
    expect(ZonaHoraria.desde(undefined).valor).toBe('America/Bogota');
    expect(ZonaHoraria.desde(null).valor).toBe('America/Bogota');
  });

  it.each(['America/Bogota', 'America/Lima', 'Europe/Madrid', 'UTC'])('acepta %s', (zona) => {
    expect(ZonaHoraria.desde(zona).valor).toBe(zona);
  });

  it.each(['', '   ', 'Marte/Olympus', 'america/bogota', 'GMT+5', 'Bogota'])(
    'rechaza «%s» con ZONA_HORARIA_INVALIDA',
    (zona) => {
      expect(() => ZonaHoraria.desde(zona)).toThrow(
        expect.objectContaining({ codigo: 'ZONA_HORARIA_INVALIDA', http: 400 }),
      );
    },
  );
});

describe('Plan de suscripción (FR-005)', () => {
  it('Básico: 2 sedes y 10 usuarios activos; Pro: 10 y 50', () => {
    expect(LIMITES_PLAN.BASICO).toEqual({ sedes: 2, usuariosActivos: 10 });
    expect(LIMITES_PLAN.PRO).toEqual({ sedes: 10, usuariosActivos: 50 });
  });

  it('esPlan solo acepta BASICO y PRO', () => {
    expect(esPlan('BASICO')).toBe(true);
    expect(esPlan('PRO')).toBe(true);
    expect(esPlan('basico')).toBe(false);
    expect(esPlan('ENTERPRISE')).toBe(false);
    expect(esPlan(undefined)).toBe(false);
  });

  it('el uso que alcanza el límite cabe; solo el que lo supera no cabe', () => {
    expect(cabeEnPlan('BASICO', { sedesActivas: 2, usuariosActivos: 10 })).toBe(true);
    expect(cabeEnPlan('BASICO', { sedesActivas: 3, usuariosActivos: 1 })).toBe(false);
    expect(cabeEnPlan('BASICO', { sedesActivas: 1, usuariosActivos: 11 })).toBe(false);
    expect(cabeEnPlan('PRO', { sedesActivas: 10, usuariosActivos: 50 })).toBe(true);
    expect(cabeEnPlan('PRO', { sedesActivas: 11, usuariosActivos: 50 })).toBe(false);
  });

  it('asegurarQueCabeEnPlan lanza LIMITE_PLAN_ALCANZADO con el aviso de la spec', () => {
    expect(() => asegurarQueCabeEnPlan('BASICO', { sedesActivas: 4, usuariosActivos: 1 })).toThrow(
      expect.objectContaining({
        codigo: 'LIMITE_PLAN_ALCANZADO',
        http: 409,
        message: 'El plan de la clínica no permite más sedes o usuarios.',
      }),
    );
  });
});

describe('Clinica', () => {
  it('BR-001: una clínica registrada nace ACTIVA, sin motivo y en la versión 1', () => {
    const nueva = Clinica.registrar({
      id: 'c-9',
      razonSocial: 'Patitas SAS',
      nombreComercial: 'Patitas',
      nit: Nit.desde('900.123.456-7'),
      zonaHoraria: ZonaHoraria.desde(),
      plan: 'BASICO',
    });
    expect(nueva.estado).toBe('ACTIVA');
    expect(nueva.motivoSuspension).toBeNull();
    expect(nueva.version).toBe(1);
    expect(nueva.nit).toBe('9001234567');
    expect(nueva.zonaHoraria).toBe('America/Bogota');
  });

  it('suspender guarda el motivo sin espacios sobrantes y no cambia lo demás', () => {
    const suspendida = clinica().suspender('  Falta de pago ');
    expect(suspendida.estado).toBe('SUSPENDIDA');
    expect(suspendida.motivoSuspension).toBe('Falta de pago');
    expect(suspendida.plan).toBe('PRO');
    expect(suspendida.nit).toBe('9001234567');
  });

  it.each([undefined, null, '', '   '])(
    'suspender sin motivo (%p) lanza DATOS_INVALIDOS',
    (motivo) => {
      expect(() => clinica().suspender(motivo)).toThrow(
        expect.objectContaining({
          codigo: 'DATOS_INVALIDOS',
          detalles: [expect.objectContaining({ campo: 'motivo' })],
        }),
      );
    },
  );

  it('reactivar deja ACTIVA y borra el motivo', () => {
    const activa = clinica().suspender('Falta de pago').reactivar();
    expect(activa.estado).toBe('ACTIVA');
    expect(activa.motivoSuspension).toBeNull();
  });

  it('conPlan valida el uso contra el plan nuevo y devuelve otra clínica (la original no cambia)', () => {
    const original = clinica({ plan: 'PRO' });
    const baja = original.conPlan('BASICO', { sedesActivas: 2, usuariosActivos: 10 });
    expect(baja.plan).toBe('BASICO');
    expect(original.plan).toBe('PRO');
    expect(() => original.conPlan('BASICO', { sedesActivas: 4, usuariosActivos: 3 })).toThrow(
      expect.objectContaining({ codigo: 'LIMITE_PLAN_ALCANZADO' }),
    );
    expect(() => original.conPlan('BASICO', { sedesActivas: 1, usuariosActivos: 12 })).toThrow(
      expect.objectContaining({ codigo: 'LIMITE_PLAN_ALCANZADO' }),
    );
  });
});
