// Feature BASE
import { NoAutenticadoError } from '../../../src/domain/errors/error-dominio';
import { usuarioDesdeClaims } from '../../../src/domain/model/shared/claims-token';
import { claimsBase, CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

describe('claims del token de M0', () => {
  it('traduce los claims al usuario autenticado', () => {
    expect(
      usuarioDesdeClaims(claimsBase({ roles: ['VETERINARIO'], tarjetaProfesional: 'TP-123' })),
    ).toEqual({
      usuarioId: USUARIO_1,
      clinicaId: CLINICA_A,
      nombre: 'Ana Pérez',
      roles: ['VETERINARIO'],
      sedes: [SEDE_1],
      zonaHoraria: 'America/Bogota',
      tarjetaProfesional: 'TP-123',
    });
  });

  it('zonaHoraria por defecto America/Bogota y sedes vacías si no vienen', () => {
    const usuario = usuarioDesdeClaims({ sub: USUARIO_1, clinicaId: CLINICA_A, roles: ['CAJERO'] });
    expect(usuario.zonaHoraria).toBe('America/Bogota');
    expect(usuario.sedes).toEqual([]);
    expect(usuario.nombre).toBe('');
  });

  it('SUPERADMIN no tiene clínica; los demás roles la necesitan', () => {
    expect(usuarioDesdeClaims({ sub: USUARIO_1, roles: ['SUPERADMIN'] }).clinicaId).toBeNull();
    expect(() => usuarioDesdeClaims({ sub: USUARIO_1, roles: ['CAJERO'] })).toThrow(
      NoAutenticadoError,
    );
  });

  it.each([
    ['sin sub', claimsBase({ sub: undefined })],
    ['sub vacío', claimsBase({ sub: ' ' })],
    ['sin roles', claimsBase({ roles: [] })],
    ['roles no es lista', claimsBase({ roles: 'ADMIN_CLINICA' })],
    ['rol desconocido', claimsBase({ roles: ['DUENO'] })],
    ['sedes con números', claimsBase({ sedes: [1] })],
    ['zona inválida', claimsBase({ zonaHoraria: 'Marte/Olimpo' })],
  ])('lanza NO_AUTENTICADO: %s', (_nombre, claims) => {
    expect(() => usuarioDesdeClaims(claims)).toThrow(NoAutenticadoError);
  });

  it('lanza NO_AUTENTICADO si los claims no son un objeto', () => {
    expect(() => usuarioDesdeClaims(null)).toThrow(NoAutenticadoError);
    expect(() => usuarioDesdeClaims('x')).toThrow(NoAutenticadoError);
  });
});
