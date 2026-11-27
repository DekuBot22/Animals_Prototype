// Feature M0-001
// Dominio de identidad: política de contraseña, correo, usuario (bloqueo), sesión de navegador,
// código de autorización y lista de apps permitidas. Sin NestJS ni Prisma.
import { AppsPermitidas } from '../../../src/domain/model/identidad/apps-permitidas';
import { CodigoAutorizacion } from '../../../src/domain/model/identidad/codigo-autorizacion';
import { ContrasenaPolicy } from '../../../src/domain/model/identidad/contrasena-policy';
import { normalizarEmail } from '../../../src/domain/model/identidad/email';
import { SesionNavegador } from '../../../src/domain/model/identidad/sesion-navegador';
import {
  MAX_INTENTOS_FALLIDOS,
  MINUTOS_DE_BLOQUEO,
} from '../../../src/domain/model/identidad/usuario';
import { crearUsuarioDePrueba } from '../../support/identidad-memoria';

const AHORA = new Date('2026-12-01T15:00:00-05:00');
const minutos = (n: number) => new Date(AHORA.getTime() + n * 60_000);

describe('ContrasenaPolicy', () => {
  it.each([
    ['Contrasena123', true],
    ['abcdefghi1', true],
    ['1234567890a', true],
    ['ñandú12345', true],
    ['Corta1', false],
    ['abcdefghi', false], // 9 caracteres
    ['abcdefghij', false], // sin número
    ['1234567890', false], // sin letra
    ['', false],
    ['          ', false],
  ])('«%s» cumple = %s', (contrasena, cumple) => {
    expect(ContrasenaPolicy.cumple(contrasena)).toBe(cumple);
  });

  it('el borde es exactamente 10 caracteres', () => {
    expect(ContrasenaPolicy.cumple('abcdefgh12')).toBe(true);
    expect(ContrasenaPolicy.cumple('abcdefg12')).toBe(false);
  });

  it('asegurar lanza CONTRASENA_DEBIL con el mensaje de la spec', () => {
    expect(() => ContrasenaPolicy.asegurar('corta')).toThrow(
      'La contraseña debe tener al menos 10 caracteres, una letra y un número.',
    );
    expect(() => ContrasenaPolicy.asegurar('Contrasena123')).not.toThrow();
  });
});

describe('normalizarEmail', () => {
  it('quita espacios y pasa a minúsculas', () => {
    expect(normalizarEmail('  Ana@Patitas.CO \t')).toBe('ana@patitas.co');
  });
});

