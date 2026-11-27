// Feature BASE
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  NoAutenticadoError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../../src/domain/errors/error-dominio';
import { usuarioDesdeClaims } from '../../../../src/domain/model/shared/claims-token';
import { ContextoPeticionService } from '../../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { Publico, RequiereSede, Roles } from '../../../../src/infrastructure/auth/decoradores';
import { JwtAuthGuard } from '../../../../src/infrastructure/auth/jwt-auth.guard';
import { RolesGuard } from '../../../../src/infrastructure/auth/roles.guard';
import { SedeGuard } from '../../../../src/infrastructure/auth/sede.guard';
import { claimsBase, SEDE_1, SEDE_2 } from '../../../support/tokens';

class ControladorDePrueba {
  @Publico() abierto(): void {}
  @Roles('ADMIN_CLINICA', 'CAJERO') conRoles(): void {}
  @RequiereSede() conSede(): void {}
  @Roles('VETERINARIO') @RequiereSede() ambos(): void {}
  sinDecoradores(): void {}
}

@Publico()
class ControladorPublico {
  metodo(): void {}
}

function ejecucion(
  clase: new () => object,
  metodo: string,
  req: Record<string, unknown>,
): ExecutionContext {
  const instancia = new clase() as Record<string, () => void>;
  return {
    getHandler: () => instancia[metodo],
    getClass: () => clase,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const usuario = (extra: Record<string, unknown> = {}) => usuarioDesdeClaims(claimsBase(extra));
const reflector = new Reflector();

describe('RolesGuard', () => {
  const guard = new RolesGuard(reflector);

  it('sin @Roles basta con estar autenticado', () => {
    expect(
      guard.canActivate(ejecucion(ControladorDePrueba, 'sinDecoradores', { user: usuario() })),
    ).toBe(true);
  });

  it('@Roles(...) deja pasar si el usuario tiene AL MENOS UNO de los roles (un usuario puede tener varios)', () => {
    const req = { user: usuario({ roles: ['RECEPCIONISTA', 'CAJERO'] }) };
    expect(guard.canActivate(ejecucion(ControladorDePrueba, 'conRoles', req))).toBe(true);
  });

  it('403 PROHIBIDO si no tiene ninguno', () => {
    const req = { user: usuario({ roles: ['RECEPCIONISTA'] }) };
    expect(() => guard.canActivate(ejecucion(ControladorDePrueba, 'conRoles', req))).toThrow(
      ProhibidoError,
    );
  });

  it('SUPERADMIN no hereda los roles de una clínica', () => {
    const req = { user: usuario({ roles: ['SUPERADMIN'], clinicaId: undefined }) };
    expect(() => guard.canActivate(ejecucion(ControladorDePrueba, 'conRoles', req))).toThrow(
      ProhibidoError,
    );
  });

  it('@Publico se salta la verificación (también a nivel de clase)', () => {
    expect(guard.canActivate(ejecucion(ControladorDePrueba, 'abierto', {}))).toBe(true);
    expect(guard.canActivate(ejecucion(ControladorPublico, 'metodo', {}))).toBe(true);
  });

  it('con @Roles pero sin usuario → NO_AUTENTICADO', () => {
    expect(() => guard.canActivate(ejecucion(ControladorDePrueba, 'conRoles', {}))).toThrow(
      NoAutenticadoError,
    );
  });
});

describe('SedeGuard', () => {
  const contexto = new ContextoPeticionService();
  const guard = new SedeGuard(reflector, contexto);
  const dentro = <T>(trabajo: () => T): T =>
    contexto.iniciar(
      { clinicaId: null, roles: [], sedes: [], zonaHoraria: 'America/Bogota', correlacionId: 'c' },
      trabajo,
    );

  it('@RequiereSede deja pasar si X-Sede-Id ∈ claim sedes y la deja como sede activa', () => {
    dentro(() => {
      const req = { user: usuario(), headers: { 'x-sede-id': SEDE_1 } };
      expect(guard.canActivate(ejecucion(ControladorDePrueba, 'conSede', req))).toBe(true);
      expect(contexto.obtener().sedeActiva).toBe(SEDE_1);
    });
  });

  it('compara sin distinguir mayúsculas y con espacios', () => {
    dentro(() => {
      const req = { user: usuario(), headers: { 'x-sede-id': ` ${SEDE_1.toUpperCase()} ` } };
      expect(guard.canActivate(ejecucion(ControladorDePrueba, 'conSede', req))).toBe(true);
      expect(contexto.obtener().sedeActiva).toBe(SEDE_1);
    });
  });

  it.each([
    ['falta la cabecera', {}],
    ['sede fuera del claim', { 'x-sede-id': SEDE_2 }],
    ['cabecera vacía', { 'x-sede-id': '' }],
    ['basura', { 'x-sede-id': "'; DROP TABLE sede;--" }],
  ])('403 SEDE_NO_PERMITIDA: %s', (_n, headers) => {
    const req = { user: usuario(), headers };
    expect(() => guard.canActivate(ejecucion(ControladorDePrueba, 'conSede', req))).toThrow(
      SedeNoPermitidaError,
    );
  });

  it('sin @RequiereSede no exige la cabecera; una sede inválida se ignora y una válida queda activa', () => {
    dentro(() => {
      expect(
        guard.canActivate(
          ejecucion(ControladorDePrueba, 'sinDecoradores', { user: usuario(), headers: {} }),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(
          ejecucion(ControladorDePrueba, 'sinDecoradores', {
            user: usuario(),
            headers: { 'x-sede-id': SEDE_2 },
          }),
        ),
      ).toBe(true);
      expect(contexto.obtener().sedeActiva).toBeUndefined();
      expect(
        guard.canActivate(
          ejecucion(ControladorDePrueba, 'sinDecoradores', {
            user: usuario(),
            headers: { 'x-sede-id': SEDE_1 },
          }),
        ),
      ).toBe(true);
      expect(contexto.obtener().sedeActiva).toBe(SEDE_1);
    });
  });

  it('@Publico se salta la sede', () => {
    expect(guard.canActivate(ejecucion(ControladorDePrueba, 'abierto', { headers: {} }))).toBe(
      true,
    );
  });

  it('@RequiereSede sin usuario → NO_AUTENTICADO', () => {
    expect(() =>
      guard.canActivate(
        ejecucion(ControladorDePrueba, 'conSede', { headers: { 'x-sede-id': SEDE_1 } }),
      ),
    ).toThrow(NoAutenticadoError);
  });
});

describe('JwtAuthGuard.handleRequest', () => {
  const guard = new JwtAuthGuard(reflector, new ContextoPeticionService());

  it('devuelve el usuario cuando passport lo validó', () => {
    const u = usuario();
    expect(guard.handleRequest(null, u)).toBe(u);
  });

  it.each([
    ['sin usuario', null, false],
    ['error de passport (firma, expiración, kid)', new Error('jwt expired'), false],
    ['usuario falso con error', new Error('x'), usuario()],
  ])('NO_AUTENTICADO: %s', (_n, error, u) => {
    expect(() => guard.handleRequest(error, u as never)).toThrow(NoAutenticadoError);
  });

  it('conserva el NoAutenticadoError que lanzó la estrategia (claims inválidos)', () => {
    const original = new NoAutenticadoError('claims');
    expect(() => guard.handleRequest(original, false)).toThrow(original);
  });
});
