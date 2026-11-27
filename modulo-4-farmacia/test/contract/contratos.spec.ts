// Feature BASE
// Contratos de la plataforma (plan-plataforma.md y contratos-integracion.md): el sobre de eventos,
// la topología de colas, el ErrorApi y la paginación, probados contra las convenciones comunes.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { construirSobre, validarSobre } from '../../src/domain/model/shared/sobre-evento';
import { crearPagina } from '../../src/domain/model/shared/paginacion';
import { ERRORES_GLOBALES } from '../../src/domain/errors/errores-globales';
import { nombresDeCola } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { RAIZ } from '../support/fuentes';
import { sobreAtencionFinalizada } from '../support/sobres';

const modulos = ['M0', 'M1', 'M2', 'M3', 'M4'].map((c) =>
  JSON.parse(readFileSync(join(RAIZ, 'test/fixtures/modulos', `${c}.json`), 'utf8')),
);
const kebab = (s: string) => s.toLowerCase().replace(/_/g, '-');

describe('contrato: SobreEvento<T>', () => {
  it('tiene exactamente los campos del plan y nada más', () => {
    const sobre = sobreAtencionFinalizada();
    expect(Object.keys(sobre).sort()).toEqual([
      'clinicaId',
      'correlacionId',
      'datos',
      'eventoId',
      'moduloOrigen',
      'ocurridoEn',
      'tipoEvento',
      'version',
      'zonaHoraria',
    ]);
  });

  it('el ejemplo ATENCION_FINALIZADA (importes como texto, fechas con offset) es válido', () => {
    const sobre = sobreAtencionFinalizada();
    expect(validarSobre(sobre).valido).toBe(true);
    expect(sobre.ocurridoEn).toBe('2026-12-01T15:30:00-05:00');
    expect(sobre.moduloOrigen).toBe('PACIENTES');
    expect(JSON.parse(JSON.stringify(sobre))).toEqual(sobre);
    const linea = (sobre.datos as { servicios: Array<{ cantidad: unknown; precioBase: unknown }> })
      .servicios[0];
    expect(typeof linea.cantidad).toBe('string');
    expect(typeof linea.precioBase).toBe('string');
  });

  it('el constructor no deja pasar un importe numérico ni una fecha sin offset en ocurridoEn', () => {
    expect(() =>
      construirSobre({
        tipoEvento: 'X_Y',
        moduloOrigen: 'AGENDA',
        clinicaId: '11111111-1111-4111-8111-111111111111',
        correlacionId: '99999999-9999-4999-8999-999999999999',
        datos: { total: 60000.5 },
      }),
    ).toThrow();
    const s = construirSobre({
      tipoEvento: 'X_Y',
      moduloOrigen: 'AGENDA',
      clinicaId: '11111111-1111-4111-8111-111111111111',
      correlacionId: '99999999-9999-4999-8999-999999999999',
      datos: {},
    });
    expect(s.ocurridoEn).toMatch(/-05:00$/);
  });
});

describe('contrato: topología de colas de los cinco módulos', () => {
  it.each(modulos.map((m) => [m.codigo, m]))(
    '%s: colas "<servicio>.<evento-en-kebab>" con su .retry.30s y .dlq',
    (_codigo, modulo) => {
      for (const cola of modulo.colasConsumidas) {
        expect(cola.cola).toBe(`${modulo.servicio}.${kebab(cola.tipoEvento)}`);
        expect(nombresDeCola(cola.cola)).toEqual({
          principal: cola.cola,
          reintento: `${cola.cola}.retry.30s`,
          dlq: `${cola.cola}.dlq`,
        });
      }
    },
  );

  it.each(modulos.map((m) => [m.codigo, m]))(
    '%s: la routing key de lo que publica empieza por su servicio',
    (_codigo, modulo) => {
      for (const evento of modulo.eventosPublicados)
        expect(evento.routingKey).toMatch(new RegExp(`^${modulo.servicio}\\.[a-z-]+\\.[a-z-]+$`));
    },
  );

  it('cada cola consumida apunta a un evento que algún otro módulo publica con esa misma routing key', () => {
    const publicados = new Map(
      modulos.flatMap((m) =>
        m.eventosPublicados.map(
          (e: { tipoEvento: string; routingKey: string }) => [e.tipoEvento, e.routingKey] as const,
        ),
      ),
    );
    for (const modulo of modulos) {
      for (const cola of modulo.colasConsumidas)
        expect(publicados.get(cola.tipoEvento)).toBe(cola.routingKey);
    }
  });

  it('REST en un solo sentido, sin ciclos: M2→M1, M3→M1, M1→M4, M3→M4 y M2→M0', () => {
    const aristas = modulos
      .flatMap((m) => m.clientesRest.map((c: { modulo: string }) => `${m.codigo}→${c.modulo}`))
      .sort();
    expect(aristas).toEqual(['M1→M4', 'M2→M0', 'M2→M1', 'M3→M1', 'M3→M4']);
  });

  it('el código "<MODULO>_NO_DISPONIBLE" de cada cliente es un error global conocido con HTTP 424', () => {
    for (const m of modulos)
      for (const c of m.clientesRest)
        expect(ERRORES_GLOBALES[c.codigoNoDisponible as keyof typeof ERRORES_GLOBALES].http).toBe(
          424,
        );
  });
});

describe('contrato: paginación y errores globales', () => {
  it('la página lleva items, pagina, tamanoPagina y total', () => {
    expect(Object.keys(crearPagina([], 0, { pagina: 1, tamanoPagina: 20 })).sort()).toEqual([
      'items',
      'pagina',
      'tamanoPagina',
      'total',
    ]);
  });

  it('el HTTP de cada error global es el del plan (400, 401, 403, 403, 409, 422, 424×3)', () => {
    expect(
      Object.fromEntries(Object.entries(ERRORES_GLOBALES).map(([k, v]) => [k, v.http])),
    ).toEqual({
      DATOS_INVALIDOS: 400,
      NO_AUTENTICADO: 401,
      PROHIBIDO: 403,
      SEDE_NO_PERMITIDA: 403,
      VERSION_EN_CONFLICTO: 409,
      ERROR_INESPERADO: 422,
      PLATAFORMA_NO_DISPONIBLE: 424,
      PACIENTES_NO_DISPONIBLE: 424,
      FARMACIA_NO_DISPONIBLE: 424,
    });
  });
});
