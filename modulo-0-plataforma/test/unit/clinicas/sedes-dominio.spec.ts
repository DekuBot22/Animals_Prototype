// Feature M0-003
// Dominio puro de M0-003: `Sede`, `Clinica.conDatos` y el cupo de sedes del plan.
import { Clinica } from '../../../src/domain/model/clinicas/clinica';
import { Sede } from '../../../src/domain/model/clinicas/sede';
import {
  asegurarCupoDeSede,
  haySedeDisponible,
  LIMITES_PLAN,
} from '../../../src/domain/model/clinicas/plan-suscripcion';
import { ZonaHoraria } from '../../../src/domain/model/clinicas/zona-horaria';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { LimitePlanAlcanzadoError } from '../../../src/domain/errors/limite-plan-alcanzado.error';
import { SedeDuplicadaError } from '../../../src/domain/errors/sede-duplicada.error';
import { SedeNoEncontradaError } from '../../../src/domain/errors/sede-no-encontrada.error';
import { UsuarioSinSedesError } from '../../../src/domain/errors/usuario-sin-sedes.error';

const nueva = (cambios: Record<string, unknown> = {}) =>
  Sede.crear({
    id: 's-1',
    clinicaId: 'c-1',
    nombre: '  Sede Norte ',
    direccion: ' Carrera 5 ',
    ciudad: '   ',
    ...cambios,
  });

describe('Sede', () => {
  it('Crear sede: nace activa, versión 1, con el nombre y el contacto recortados y lo vacío como nulo', () => {
    expect(nueva()).toMatchObject({
      id: 's-1',
      clinicaId: 'c-1',
      nombre: 'Sede Norte',
      direccion: 'Carrera 5',
      ciudad: null,
      telefono: null,
      activa: true,
      version: 1,
    });
  });

  it('el nombre es obligatorio y tiene un máximo de 100 caracteres (DATOS_INVALIDOS en el campo nombre)', () => {
    for (const nombre of ['', '   ', 'x'.repeat(101)]) {
      expect(() => nueva({ nombre })).toThrow(DatosInvalidosError);
    }
    try {
      nueva({ nombre: ' ' });
    } catch (e) {
      expect((e as DatosInvalidosError).detalles).toEqual([
        { campo: 'nombre', problema: 'El nombre es obligatorio' },
      ]);
    }
    expect(nueva({ nombre: 'x'.repeat(100) }).nombre).toHaveLength(100);
  });

  it('los nombres se comparan sin distinguir mayúsculas ni espacios de los extremos', () => {
    const sede = nueva({ nombre: 'Sede Norte' });
    expect(sede.tieneElMismoNombreQue('SEDE NORTE')).toBe(true);
    expect(sede.tieneElMismoNombreQue('  sede norte ')).toBe(true);
    expect(sede.tieneElMismoNombreQue('Sede Nort')).toBe(false);
  });

  it('conDatos reemplaza nombre y contacto (lo que no llega queda en blanco) y deja id, estado y versión', () => {
    const editada = nueva().conDatos({ nombre: 'Sede Sur', telefono: '311' });
    expect(editada).toMatchObject({
      id: 's-1',
      nombre: 'Sede Sur',
      direccion: null,
      ciudad: null,
      telefono: '311',
      activa: true,
      version: 1,
    });
    expect(() => nueva().conDatos({ nombre: ' ' })).toThrow(DatosInvalidosError);
  });

  it('desactivar y reactivar solo cambian el estado y devuelven una sede nueva (la original no cambia)', () => {
    const sede = nueva();
    const apagada = sede.desactivar();
    expect(apagada.activa).toBe(false);
    expect(apagada).toMatchObject({ nombre: 'Sede Norte', direccion: 'Carrera 5' });
    expect(sede.activa).toBe(true);
    expect(apagada.reactivar().activa).toBe(true);
  });
});

describe('Clinica.conDatos', () => {
  const clinica = new Clinica({
    id: 'c-1',
    razonSocial: 'Patitas SAS',
    nombreComercial: 'Patitas',
    nit: '9001234567',
    zonaHoraria: 'America/Bogota',
    plan: 'PRO',
    estado: 'ACTIVA',
    motivoSuspension: null,
    version: 3,
  });

  it('cambia nombre comercial, contacto y zona horaria; razón social, NIT, plan, estado y versión no se tocan', () => {
    const cambiada = clinica.conDatos({
      nombreComercial: ' Patitas Felices ',
      telefono: '605 4210000',
      direccion: '',
      zonaHoraria: ZonaHoraria.desde('America/Lima'),
    });
    expect(cambiada).toMatchObject({
      razonSocial: 'Patitas SAS',
      nombreComercial: 'Patitas Felices',
      nit: '9001234567',
      telefono: '605 4210000',
      direccion: null,
      ciudad: null,
      zonaHoraria: 'America/Lima',
      plan: 'PRO',
      estado: 'ACTIVA',
      version: 3,
    });
    expect(clinica.zonaHoraria).toBe('America/Bogota');
  });

  it('el nombre comercial no puede quedar en blanco', () => {
    expect(() =>
      clinica.conDatos({ nombreComercial: '  ', zonaHoraria: ZonaHoraria.desde('UTC') }),
    ).toThrow(DatosInvalidosError);
  });
});

describe('Cupo de sedes del plan', () => {
  it('Límite del plan: con Básico (2 sedes) caben la primera y la segunda, no la tercera; con Pro (10) caben hasta la décima', () => {
    expect(LIMITES_PLAN.BASICO.sedes).toBe(2);
    expect(haySedeDisponible('BASICO', 0)).toBe(true);
    expect(haySedeDisponible('BASICO', 1)).toBe(true);
    expect(haySedeDisponible('BASICO', 2)).toBe(false);
    expect(haySedeDisponible('PRO', 9)).toBe(true);
    expect(haySedeDisponible('PRO', 10)).toBe(false);
    expect(() => asegurarCupoDeSede('BASICO', 1)).not.toThrow();
    expect(() => asegurarCupoDeSede('BASICO', 2)).toThrow(LimitePlanAlcanzadoError);
  });
});

describe('Errores de M0-003', () => {
  it('llevan el código, el HTTP y el mensaje exactos del plan', () => {
    expect(new SedeNoEncontradaError()).toMatchObject({
      codigo: 'SEDE_NO_ENCONTRADA',
      http: 404,
      message: 'La sede no existe en la clínica.',
    });
    expect(new SedeDuplicadaError()).toMatchObject({
      codigo: 'SEDE_DUPLICADA',
      http: 409,
      message: 'Ya existe una sede con ese nombre.',
    });
    expect(new UsuarioSinSedesError()).toMatchObject({
      codigo: 'USUARIO_SIN_SEDES',
      http: 409,
      message: 'El usuario quedaría sin ninguna sede activa.',
    });
  });
});
