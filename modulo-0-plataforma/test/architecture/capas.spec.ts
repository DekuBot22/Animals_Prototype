// Feature BASE
// Feature M0-001
// Reglas de arquitectura 1 a 5 del plan de plataforma, verificadas leyendo los imports de src/.
import { leerFuentes, sinComentarios } from '../support/fuentes';

const fuentes = leerFuentes('src');
const en = (prefijo: string) => fuentes.filter((f) => f.ruta.startsWith(prefijo));
const PAQUETES_DE_FRAMEWORK = [
  /^@nestjs\//,
  /^@prisma\//,
  /^amqplib/,
  /^axios/,
  /^opossum/,
  /^passport/,
  /^rxjs/,
  /^class-validator/,
  /^class-transformer/,
  /^jwks-rsa/,
  /^express/,
];
const esPaquete = (especificador: string) =>
  !especificador.startsWith('src/') && !especificador.startsWith('node:');

describe('arquitectura hexagonal', () => {
  it('la prueba no es vacía: encuentra las tres capas', () => {
    expect(en('src/domain/').length).toBeGreaterThan(10);
    expect(en('src/application/').length).toBeGreaterThan(1);
    expect(en('src/infrastructure/').length).toBeGreaterThan(20);
  });

  it('regla 1: domain/ no importa NestJS, Prisma, amqplib ni nada de application/ o infrastructure/', () => {
    const ofensas = en('src/domain/').flatMap((f) =>
      f.imports
        .filter(
          (i) =>
            PAQUETES_DE_FRAMEWORK.some((p) => p.test(i)) ||
            i.startsWith('src/application') ||
            i.startsWith('src/infrastructure'),
        )
        .map((i) => `${f.ruta} → ${i}`),
    );
    expect(ofensas).toEqual([]);
  });

  it('domain/ solo usa paquetes de utilidad puros (decimal.js) y módulos de node', () => {
    const paquetes = new Set(en('src/domain/').flatMap((f) => f.imports.filter(esPaquete)));
    expect([...paquetes].sort()).toEqual(['decimal.js']);
  });

  it('regla 2: application/ depende únicamente de domain/ (y de sí misma)', () => {
    const ofensas = en('src/application/').flatMap((f) =>
      f.imports
        .filter((i) => esPaquete(i) || i.startsWith('src/infrastructure'))
        .map((i) => `${f.ruta} → ${i}`),
    );
    expect(ofensas).toEqual([]);
  });

  it('domain/ y application/ no leen variables de entorno ni imprimen en consola', () => {
    const ofensas = [...en('src/domain/'), ...en('src/application/')]
      .filter((f) => /process\.env|console\./.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(ofensas).toEqual([]);
  });

  it('regla 3: controllers, consumidores, repositorios, clientes HTTP y publicadores viven en infrastructure/', () => {
    const fuera = fuentes
      .filter((f) => !f.ruta.startsWith('src/infrastructure/'))
      .filter(
        (f) =>
          /\.(controller|consumer|consumidor|repository|client|cliente|publisher|publicador|module)\.ts$/.test(
            f.ruta,
          ) && f.ruta !== 'src/app.module.ts',
      );
    expect(fuera.map((f) => f.ruta)).toEqual([]);
  });

  it('amqplib solo se importa en infrastructure/adapters/{in,out}/messaging', () => {
    const ofensas = fuentes
      .filter((f) => f.imports.some((i) => i.startsWith('amqplib')))
      .map((f) => f.ruta)
      .filter((ruta) => !/^src\/infrastructure\/adapters\/(in|out)\/messaging\//.test(ruta));
    expect(ofensas).toEqual([]);
  });

  it('@prisma/client solo se importa en adapters/out/persistence, config/persistencia y el verificador de tipos', () => {
    const ofensas = fuentes
      .filter((f) => f.imports.some((i) => i.startsWith('@prisma/')))
      .map((f) => f.ruta)
      .filter((ruta) => !ruta.startsWith('src/infrastructure/adapters/out/persistence/'));
    expect(ofensas).toEqual([]);
  });

  it('regla 4: el cableado por token vive en infrastructure/config/*.module.ts', () => {
    const conProviders = fuentes.filter((f) => /@Module\(/.test(f.texto)).map((f) => f.ruta);
    const ofensas = conProviders.filter(
      (r) =>
        r !== 'src/app.module.ts' && !/^src\/infrastructure\/config\/[a-z-]+\.module\.ts$/.test(r),
    );
    expect(ofensas).toEqual([]);
  });

  it('regla 5: los adaptadores de entrada solo traducen: no usan adaptadores de salida ni Prisma', () => {
    const ofensas = en('src/infrastructure/adapters/in/')
      .filter(
        (f) =>
          !f.ruta.includes('/adapters/in/messaging/') &&
          !f.ruta.includes('/adapters/in/scheduler/'),
      )
      .flatMap((f) =>
        f.imports
          .filter(
            (i) => i.startsWith('src/infrastructure/adapters/out') || i.startsWith('@prisma/'),
          )
          .map((i) => `${f.ruta} → ${i}`),
      );
    expect(ofensas).toEqual([]);
  });

  it('los consumidores y el scheduler entran por casos de uso y puertos, no por repositorios Prisma', () => {
    const ofensas = [
      ...en('src/infrastructure/adapters/in/messaging/'),
      ...en('src/infrastructure/adapters/in/scheduler/'),
    ].flatMap((f) =>
      f.imports.filter((i) => /adapters\/out\/persistence/.test(i)).map((i) => `${f.ruta} → ${i}`),
    );
    expect(ofensas).toEqual([]);
  });

  it('regla 7: un único ExceptionFilter global', () => {
    const filtros = fuentes
      .filter((f) => /implements\s+ExceptionFilter/.test(f.texto))
      .map((f) => f.ruta);
    expect(filtros).toEqual(['src/infrastructure/adapters/in/http/errores/filtro-excepciones.ts']);
  });

  it('lo que cambia por módulo vive solo en modulo.config.ts (sin puertos ni URLs locales sueltas)', () => {
    const ofensas = fuentes
      .filter((f) => f.ruta !== 'src/infrastructure/config/modulo.config.ts')
      .filter((f) => /localhost:\d{4}/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(ofensas).toEqual([]);
  });

  it('nadie lee process.env fuera de la configuración (entorno, main, módulos de config y Prisma)', () => {
    const permitidos = [
      'src/main.ts',
      'src/infrastructure/config/entorno.ts',
      'src/infrastructure/config/configuracion.module.ts',
      'src/infrastructure/config/identidad.module.ts',
      'src/infrastructure/adapters/out/persistence/prisma.service.ts',
    ];
    const ofensas = fuentes
      .filter((f) => /process\.env/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta)
      .filter((r) => !permitidos.includes(r));
    expect(ofensas).toEqual([]);
  });
});
