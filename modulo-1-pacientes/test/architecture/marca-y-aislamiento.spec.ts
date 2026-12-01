// Feature BASE
// Feature M1-001
// Feature M1-002
// Feature M1-003
// Feature M1-004
// Regla 8 (cada archivo empieza con la marca de feature) y aislamiento por clínica.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerFuentes, RAIZ, sinComentarios } from '../support/fuentes';

const MARCA = /^\/\/ Feature (BASE|M\d-\d{3})(\s|$)/;
const carpetas = ['src', 'test', 'scripts'];
const archivos = carpetas.flatMap((c) => leerFuentes(c, ['.ts', '.mjs']));

describe('marca de feature', () => {
  it('la prueba no es vacía', () => {
    expect(archivos.length).toBeGreaterThan(50);
  });

  it('la primera línea de cada archivo de src/, test/ y scripts/ es "// Feature BASE" (o "// Feature MN-NNN")', () => {
    const sinMarca = archivos
      .filter((f) => !MARCA.test(f.texto.split(/\r?\n/, 1)[0]))
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos de la base llevan "Feature BASE"; los demás, la marca de una feature de M1 (Feature M1-NNN)', () => {
    const ajenos = archivos
      .filter((f) => !f.texto.startsWith('// Feature BASE'))
      .filter((f) => !/^\/\/ Feature M1-\d{3}(\s|$)/.test(f.texto.split(/\r?\n/, 1)[0]))
      .map((f) => f.ruta);
    expect(ajenos).toEqual([]);
  });
});

/** Archivos que nacieron en M1-001 (catálogo de especies y esquemas): llevan solo su marca. */
/** Archivos que nacieron en M1-002 (servicios y precio base): llevan solo su marca. */
const DE_M1_002 =
  /servicio|gestionar-servicios-y-precio-base|precio-base|precios-por-tamano|historial-precio/;

const DE_M1_001 =
  /\/catalogos\/|catalogos\.module|catalogos-memoria|app-catalogos|esquema-ejemplo|especie-(no-encontrada|duplicada)\.error|raza-(no-encontrada|duplicada)\.error|dosis-duplicada\.error|generador-id|usuario-actual\.decorator|configurar-especies-y-esquemas-de-vacunas/;

describe('M1-001 · especies y esquemas de vacunas', () => {
  it('los archivos de la feature llevan "Feature M1-001" (primera línea)', () => {
    const deM1001 = archivos.filter((f) => DE_M1_001.test(f.ruta) && !DE_M1_002.test(f.ruta));
    expect(deM1001.length).toBeGreaterThan(25);
    const sinMarca = deM1001
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-001')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos de la base que la feature tocó llevan también "Feature M1-001" (debajo de "Feature BASE")', () => {
    const tocados = [
      'src/app.module.ts',
      'prisma/schema.prisma',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f =
        archivos.find((a) => a.ruta === ruta) ??
        (ruta === 'prisma/schema.prisma'
          ? { texto: readFileSync(join(RAIZ, ruta), 'utf8') }
          : undefined);
      return !f || !f.texto.split(/\r?\n/, 6).includes('// Feature M1-001');
    });
    expect(sinMarca).toEqual([]);
  });

  it('BR-002: nada del catálogo se borra físicamente (ningún código de src/ borra de especie, raza, esquema o dosis)', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.(especie|raza|esquemaVacunacion|esquemaDosis)\.(delete|deleteMany)\b/.test(codigo) ||
          /DELETE\s+FROM\s+"?(especie|raza|esquema_vacunacion|esquema_dosis)\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('FR-006: el acceso a datos del catálogo solo toca las cuatro tablas del catálogo (no recalcula nada de otras features)', () => {
    const modelos = new Set<string>();
    for (const f of leerFuentes('src').filter(
      (x) => /adapters\/out\/persistence\/catalogos\//.test(x.ruta) && !DE_M1_002.test(x.ruta),
    )) {
      for (const m of sinComentarios(f.texto).matchAll(
        /\.(\w+)\.(find\w*|create\w*|update\w*|upsert|delete\w*|count)\(/g,
      )) {
        modelos.add(m[1]);
      }
      expect(sinComentarios(f.texto)).not.toMatch(/\$executeRaw|\$queryRaw|vacuna_aplicada/);
    }
    expect([...modelos].sort()).toEqual(['especie', 'esquemaDosis', 'esquemaVacunacion', 'raza']);
  });

  it('M1-001: cada escritura de versión compara la versión en el where (control de concurrencia)', () => {
    for (const nombre of ['especie', 'raza', 'esquema-vacunacion']) {
      const f = leerFuentes('src').find((x) =>
        x.ruta.endsWith(`persistence/catalogos/prisma-${nombre}.repository.ts`),
      )!;
      const codigo = sinComentarios(f.texto);
      const updates = codigo.match(/updateMany\(\{[\s\S]*?\}\)/g) ?? [];
      expect(updates).toHaveLength(1);
      expect(updates[0]).toMatch(/clinicaId/);
      expect(updates[0]).toMatch(/version:/);
      expect(updates[0]).toMatch(/increment: 1/);
    }
  });
});