describe('Usuario: bloqueo por intentos fallidos', () => {
  it('el conteo de fallos suma 1 por intento y no bloquea antes del quinto', () => {
    let usuario = crearUsuarioDePrueba();
    for (let i = 1; i < MAX_INTENTOS_FALLIDOS; i += 1) {
      usuario = usuario.conIntentoFallido(AHORA);
      expect(usuario.intentosFallidos).toBe(i);
      expect(usuario.estaBloqueado(AHORA)).toBe(false);
    }
  });

  it('el quinto fallo seguido bloquea exactamente 15 minutos', () => {
    const usuario = crearUsuarioDePrueba({ intentosFallidos: MAX_INTENTOS_FALLIDOS - 1 });
    const bloqueado = usuario.conIntentoFallido(AHORA);
    expect(bloqueado.bloqueadoHasta).toEqual(minutos(MINUTOS_DE_BLOQUEO));
    expect(bloqueado.estaBloqueado(minutos(14.99))).toBe(true);
    expect(bloqueado.estaBloqueado(minutos(15))).toBe(false);
  });

  it('el bloqueo vencido reinicia el conteo; el vigente no', () => {
    const bloqueado = crearUsuarioDePrueba({ intentosFallidos: 5, bloqueadoHasta: minutos(15) });
    expect(bloqueado.sinBloqueoVencido(minutos(10))).toBe(bloqueado);
    const libre = bloqueado.sinBloqueoVencido(minutos(15));
    expect(libre).toMatchObject({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('un ingreso exitoso reinicia el conteo (y no crea un objeto nuevo si no hay nada que reiniciar)', () => {
    const limpio = crearUsuarioDePrueba();
    expect(limpio.conIngresoExitoso()).toBe(limpio);
    const conFallos = crearUsuarioDePrueba({ intentosFallidos: 3 });
    expect(conFallos.conIngresoExitoso().intentosFallidos).toBe(0);
  });

  it('el usuario es inmutable: los cambios devuelven otro usuario', () => {
    const usuario = crearUsuarioDePrueba();
    usuario.conIntentoFallido(AHORA);
    expect(usuario.intentosFallidos).toBe(0);
  });
});

describe('Usuario: quién puede ingresar (FR-003)', () => {
  it('un usuario activo de una clínica activa puede', () => {
    expect(() => crearUsuarioDePrueba().asegurarQuePuedeIngresar()).not.toThrow();
  });

  it('un usuario inactivo lanza USUARIO_INACTIVO', () => {
    expect(() => crearUsuarioDePrueba({ activo: false }).asegurarQuePuedeIngresar()).toThrow(
      expect.objectContaining({ codigo: 'USUARIO_INACTIVO', http: 401 }),
    );
  });

  it('una clínica suspendida lanza CLINICA_SUSPENDIDA', () => {
    const usuario = crearUsuarioDePrueba({
      clinica: { id: 'c', estado: 'SUSPENDIDA', zonaHoraria: 'America/Bogota' },
    });
    expect(() => usuario.asegurarQuePuedeIngresar()).toThrow(
      expect.objectContaining({ codigo: 'CLINICA_SUSPENDIDA', http: 403 }),
    );
  });

  it('el superadministrador no tiene clínica: puede ingresar y usa la zona por defecto', () => {
    const admin = crearUsuarioDePrueba({ clinica: null, roles: ['SUPERADMIN'], sedes: [] });
    expect(() => admin.asegurarQuePuedeIngresar()).not.toThrow();
    expect(admin).toMatchObject({
      clinicaId: null,
      esSuperadmin: true,
      zonaHoraria: 'America/Bogota',
    });
  });
});

describe('SesionNavegador', () => {
  it('dura 8 horas y se puede revocar', () => {
    const sesion = SesionNavegador.crear('s-1', 'u-1', 'c-1', AHORA);
    expect(sesion.expiraEn).toEqual(new Date(AHORA.getTime() + 8 * 3_600_000));
    expect(sesion.estaVigente(new Date(AHORA.getTime() + 8 * 3_600_000 - 1))).toBe(true);
    expect(sesion.estaVigente(new Date(AHORA.getTime() + 8 * 3_600_000))).toBe(false);
    const revocada = new SesionNavegador({ ...sesion.datos, revocadaEn: AHORA });
    expect(revocada.estaVigente(AHORA)).toBe(false);
  });
});

describe('CodigoAutorizacion', () => {
  it('vale 60 segundos y un solo uso', () => {
    const codigo = CodigoAutorizacion.crear('h', 'u-1', null, 'http://localhost:5171/', AHORA);
    expect(codigo.estaVigente(new Date(AHORA.getTime() + 59_999))).toBe(true);
    expect(codigo.estaVigente(new Date(AHORA.getTime() + 60_000))).toBe(false);
    const usado = new CodigoAutorizacion({ ...codigo.datos, usadoEn: AHORA });
    expect(usado.estaVigente(AHORA)).toBe(false);
  });
});

describe('AppsPermitidas (BR-002)', () => {
  const apps = new AppsPermitidas(['http://localhost:5171', 'https://m2.clinica.co/']);

  it.each([
    ['http://localhost:5171', true],
    ['http://localhost:5171/', true],
    ['http://localhost:5171/sala?x=1#y', true],
    ['https://m2.clinica.co/agenda', true],
    ['http://localhost:5172/', false],
    ['https://localhost:5171/', false], // otro esquema
    ['http://localhost:5171.malo.co/', false],
    ['http://localhost:5171@malo.co/', false],
    ['http://usuario:clave@localhost:5171/', false],
    ['https://malo.co/http://localhost:5171/', false],
    ['javascript:alert(1)', false],
    ['//localhost:5171/', false],
    ['/relativa', false],
    ['', false],
  ])('«%s» permitida = %s', (url, permitida) => {
    expect(apps.permite(url)).toBe(permitida);
  });

  it('una lista vacía o con basura no permite nada', () => {
    expect(new AppsPermitidas([]).permite('http://localhost:5171/')).toBe(false);
    expect(new AppsPermitidas(['no-es-url', 'ftp://x.co']).permite('ftp://x.co/')).toBe(false);
  });
});
