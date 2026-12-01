// Feature M0-004
// Dominio de usuarios: invariantes de `Usuario`, errores tipados y el cupo de usuarios del plan.
import { ErrorDominio } from '../../../src/domain/errors/error-dominio';
import { SedeInactivaError } from '../../../src/domain/errors/sede-inactiva.error';
import { TarjetaProfesionalRequeridaError } from '../../../src/domain/errors/tarjeta-profesional-requerida.error';
import { UltimoAdministradorError } from '../../../src/domain/errors/ultimo-administrador.error';
import { UsuarioNoEncontradoError } from '../../../src/domain/errors/usuario-no-encontrado.error';
import {
  asegurarCupoDeUsuario,
  hayUsuarioDisponible,
} from '../../../src/domain/model/clinicas/plan-suscripcion';
import { ROLES_ASIGNABLES, Usuario } from '../../../src/domain/model/usuarios/usuario';

const SEDE = '22222222-2222-4222-8222-222222222222';
const base = {
  id: '99999999-9999-4999-8999-999999999999',
  clinicaId: '11111111-1111-4111-8111-111111111111',
  email: 'luis@patitas.co',
  nombre: ' Luis Gómez ',
  roles: ['RECEPCIONISTA'],
  sedes: [SEDE],
};

function detallesDe(fn: () => unknown): string[] {
  try {
    fn();
  } catch (e) {
    return ((e as ErrorDominio).detalles ?? []).map((d) => d.campo);
  }
  throw new Error('no lanzó');
}

describe('Usuario · crear (US1)', () => {
  it('nace activo, con versión 1, el nombre recortado y sin tarjeta si no es veterinario', () => {
    const u = Usuario.crear({ ...base, tarjetaProfesional: 'TP-1' });
    expect(u).toMatchObject({
      nombre: 'Luis Gómez',
      activo: true,
      version: 1,
      roles: ['RECEPCIONISTA'],
      tarjetaProfesional: null,
    });
  });

  it('Veterinario sin tarjeta: lanza TARJETA_PROFESIONAL_REQUERIDA (400) con el mensaje de la spec', () => {
    for (const tarjeta of [undefined, null, '', '   ']) {
      expect(() =>
        Usuario.crear({ ...base, roles: ['VETERINARIO'], tarjetaProfesional: tarjeta }),
      ).toThrow(TarjetaProfesionalRequeridaError);
    }
    try {
      Usuario.crear({ ...base, roles: ['VETERINARIO'] });
    } catch (e) {
      expect(e).toMatchObject({
        codigo: 'TARJETA_PROFESIONAL_REQUERIDA',
        http: 400,
        message: 'Un veterinario necesita tarjeta profesional.',
      });
    }
  });

  it('un veterinario con tarjeta la conserva recortada', () => {
    const u = Usuario.crear({ ...base, roles: ['VETERINARIO'], tarjetaProfesional: ' TP-123 ' });
    expect(u.tarjetaProfesional).toBe('TP-123');
  });

  it('Varios roles: acepta recepcionista y cajero juntos y descarta repetidos', () => {
    const u = Usuario.crear({ ...base, roles: ['RECEPCIONISTA', 'CAJERO', 'CAJERO'] });
    expect(u.roles).toEqual(['RECEPCIONISTA', 'CAJERO']);
  });

  it('FR-002: sin roles, con SUPERADMIN o con un rol desconocido es DATOS_INVALIDOS (campo roles)', () => {
    expect(ROLES_ASIGNABLES).not.toContain('SUPERADMIN');
    for (const roles of [[], ['SUPERADMIN'], ['RECEPCIONISTA', 'SUPERADMIN'], ['DUEÑO']]) {
      expect(detallesDe(() => Usuario.crear({ ...base, roles }))).toEqual(['roles']);
    }
  });

  it('caso límite: sin sedes o sin nombre es DATOS_INVALIDOS', () => {
    expect(detallesDe(() => Usuario.crear({ ...base, sedes: [] }))).toEqual(['sedes']);
    expect(detallesDe(() => Usuario.crear({ ...base, nombre: '   ' }))).toEqual(['nombre']);
    expect(detallesDe(() => Usuario.crear({ ...base, nombre: 'x'.repeat(151) }))).toEqual([
      'nombre',
    ]);
  });

  it('reúne todos los datos inválidos en una sola respuesta', () => {
    expect(detallesDe(() => Usuario.crear({ ...base, nombre: '', roles: [], sedes: [] }))).toEqual([
      'nombre',
      'roles',
      'sedes',
    ]);
  });
});