describe('M1-002 · servicios y precio base', () => {
  const deM1002 = archivos.filter((f) => DE_M1_002.test(f.ruta));
  const persistencia = leerFuentes('src').filter(
    (f) => /adapters\/out\/persistence\/catalogos\//.test(f.ruta) && DE_M1_002.test(f.ruta),
  );

  it('los archivos de la feature llevan "Feature M1-002" (primera línea)', () => {
    expect(deM1002.length).toBeGreaterThan(15);
    const sinMarca = deM1002
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-002')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos de M1-001 que la feature tocó llevan también "Feature M1-002" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/catalogos.module.ts',
      'test/support/app-catalogos.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 6).includes('// Feature M1-002');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 6)).toContain('// Feature M1-002');
  });

  it('BR-002: nada se borra físicamente (ningún código de src/ borra de servicio ni del historial)', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.(servicio|servicioPrecioHistorial)\.(delete|deleteMany)\b/.test(codigo) ||
          /DELETE\s+FROM\s+"?(servicio|servicio_precio_historial)\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('FR-004: el acceso a datos de servicios solo toca servicio y su historial (no las atenciones ni sus líneas)', () => {
    expect(persistencia).toHaveLength(2);
    const modelos = new Set<string>();
    for (const f of persistencia) {
      const codigo = sinComentarios(f.texto);
      for (const m of codigo.matchAll(
        /\.(\w+)\.(find\w*|create\w*|update\w*|upsert|delete\w*|count)\(/g,
      )) {
        modelos.add(m[1]);
      }
      expect(codigo).not.toMatch(/\$executeRaw|\$queryRaw/);
    }
    expect([...modelos].sort()).toEqual(['servicio', 'servicioPrecioHistorial']);
  });

  it('NFR-001: el historial de precios solo se agrega y se lee (nunca update ni upsert)', () => {
    const historial = persistencia.find((f) =>
      f.ruta.endsWith('prisma-servicio-precio-historial.repository.ts'),
    )!;
    const codigo = sinComentarios(historial.texto);
    expect(codigo).toMatch(/servicioPrecioHistorial\.create\(/);
    expect(codigo).not.toMatch(/\.(update\w*|upsert|delete\w*)\(/);
  });

  it('control de concurrencia: el guardado del servicio compara clínica, versión y que siga sin archivar en el where', () => {
    const f = persistencia.find((x) => x.ruta.endsWith('prisma-servicio.repository.ts'))!;
    const updates = sinComentarios(f.texto).match(/updateMany\(\{[\s\S]*?\n {4}\}\)/g) ?? [];
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatch(/clinicaId/);
    expect(updates[0]).toMatch(/version: servicio\.version/);
    expect(updates[0]).toMatch(/archivadoEn: null/);
    expect(updates[0]).toMatch(/increment: 1/);
  });

  it('NFR-002: los importes no usan coma flotante ni en el dominio ni en el acceso a datos ni en el esquema', () => {
    const codigo = [...deM1002.filter((f) => /^src\//.test(f.ruta))]
      .filter((f) => !/\.dto\.ts$|controller/.test(f.ruta))
      .map((f) => sinComentarios(f.texto))
      .join('\n');
    expect(codigo).not.toMatch(/parseFloat|Number\.parseFloat|Math\.round|\bFloat\b/);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    const modelos = schema.slice(schema.indexOf('model Servicio {'));
    expect(modelos).not.toMatch(/\bFloat\b/);
    expect(modelos).toMatch(/precioBase\s+Decimal\s+@map\("precio_base"\) @db\.Decimal\(12, 2\)/);
  });
});

/** Archivos que nacieron en M1-003 (tutores, contexto `registro`): llevan solo su marca. */
const DE_M1_003 =
  /tutor|documento-(identidad|duplicado|invalido)|busqueda-muy-corta|app-registro|registro\.module|\/registro\//;

/** Archivos que nacieron en M1-004 (mascotas, también del contexto `registro`): llevan solo su marca. */
const DE_M1_004 =
  /mascota|historial-tutor|raza-no-corresponde|microchip-duplicado|cambio-de-tutor|gestionar-mascotas/;

describe('M1-003 · gestionar tutores', () => {
  const deM1003 = archivos.filter((f) => DE_M1_003.test(f.ruta) && !DE_M1_004.test(f.ruta));
  const src = deM1003.filter((f) => f.ruta.startsWith('src/'));
  const persistencia = src.filter((f) => /adapters\/out\/persistence\/registro\//.test(f.ruta));
  const normalizar = (texto: string) => texto.replace(/"/g, '').replace(/\s+/g, ' ');

  it('los archivos de la feature llevan "Feature M1-003" (primera línea) y no chocan con las marcas de M1-001 y M1-002', () => {
    expect(deM1003.length).toBeGreaterThan(18);
    const sinMarca = deM1003
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-003')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
    expect(
      deM1003.filter(
        (f) => DE_M1_001.test(f.ruta) || DE_M1_002.test(f.ruta) || DE_M1_004.test(f.ruta),
      ),
    ).toEqual([]);
  });

  it('los archivos de la base que la feature tocó llevan también "Feature M1-003" (debajo de la marca de origen)', () => {
    const tocados = ['src/app.module.ts', 'test/architecture/marca-y-aislamiento.spec.ts'];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 6).includes('// Feature M1-003');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 6)).toContain('// Feature M1-003');
  });

  it('un tutor no se borra: ningún código de src/ borra de tutor', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.tutor\.(delete|deleteMany)\b/.test(codigo) || /DELETE\s+FROM\s+"?tutor\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('el acceso a datos solo toca el modelo tutor y todo su SQL crudo filtra por clinica_id', () => {
    expect(persistencia).toHaveLength(1);
    const codigo = sinComentarios(persistencia[0].texto);
    const modelos = new Set(
      [...codigo.matchAll(/\.(\w+)\.(find\w*|create\w*|update\w*|upsert|delete\w*|count)\(/g)].map(
        (m) => m[1],
      ),
    );
    expect([...modelos]).toEqual(['tutor']);
    const crudos = codigo.match(/\$queryRaw<[^`]*>`[\s\S]*?`/g) ?? [];
    expect(crudos).toHaveLength(2);
    for (const sql of crudos) {
      expect(sql).toMatch(/FROM tutor\s+WHERE clinica_id = \$\{clinicaId\}::uuid/);
      expect(sql).not.toMatch(/\$\{(?!clinicaId|patron|paginacion|calcularDesplazamiento)/);
    }
    expect(codigo).not.toMatch(/\$executeRaw|\$queryRawUnsafe|\$executeRawUnsafe/);
  });

  it('control de concurrencia: el guardado compara clínica y versión en el where y la sube en uno', () => {
    const codigo = sinComentarios(persistencia[0].texto);
    const updates = codigo.match(/updateMany\(\{[\s\S]*?\n {6}\}\)/g) ?? [];
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatch(
      /where: \{ id: tutor\.id, clinicaId: tutor\.clinicaId, version: tutor\.version \}/,
    );
    expect(updates[0]).toMatch(/increment: 1/);
  });

  it('NFR-001: nada de la feature escribe en logs ni en consola (los datos personales no salen)', () => {
    const escriben = src
      .filter((f) => /Logger|console\.|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(escriben).toEqual([]);
  });

  it('T019: la expresión de la búsqueda es IDÉNTICA en el acceso a datos y en el índice de la migración', () => {
    const migracion = readFileSync(
      join(RAIZ, 'prisma/migrations/20261201000300_gestionar_tutores/migration.sql'),
      'utf8',
    );
    const expresion = /lower\(f_sin_tildes\([^;]*?numero_documento\)\)/;
    const enIndice = expresion.exec(normalizar(migracion))?.[0];
    const enCodigo = expresion.exec(normalizar(sinComentarios(persistencia[0].texto)))?.[0];
    expect(enIndice).toBeDefined();
    expect(enCodigo).toBe(enIndice);
    expect(normalizar(migracion)).toMatch(/USING GIN \(lower\(f_sin_tildes\(.*gin_trgm_ops\)/);
  });

  it('T002/T019: la migración crea las extensiones, la función inmutable y el índice único con clinica_id', () => {
    const m = normalizar(
      readFileSync(
        join(RAIZ, 'prisma/migrations/20261201000300_gestionar_tutores/migration.sql'),
        'utf8',
      )
        .split('\n')
        .filter((linea) => !linea.trimStart().startsWith('--'))
        .join('\n'),
    );
    expect(m).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(m).toContain('CREATE EXTENSION IF NOT EXISTS unaccent');
    expect(m).toMatch(/FUNCTION f_sin_tildes\(text\) RETURNS text LANGUAGE sql IMMUTABLE/);
    expect(m).toContain(
      'CREATE UNIQUE INDEX uq_tutor_clinica_documento ON tutor(clinica_id, tipo_documento, numero_documento)',
    );
    expect(m).not.toMatch(/ON DELETE CASCADE/);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema).toMatch(
      /@@unique\(\[clinicaId, tipoDocumento, numeroDocumento\], map: "uq_tutor_clinica_documento"\)/,
    );
    expect(schema).toMatch(/aceptaRecordatorios Boolean\s+@default\(false\)/);
  });
});

describe('M1-004 · gestionar mascotas', () => {
  const deM1004 = archivos.filter((f) => DE_M1_004.test(f.ruta));
  const src = deM1004.filter((f) => f.ruta.startsWith('src/'));
  const persistencia = src.filter((f) => /adapters\/out\/persistence\/registro\//.test(f.ruta));
  const repoMascota = persistencia.find((f) => f.ruta.endsWith('prisma-mascota.repository.ts'))!;
  const repoHistorial = persistencia.find((f) =>
    f.ruta.endsWith('prisma-mascota-tutor-historial.repository.ts'),
  )!;
  const rutaMigracion = join(
    RAIZ,
    'prisma/migrations/20261201000400_gestionar_mascotas/migration.sql',
  );
  const sinLineasDeComentario = (sql: string) =>
    sql
      .split('\n')
      .filter((linea) => !linea.trimStart().startsWith('--'))
      .join('\n')
      .replace(/"/g, '')
      .replace(/\s+/g, ' ');

  it('los archivos de la feature llevan "Feature M1-004" (primera línea) y no chocan con las marcas anteriores', () => {
    expect(deM1004.length).toBeGreaterThan(14);
    const sinMarca = deM1004
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-004')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos de M1-003 y de la base que la feature tocó llevan también "Feature M1-004" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/application/services/registro/gestionar-tutores.service.ts',
      'src/domain/ports/in/registro/gestionar-tutores.use-case.ts',
      'src/domain/model/registro/tutor-actualizado.ts',
      'src/infrastructure/config/registro.module.ts',
      'test/support/app-registro.ts',
      'test/unit/registro/gestionar-tutores.service.spec.ts',
      'test/integration/registro/gestionar-tutores.repository.spec.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 6).includes('// Feature M1-004');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 8)).toContain('// Feature M1-004');
  });

  it('una mascota no se borra: ningún código de src/ borra de mascota ni de su historial de tutor', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.(mascota|mascotaTutorHistorial)\.(delete|deleteMany)\b/.test(codigo) ||
          /DELETE\s+FROM\s+"?(mascota|mascota_tutor_historial)\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('el acceso a datos solo toca mascota y su historial, sin SQL crudo', () => {
    expect(persistencia).toHaveLength(2);
    const modelos = new Set<string>();
    for (const f of persistencia) {
      const codigo = sinComentarios(f.texto);
      for (const m of codigo.matchAll(
        /\.(\w+)\.(find\w*|create\w*|update\w*|upsert|delete\w*|count|groupBy)\(/g,
      )) {
        modelos.add(m[1]);
      }
      expect(codigo).not.toMatch(/\$executeRaw|\$queryRaw/);
    }
    expect([...modelos].sort()).toEqual(['mascota', 'mascotaTutorHistorial']);
  });

  it('el historial de tutor solo se agrega y se lee (nunca update, upsert ni delete)', () => {
    const codigo = sinComentarios(repoHistorial.texto);
    expect(codigo).toMatch(/mascotaTutorHistorial\.create\(/);
    expect(codigo).not.toMatch(/\.(update\w*|upsert|delete\w*)\(/);
  });

  it('control de concurrencia: el guardado compara clínica y versión en el where y la sube en uno', () => {
    const updates =
      sinComentarios(repoMascota.texto).match(/updateMany\(\{[\s\S]*?\n {6}\}\)/g) ?? [];
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatch(
      /where: \{ id: mascota\.id, clinicaId: mascota\.clinicaId, version: mascota\.version \}/,
    );
    expect(updates[0]).toMatch(/increment: 1/);
  });

  it('cada consulta de mascotas filtra por clinicaId', () => {
    const codigo = sinComentarios(repoMascota.texto);
    const where = codigo.match(/where: \{[^}]*\}/g) ?? [];
    expect(where.length).toBeGreaterThanOrEqual(4);
    for (const w of where) expect(w).toMatch(/clinicaId/);
    const historial = sinComentarios(repoHistorial.texto).match(/where: \{[^}]*\}/g) ?? [];
    expect(historial).not.toHaveLength(0);
    for (const w of historial) expect(w).toMatch(/clinicaId/);
  });

  it('NFR-001: el número de historia sale del contador transaccional, nunca de una secuencia nativa', () => {
    const servicio = src.find((f) => f.ruta.endsWith('gestionar-mascotas.service.ts'))!;
    const codigo = sinComentarios(servicio.texto);
    expect(codigo).toMatch(
      /this\.consecutivo\.siguiente\(clinicaId, TIPO_CONSECUTIVO_HISTORIA, tx\)/,
    );
    expect(codigo).toContain("TIPO_CONSECUTIVO_HISTORIA = 'HISTORIA'");
    const migracion = sinLineasDeComentario(readFileSync(rutaMigracion, 'utf8'));
    expect(migracion).not.toMatch(/SEQUENCE|nextval|SERIAL|GENERATED/i);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    const modelo = schema.slice(
      schema.indexOf('model Mascota {'),
      schema.indexOf('model MascotaTutorHistorial'),
    );
    expect(modelo).not.toMatch(/autoincrement|sequence/i);
  });

  it('NFR-001: el consecutivo se pide dentro de la transacción del alta y después de validar el dato', () => {
    const servicio = src.find((f) => f.ruta.endsWith('gestionar-mascotas.service.ts'))!;
    const codigo = sinComentarios(servicio.texto);
    const registrar = codigo.slice(
      codigo.indexOf('async registrar('),
      codigo.indexOf('async editar('),
    );
    expect(registrar.indexOf('Mascota.validar(')).toBeGreaterThan(-1);
    expect(registrar.indexOf('Mascota.validar(')).toBeLessThan(
      registrar.indexOf('transaccion.ejecutar'),
    );
    expect(registrar.indexOf('transaccion.ejecutar')).toBeLessThan(
      registrar.indexOf('consecutivo.siguiente'),
    );
    expect(registrar.indexOf('consecutivo.siguiente')).toBeLessThan(
      registrar.indexOf('mascotas.crear'),
    );
  });

  it('nada de la feature escribe en logs ni en consola', () => {
    const escriben = src
      .filter((f) => /Logger|console\.|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(escriben).toEqual([]);
  });

  it('T002: la migración crea las dos tablas, los índices únicos con clinica_id y los CHECK, sin borrado en cascada', () => {
    const m = sinLineasDeComentario(readFileSync(rutaMigracion, 'utf8'));
    expect(m).toContain('CREATE TABLE mascota');
    expect(m).toContain('CREATE TABLE mascota_tutor_historial');
    expect(m).toContain(
      'CREATE UNIQUE INDEX uq_mascota_clinica_historia ON mascota(clinica_id, numero_historia)',
    );
    expect(m).toContain(
      'CREATE UNIQUE INDEX uq_mascota_clinica_microchip ON mascota(clinica_id, microchip)',
    );
    expect(m).toContain("microchip ~ '^[0-9]{15}$'");
    expect(m).toMatch(/peso_kg >= 0\.01 AND peso_kg <= 999\.99/);
    expect(m).not.toMatch(/ON DELETE CASCADE/);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema).toMatch(
      /@@unique\(\[clinicaId, numeroHistoria\], map: "uq_mascota_clinica_historia"\)/,
    );
    expect(schema).toMatch(
      /@@unique\(\[clinicaId, microchip\], map: "uq_mascota_clinica_microchip"\)/,
    );
    expect(schema).toMatch(/pesoKg\s+Decimal\?\s+@map\("peso_kg"\) @db\.Decimal\(6, 2\)/);
  });

  it('el peso no usa coma flotante ni en el dominio ni en el acceso a datos', () => {
    const codigo = src
      .filter((f) => !/\.dto\.ts$|controller/.test(f.ruta))
      .map((f) => sinComentarios(f.texto))
      .join('\n');
    expect(codigo).not.toMatch(/parseFloat|Number\.parseFloat|Math\.round|\bFloat\b/);
  });
});

/** Un repositorio de feature (marca MN-NNN) que usa Prisma debe mencionar `clinicaId`. */
export function repositoriosSinClinica(fuentes: Array<{ ruta: string; texto: string }>): string[] {
  return fuentes
    .filter((f) =>
      /^src\/infrastructure\/adapters\/out\/persistence\/.*\.repository\.ts$/.test(f.ruta),
    )
    .filter((f) => !f.texto.startsWith('// Feature BASE'))
    .filter(
      (f) =>
        /this\.prisma|\$queryRaw|\$executeRaw/.test(f.texto) &&
        !/clinicaId/.test(sinComentarios(f.texto)),
    )
    .map((f) => f.ruta);
}

describe('aislamiento por clínica', () => {
  it('ningún repositorio de feature consulta sin clinicaId', () => {
    expect(repositoriosSinClinica(leerFuentes('src'))).toEqual([]);
  });

  it('la regla detecta un repositorio que olvida el filtro (la prueba no es vacía)', () => {
    const malo = {
      ruta: 'src/infrastructure/adapters/out/persistence/citas/cita.repository.ts',
      texto:
        '// Feature M2-005\nexport class R { buscar() { return this.prisma.cita.findMany(); } }',
    };
    const bueno = {
      ...malo,
      texto:
        '// Feature M2-005\nexport class R { buscar(clinicaId: string) { return this.prisma.cita.findMany({ where: { clinicaId } }); } }',
    };
    expect(repositoriosSinClinica([malo])).toEqual([malo.ruta]);
    expect(repositoriosSinClinica([bueno])).toEqual([]);
  });

  it('el verificador de pruebas del filtro por clinicaId existe y se activa con VERIFICAR_FILTRO_CLINICA', () => {
    const prisma = leerFuentes('src').find((f) => f.ruta.endsWith('prisma.service.ts'));
    expect(prisma?.texto).toContain('VERIFICAR_FILTRO_CLINICA');
    expect(prisma?.texto).toContain('crearVerificadorFiltroClinica');
  });
});