describe('Usuario · cambios', () => {
  const veterinario = Usuario.crear({
    ...base,
    roles: ['VETERINARIO'],
    tarjetaProfesional: 'TP-1',
  });

  it('conDatos reemplaza nombre, roles, sedes y tarjeta, y conserva correo, estado y versión leída', () => {
    const u = veterinario.conDatos({
      nombre: 'Luis G.',
      roles: ['CAJERO'],
      sedes: ['otra'],
      tarjetaProfesional: 'ignorada',
    });
    expect(u).toMatchObject({
      email: 'luis@patitas.co',
      nombre: 'Luis G.',
      roles: ['CAJERO'],
      sedes: ['otra'],
      tarjetaProfesional: null,
      activo: true,
      version: 1,
    });
  });

  it('conDatos con rol veterinario y sin tarjeta lanza TARJETA_PROFESIONAL_REQUERIDA', () => {
    expect(() =>
      veterinario.conDatos({ nombre: 'Luis', roles: ['VETERINARIO'], sedes: [SEDE] }),
    ).toThrow(TarjetaProfesionalRequeridaError);
  });

  it('desactivar y reactivar devuelven un usuario nuevo; el original no cambia (BR-002: nunca se borra)', () => {
    const inactivo = veterinario.desactivar();
    expect(inactivo.activo).toBe(false);
    expect(veterinario.activo).toBe(true);
    expect(inactivo.reactivar().activo).toBe(true);
  });

  it('esAdministradorActivo: solo con el rol ADMIN_CLINICA y estando activo', () => {
    const admin = Usuario.crear({ ...base, roles: ['ADMIN_CLINICA', 'CAJERO'] });
    expect(admin.esAdministradorActivo).toBe(true);
    expect(admin.desactivar().esAdministradorActivo).toBe(false);
    expect(veterinario.esAdministradorActivo).toBe(false);
  });
});

describe('Errores de M0-004', () => {
  it('llevan el código, el HTTP y el mensaje exactos del plan', () => {
    expect(new SedeInactivaError()).toMatchObject({
      codigo: 'SEDE_INACTIVA',
      http: 409,
      message: 'No se puede asignar una sede inactiva.',
    });
    expect(new UltimoAdministradorError()).toMatchObject({
      codigo: 'ULTIMO_ADMINISTRADOR',
      http: 409,
      message: 'La clínica debe conservar al menos un administrador activo.',
    });
    expect(new UsuarioNoEncontradoError()).toMatchObject({
      codigo: 'USUARIO_NO_ENCONTRADO',
      http: 404,
      message: 'El usuario no existe en la clínica.',
    });
  });
});

describe('Plan · cupo de usuarios activos (FR-005)', () => {
  it('Básico admite hasta 10 y Pro hasta 50: con el límite exacto ocupado no cabe uno más', () => {
    expect(hayUsuarioDisponible('BASICO', 9)).toBe(true);
    expect(hayUsuarioDisponible('BASICO', 10)).toBe(false);
    expect(hayUsuarioDisponible('PRO', 49)).toBe(true);
    expect(hayUsuarioDisponible('PRO', 50)).toBe(false);
  });

  it('asegurarCupoDeUsuario lanza LIMITE_PLAN_ALCANZADO con el mensaje de la spec', () => {
    expect(() => asegurarCupoDeUsuario('BASICO', 9)).not.toThrow();
    expect(() => asegurarCupoDeUsuario('BASICO', 10)).toThrow(
      'El plan de la clínica no permite más sedes o usuarios.',
    );
  });
});
