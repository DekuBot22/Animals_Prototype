// Feature BASE
// Feature M1-001
// Feature M1-002
// Feature M1-003
// Feature M1-004
// Feature M1-005
// Feature M1-006
// Feature M1-007
// Feature M1-008
// Feature M1-009
// Feature M1-010
// Feature M1-011
// Feature M1-012
// Feature M1-013
// Feature M1-014
// Feature M1-015
// Regla 8 (cada archivo empieza con la marca de feature) y aislamiento por clínica.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerFuentes, RAIZ, sinComentarios } from '../support/fuentes';

const MARCA = /^\/\/ Feature (BASE|M\d-\d{3})(\s|$)/;
const carpetas = ['src', 'test', 'scripts'];
const archivos = carpetas.flatMap((c) => leerFuentes(c, ['.ts', '.mjs']));

/** Archivos que nacieron en M1-009 (registrar atención clínica): llevan solo su marca. */
const DE_M1_009 =
  /atencion|examen-fisico|linea-servicio-insumo|lineas-ejemplo|extensiones-finalizacion|finalizar-atencion|reglas-base-finalizacion|contexto-finalizacion|sede-activa|reloj|no-es-autor|cita-ya-tiene/;

/**
 * Archivos que nacieron en M1-010 (registrar servicios e insumos aplicados): llevan solo su marca.
 * Sus nombres también coinciden con los patrones de M1-002 (`servicio`) y M1-008 (`/clinica/`): esas
 * reglas los excluyen con este patrón.
 */
const DE_M1_010 =
  /servicios-e-insumos|vacuna-aplicada|vacunas-aplicadas|vacunas-memoria|insumo-aplicado|dosis-del-esquema|linea-no-encontrada|lote-no-valido|dosis-requerida|dosis-no-corresponde|proxima-dosis-invalida/;

/** Archivos que nacieron en M1-011 (emitir receta): llevan solo su marca. Sus nombres coinciden con patrones de M1-008 y M1-009. */
const DE_M1_011 = /receta/;

/** Archivos que nacieron en M1-012 (firmar consentimiento informado): llevan solo su marca. */
const DE_M1_012 = /consentimiento|firma-png|firma-ejemplo|firma-invalida/;

/** Archivos que nacieron en M1-013 (consultar historia clínica): llevan solo su marca. */
const DE_M1_013 = /historia-clinica/;

/** Archivos que nacieron en M1-014 (agregar adenda): llevan solo su marca. Coinciden con `/clinica/` de M1-008. */
const DE_M1_014 = /adenda/;

/** Archivos que nacieron en M1-015 (consultar carnet de vacunación): llevan solo su marca. */
const DE_M1_015 = /carnet/;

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

/** Archivos que nacieron en M1-007 (consultar catálogo de servicios, servicio S-M1-02): solo su marca. */
const DE_M1_007 =
  /consultar-catalogo-de-servicios|catalogo-servicios\.dto|servicio-vista-consulta|s-m1-02/;

const DE_M1_001 =
  /\/catalogos\/|catalogos\.module|catalogos-memoria|app-catalogos|esquema-ejemplo|especie-(no-encontrada|duplicada)\.error|raza-(no-encontrada|duplicada)\.error|dosis-duplicada\.error|generador-id|usuario-actual\.decorator|configurar-especies-y-esquemas-de-vacunas/;

describe('M1-001 · especies y esquemas de vacunas', () => {
  it('los archivos de la feature llevan "Feature M1-001" (primera línea)', () => {
    const deM1001 = archivos.filter(
      (f) =>
        DE_M1_001.test(f.ruta) &&
        !DE_M1_002.test(f.ruta) &&
        !DE_M1_007.test(f.ruta) &&
        !DE_M1_009.test(f.ruta) &&
        !DE_M1_011.test(f.ruta),
    );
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
  const deM1002 = archivos.filter(
    (f) =>
      DE_M1_002.test(f.ruta) &&
      !DE_M1_007.test(f.ruta) &&
      !DE_M1_009.test(f.ruta) &&
      !DE_M1_011.test(f.ruta) &&
      !DE_M1_010.test(f.ruta) &&
      !DE_M1_011.test(f.ruta),
  );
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

/** Archivos que nacieron en M1-005 (fallecimiento, extensión de M1-004): llevan solo su marca. */
const DE_M1_005 = /fallecimiento|mascota-inactivada|mascota-eventos/;

/** Archivos que nacieron en M1-006 (consultar paciente y tutor, servicio S-M1-01): solo su marca. */
const DE_M1_006 = /paciente|s-m1-01/;

describe('M1-003 · gestionar tutores', () => {
  const deM1003 = archivos.filter(
    (f) =>
      DE_M1_003.test(f.ruta) &&
      !DE_M1_004.test(f.ruta) &&
      !DE_M1_005.test(f.ruta) &&
      !DE_M1_006.test(f.ruta),
  );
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
  const deM1004 = archivos.filter(
    (f) => DE_M1_004.test(f.ruta) && !DE_M1_005.test(f.ruta) && !DE_M1_006.test(f.ruta),
  );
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

describe('M1-005 · registrar fallecimiento', () => {
  const deM1005 = archivos.filter((f) => DE_M1_005.test(f.ruta) && !DE_M1_006.test(f.ruta));
  const src = deM1005.filter((f) => f.ruta.startsWith('src/'));
  const servicio = src.find((f) => f.ruta.endsWith('registrar-fallecimiento.service.ts'))!;
  const controller = src.find((f) => f.ruta.endsWith('registrar-fallecimiento.controller.ts'))!;
  const rutaMigracion = join(
    RAIZ,
    'prisma/migrations/20261201000500_registrar_fallecimiento/migration.sql',
  );
  const sinLineasDeComentario = (sql: string) =>
    sql
      .split('\n')
      .filter((linea) => !linea.trimStart().startsWith('--'))
      .join('\n')
      .replace(/"/g, '')
      .replace(/\s+/g, ' ');

  it('los archivos de la feature llevan "Feature M1-005" (primera línea)', () => {
    expect(deM1005.length).toBeGreaterThan(9);
    const sinMarca = deM1005
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-005')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos de M1-004 y de la base que la feature tocó llevan también "Feature M1-005" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/domain/model/registro/mascota.ts',
      'src/domain/ports/in/registro/gestionar-mascotas.use-case.ts',
      'src/application/services/registro/gestionar-mascotas.service.ts',
      'src/infrastructure/adapters/in/http/registro/mascotas.dto.ts',
      'src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository.ts',
      'src/infrastructure/config/registro.module.ts',
      'test/unit/registro/mascotas-infraestructura.spec.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 8).includes('// Feature M1-005');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 8)).toContain('// Feature M1-005');
  });

  it('BR-001 no hay «deshacer»: nada de src/ devuelve una mascota a ACTIVA después de crearla', () => {
    const reactivan = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /estado:\s*'ACTIVA'/.test(codigo) &&
          !f.ruta.endsWith('prisma-mascota.repository.ts') && // `estado: 'ACTIVA'` del conteo de activas
          !f.ruta.endsWith('mascota.ts') // el alta (`crear`)
        );
      })
      .map((f) => f.ruta);
    expect(reactivan).toEqual([]);
    const dominio = sinComentarios(
      readFileSync(join(RAIZ, 'src/domain/model/registro/mascota.ts'), 'utf8'),
    );
    expect(dominio.match(/estado: 'ACTIVA'/g)).toHaveLength(1);
    expect(dominio.match(/estado: 'FALLECIDA'/g)).toHaveLength(1);
    expect(sinComentarios(controller.texto)).not.toMatch(/@(Delete|Put|Patch)\(/);
  });

  it('NFR-001: el aviso se escribe dentro de la transacción, después de guardar y solo si la mascota seguía activa', () => {
    const codigo = sinComentarios(servicio.texto);
    const i = (texto: string) => codigo.indexOf(texto);
    expect(i('this.transaccion.ejecutar')).toBeGreaterThan(-1);
    expect(i('this.transaccion.ejecutar')).toBeLessThan(i('actual.exigirActiva()'));
    expect(i('actual.exigirActiva()')).toBeLessThan(i('actual.registrarFallecimiento('));
    expect(i('actual.registrarFallecimiento(')).toBeLessThan(i('this.mascotas.guardar('));
    expect(i('this.mascotas.guardar(')).toBeLessThan(i('this.eventos.mascotaInactivada('));
    // El aviso va dentro del callback: la transacción se cierra después de él.
    expect(i('this.eventos.mascotaInactivada(')).toBeLessThan(i('});\n\n    const guardada'));
    expect(codigo.match(/this\.eventos\.mascotaInactivada\(/g)).toHaveLength(1);
  });

  it('el controller solo deja a RECEPCIONISTA y VETERINARIO y no recibe la clínica ni el responsable del cliente', () => {
    const codigo = sinComentarios(controller.texto);
    expect(codigo).toMatch(/@Roles\('RECEPCIONISTA', 'VETERINARIO'\)/);
    expect(codigo).not.toMatch(/ADMIN_CLINICA|clinicaId|usuarioId/);
    expect(codigo.match(/@Post\(/g)).toHaveLength(1);
    const textoDto = sinComentarios(
      src.find((f) => f.ruta.endsWith('fallecimiento.dto.ts'))!.texto,
    );
    // Solo el cuerpo de la petición (la respuesta sí lleva `estado`).
    const dto = textoDto.slice(
      textoDto.indexOf('class RegistrarFallecimientoDto'),
      textoDto.indexOf('class FallecimientoRegistradoDto'),
    );
    expect(dto).toContain('fecha');
    expect(dto).not.toMatch(/clinicaId|registradoPor|estado/);
  });

  it('el acceso a datos no se ensanchó: sigue habiendo un solo updateMany, con clínica y versión en el where', () => {
    const repo = sinComentarios(
      readFileSync(
        join(
          RAIZ,
          'src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository.ts',
        ),
        'utf8',
      ),
    );
    expect(repo.match(/updateMany\(/g)).toHaveLength(1);
    expect(repo).toMatch(
      /where: \{ id: mascota\.id, clinicaId: mascota\.clinicaId, version: mascota\.version \}/,
    );
    expect(repo).not.toMatch(/\$executeRaw|\$queryRaw/);
  });

  it('nada de la feature escribe en logs ni en consola', () => {
    const escriben = src
      .filter((f) => /Logger|console\.|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(escriben).toEqual([]);
  });

  it('T003: MASCOTA_INACTIVADA está declarado en la configuración del módulo con su routing key', () => {
    const config = readFileSync(join(RAIZ, 'src/infrastructure/config/modulo.config.ts'), 'utf8');
    expect(config).toContain(
      "{ tipoEvento: 'MASCOTA_INACTIVADA', routingKey: 'pacientes.mascota.inactivada' }",
    );
  });

  it('la migración no crea tablas: agrega el instante del registro y los CHECK, sin borrado en cascada', () => {
    const m = sinLineasDeComentario(readFileSync(rutaMigracion, 'utf8'));
    expect(m).not.toMatch(/CREATE TABLE/);
    expect(m).toContain(
      'ALTER TABLE mascota ADD COLUMN fallecimiento_registrado_en TIMESTAMPTZ(6)',
    );
    expect(m).toContain('fallecimiento_registrado_en IS NULL');
    expect(m).toMatch(/fecha_fallecimiento >= fecha_nacimiento/);
    expect(m).toMatch(/char_length\(causa_fallecimiento\) <= 500/);
    expect(m).not.toMatch(/ON DELETE CASCADE/);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema).toMatch(
      /fallecimientoRegistradoEn\s+DateTime\?\s+@map\("fallecimiento_registrado_en"\) @db\.Timestamptz\(6\)/,
    );
  });
});

describe('M1-006 · consultar paciente y tutor (S-M1-01)', () => {
  const deM1006 = archivos.filter((f) => DE_M1_006.test(f.ruta));
  const src = deM1006.filter((f) => f.ruta.startsWith('src/'));
  const repo = src.find((f) => f.ruta.endsWith('prisma-paciente-busqueda.repository.ts'))!;
  const servicio = src.find((f) => f.ruta.endsWith('consultar-paciente-y-tutor.service.ts'))!;
  const controller = src.find((f) => f.ruta.endsWith('consultar-paciente-y-tutor.controller.ts'))!;
  const normalizar = (texto: string) => texto.replace(/"/g, '').replace(/\s+/g, ' ');
  const rutaMigracion = join(
    RAIZ,
    'prisma/migrations/20261201000600_consultar_paciente_y_tutor/migration.sql',
  );

  it('los archivos de la feature llevan "Feature M1-006" (primera línea) y no chocan con las reglas de otras features', () => {
    expect(deM1006.length).toBeGreaterThan(10);
    const sinMarca = deM1006
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-006')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-006" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/registro.module.ts',
      'test/support/app-registro.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 8).includes('// Feature M1-006');
    });
    expect(sinMarca).toEqual([]);
    expect(readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8').split(/\r?\n/, 8)).toContain(
      '// Feature M1-006',
    );
  });

  it('FR-004/solo lectura: ningún código de la feature escribe (create, update, delete, upsert, executeRaw, outbox ni transacción)', () => {
    for (const f of src) {
      expect({
        ruta: f.ruta,
        escribe:
          /\.(create\w*|update\w*|upsert|delete\w*)\(|\$executeRaw|OUTBOX|outbox|TransaccionPort/.test(
            sinComentarios(f.texto),
          ),
      }).toEqual({
        ruta: f.ruta,
        escribe: false,
      });
    }
    const controllerCodigo = sinComentarios(controller.texto);
    expect(controllerCodigo).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect((controllerCodigo.match(/@Get\(/g) ?? []).length).toBe(3);
  });

  it('el acceso a datos de la búsqueda filtra por clinica_id en la mascota y en cada tabla unida, y solo usa SQL crudo parametrizado', () => {
    const codigo = normalizar(sinComentarios(repo.texto));
    expect(codigo).not.toMatch(/\$queryRawUnsafe|\$executeRawUnsafe/);
    for (const unida of [
      'JOIN tutor t ON t.id = m.tutor_id AND t.clinica_id = m.clinica_id',
      'JOIN especie e ON e.id = m.especie_id AND e.clinica_id = m.clinica_id',
      'LEFT JOIN raza r ON r.id = m.raza_id AND r.clinica_id = m.clinica_id',
    ]) {
      expect(codigo).toContain(unida);
    }
    const consultas = codigo.match(/FROM mascota m[\s\S]*?(?=`)/g) ?? [];
    expect(consultas).toHaveLength(2);
    for (const c of consultas) expect(c).toMatch(/WHERE m\.clinica_id = \$\{clinicaId\}::uuid/);
  });

  it('NFR-001: la expresión de búsqueda de la mascota es idéntica en el código y en el índice de la migración', () => {
    const migracion = normalizar(
      readFileSync(rutaMigracion, 'utf8')
        .split('\n')
        .filter((l) => !l.trimStart().startsWith('--'))
        .join('\n'),
    );
    const enIndice =
      /lower\(f_sin_tildes\(nombre \|\| ' ' \|\| numero_historia \|\| ' ' \|\| coalesce\(microchip, ''\)\)\)/.exec(
        migracion,
      )?.[0];
    expect(enIndice).toBeDefined();
    const enCodigo = normalizar(sinComentarios(repo.texto)).replace(/\bm\./g, '');
    expect(enCodigo).toContain(enIndice!);
    expect(migracion).toMatch(
      /CREATE INDEX idx_mascota_busqueda_trgm ON mascota USING GIN \(.*gin_trgm_ops\)/,
    );
    expect(migracion).not.toMatch(/CREATE TABLE|ON DELETE CASCADE/);
  });

  it('T004: el caso de uso no crea errores nuevos: reutiliza los de M1-003 y M1-004', () => {
    const codigo = sinComentarios(servicio.texto);
    for (const e of [
      'BusquedaMuyCortaError',
      'MascotaNoEncontradaError',
      'TutorNoEncontradoError',
    ]) {
      expect(codigo).toContain(e);
    }
    expect(src.filter((f) => /\.error\.ts$/.test(f.ruta))).toEqual([]);
  });

  it('T012: el contrato se prueba contra docs/contratos-integracion.md de la raíz y se llama *.spec.ts (si no, Jest no la corre)', () => {
    const contrato = archivos.find((f) => f.ruta === 'test/contract/s-m1-01.contract.spec.ts');
    expect(contrato).toBeDefined();
    expect(contrato!.texto).toContain("'docs', 'contratos-integracion.md'");
  });
});

describe('M1-007 · consultar catálogo de servicios (S-M1-02)', () => {
  const deM1007 = archivos.filter((f) => DE_M1_007.test(f.ruta));
  const src = deM1007.filter((f) => f.ruta.startsWith('src/'));
  const servicio = src.find((f) => f.ruta.endsWith('consultar-catalogo-de-servicios.service.ts'))!;
  const controller = src.find((f) =>
    f.ruta.endsWith('consultar-catalogo-de-servicios.controller.ts'),
  )!;
  const repo = leerFuentes('src').find((f) =>
    f.ruta.endsWith('persistence/catalogos/prisma-servicio.repository.ts'),
  )!;

  it('los archivos de la feature llevan "Feature M1-007" (primera línea)', () => {
    expect(deM1007.length).toBeGreaterThanOrEqual(7);
    const sinMarca = deM1007
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-007')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-007" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/catalogos.module.ts',
      'src/domain/ports/out/catalogos/servicio.repository.port.ts',
      'src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository.ts',
      'test/support/servicios-memoria.ts',
      'test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 10).includes('// Feature M1-007');
    });
    expect(sinMarca).toEqual([]);
  });

  it('solo lectura: ningún código nuevo escribe (create, update, delete, upsert, SQL crudo, outbox ni transacción)', () => {
    for (const f of src) {
      expect({
        ruta: f.ruta,
        escribe:
          /\.(create\w*|update\w*|upsert|delete\w*)\(|\$executeRaw|\$queryRaw|OUTBOX|outbox|TransaccionPort/.test(
            sinComentarios(f.texto),
          ),
      }).toEqual({ ruta: f.ruta, escribe: false });
    }
    const codigo = sinComentarios(controller.texto);
    expect(codigo).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect((codigo.match(/@Get\(/g) ?? []).length).toBe(2);
    expect(codigo).toMatch(/@Controller\('api\/servicios'\)/);
  });

  it('FR-001: la consulta del catálogo filtra por clínica y solo trae servicios activos y no archivados', () => {
    const metodo = /async listarActivos\([\s\S]*?\n {2}\}\n/.exec(sinComentarios(repo.texto))?.[0];
    expect(metodo).toBeDefined();
    expect(metodo).toMatch(/clinicaId,/);
    expect(metodo).toMatch(/activo: true/);
    expect(metodo).toMatch(/archivadoEn: null/);
    expect(metodo).not.toMatch(/\$queryRaw|\$executeRaw/);
  });

  it('T004: el caso de uso reutiliza SERVICIO_NO_ENCONTRADO y no crea errores nuevos', () => {
    expect(sinComentarios(servicio.texto)).toContain('ServicioNoEncontradoError');
    expect(src.filter((f) => /\.error\.ts$/.test(f.ruta))).toEqual([]);
  });

  it('no crea pantalla ni cambia menús o roles del frontend (la feature es un servicio para otros módulos)', () => {
    const tocan = leerFuentes('frontend/src', ['.ts', '.tsx']).filter((f) =>
      /catalogo-de-servicios/i.test(f.ruta),
    );
    expect(tocan).toEqual([]);
  });

  it('el contrato se prueba contra docs/contratos-integracion.md de la raíz y se llama *.spec.ts (si no, Jest no la corre)', () => {
    const contrato = archivos.find((f) => f.ruta === 'test/contract/s-m1-02.contract.spec.ts');
    expect(contrato).toBeDefined();
    expect(contrato!.texto).toContain("'docs', 'contratos-integracion.md'");
  });
});

/** Archivos que nacieron en M1-008 (consultar productos y existencias de M4, servicio S-M4-01): solo su marca. */
const DE_M1_008 =
  /producto-disponible|consulta-de-productos|producto-no-encontrado|farmacia|productos-farmacia|consultar-productos-y-existencias-m4|clinica\.module|app-clinica|s-m4-01|\/clinica\//;

describe('M1-008 · consultar productos y existencias de M4 (S-M4-01)', () => {
  const deM1008 = archivos.filter(
    (f) =>
      DE_M1_008.test(f.ruta) &&
      !DE_M1_009.test(f.ruta) &&
      !DE_M1_011.test(f.ruta) &&
      !DE_M1_010.test(f.ruta) &&
      !DE_M1_011.test(f.ruta) &&
      !DE_M1_012.test(f.ruta) &&
      !DE_M1_013.test(f.ruta) &&
      !DE_M1_014.test(f.ruta) &&
      !DE_M1_015.test(f.ruta),
  );
  const src = deM1008.filter((f) => f.ruta.startsWith('src/'));
  // `clinica.module.ts` también cablea la atención clínica (M1-009): el acceso a datos de allí es de M1-009.
  const srcSinModulo = src.filter((f) => !f.ruta.endsWith('config/clinica.module.ts'));
  const controller = src.find((f) =>
    f.ruta.endsWith('consultar-productos-y-existencias-m4.controller.ts'),
  )!;
  const cliente = src.find((f) => f.ruta.endsWith('farmacia-http.client.ts'))!;

  it('los archivos de la feature llevan "Feature M1-008" (primera línea)', () => {
    expect(deM1008.length).toBeGreaterThanOrEqual(14);
    const sinMarca = deM1008
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-008')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-008" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/app.module.ts',
      'src/infrastructure/adapters/out/http/cliente-http-base.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 12).includes('// Feature M1-008');
    });
    expect(sinMarca).toEqual([]);
  });

  it('T019: M1 no guarda copia del catálogo de M4: sin tablas ni migración ni Prisma ni SQL ni caché en la feature', () => {
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema).not.toMatch(/model\s+(Producto|Lote|Existencia|Inventario)\w*/i);
    const migraciones = readFileSync(join(RAIZ, 'prisma/migrations/migration_lock.toml'), 'utf8');
    expect(migraciones).toBeDefined();
    for (const f of srcSinModulo) {
      expect({
        ruta: f.ruta,
        guarda:
          /prisma|\$queryRaw|\$executeRaw|outbox|TransaccionPort|CacheModule|CACHE_MANAGER|new Map\(|localStorage/i.test(
            sinComentarios(f.texto),
          ),
      }).toEqual({ ruta: f.ruta, guarda: false });
    }
  });

  it('solo lectura y solo para el veterinario: 2 GET con @Roles(VETERINARIO) y @RequiereSede, en api/farmacia/productos', () => {
    const codigo = sinComentarios(controller.texto);
    expect(codigo).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect((codigo.match(/@Get\(/g) ?? []).length).toBe(2);
    expect((codigo.match(/@Roles\('VETERINARIO'\)/g) ?? []).length).toBe(2);
    expect((codigo.match(/@RequiereSede\(\)/g) ?? []).length).toBe(2);
    expect(codigo).toMatch(/@Controller\('api\/farmacia\/productos'\)/);
  });

  it('un único traductor de S-M4-01: solo el adaptador pide el cliente de FARMACIA a la fábrica, y el controller no usa adaptadores de salida', () => {
    const quienPide = leerFuentes('src')
      .filter((f) => /para\('FARMACIA'\)/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(quienPide).toEqual(['src/infrastructure/config/clinica.module.ts']);
    expect(sinComentarios(cliente.texto)).toContain('PRODUCTO_NO_ENCONTRADO');
    expect(sinComentarios(controller.texto)).not.toMatch(/farmacia-http|FabricaClientesHttp/);
  });

  it('FR-004: ni el cliente ni el dominio sustituyen un dato que falta por un valor supuesto (sin `??` ni `|| valor` sobre la respuesta de M4)', () => {
    const modelo = src.find((f) => f.ruta.endsWith('model/clinica/producto-disponible.ts'))!;
    for (const f of [modelo, cliente]) {
      expect({
        ruta: f.ruta,
        supone: /\?\?|\|\|\s*(['"`\d[{]|null\b|undefined\b)/.test(sinComentarios(f.texto)),
      }).toEqual({
        ruta: f.ruta,
        supone: false,
      });
    }
  });

  it('el importe no usa coma flotante en la feature (texto decimal)', () => {
    const modelo = src.find((f) => f.ruta.endsWith('model/clinica/producto-disponible.ts'))!;
    expect(sinComentarios(modelo.texto)).not.toMatch(/parseFloat|Number\(|: number\b[^;]*precio/i);
  });

  it('no crea pantalla ni cambia menús o roles del frontend (la feature es un servicio para M1-010 y M1-011)', () => {
    const tocan = leerFuentes('frontend/src', ['.ts', '.tsx']).filter((f) =>
      /farmacia|productos|existencias/i.test(f.ruta),
    );
    expect(tocan).toEqual([]);
  });

  it('el contrato se prueba contra docs/contratos-integracion.md de la raíz y se llama *.spec.ts (si no, Jest no la corre)', () => {
    const contrato = archivos.find(
      (f) => f.ruta === 'test/contract/s-m4-01.client.contract.spec.ts',
    );
    expect(contrato).toBeDefined();
    const lector = archivos.find((f) => f.ruta === 'test/support/contrato-s-m4-01.ts');
    expect(lector?.texto).toContain("'docs', 'contratos-integracion.md'");
    expect(contrato!.texto).toContain('RUTA_CONTRATO_RAIZ');
  });
});

describe('M1-009 · registrar atención clínica', () => {
  const deM1009 = archivos.filter(
    (f) => DE_M1_009.test(f.ruta) && !DE_M1_011.test(f.ruta) && !DE_M1_012.test(f.ruta),
  );
  const src = deM1009.filter((f) => f.ruta.startsWith('src/'));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);
  const REPO = 'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion.repository.ts';

  it('los archivos de la feature llevan "Feature M1-009" (primera línea)', () => {
    expect(deM1009.length).toBeGreaterThanOrEqual(30);
    const sinMarca = deM1009
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-009')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-009" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/domain/model/registro/mascota.ts',
      'src/infrastructure/config/clinica.module.ts',
      'test/support/app-clinica.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 12).includes('// Feature M1-009');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 14).join('\n')).toContain('// Feature M1-009');
  });

  it('el acceso a datos de la atención escribe con control de versión y solo sobre borradores, y toda consulta filtra por clinicaId', () => {
    const c = codigo(REPO);
    expect(c).toMatch(/updateMany/);
    expect(c).toMatch(/estado:\s*'BORRADOR'/);
    expect(c).toMatch(/version:\s*atencion\.version/);
    const where = [...c.matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]);
    expect(where.length).toBeGreaterThan(3);
    for (const w of where) expect(w).toMatch(/clinicaId/);
    expect(c).not.toMatch(/\.delete\(|\.update\(/);
    for (const ruta of [
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-servicio.repository.ts',
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-insumo.repository.ts',
    ]) {
      for (const w of [...codigo(ruta).matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]))
        expect(w).toMatch(/clinicaId/);
    }
  });

  it('el modelo es inmutable: campos readonly y ningún método fuera del constructor asigna a `this`', () => {
    for (const ruta of [
      'src/domain/model/clinica/atencion.ts',
      'src/domain/model/clinica/examen-fisico.ts',
      'src/domain/model/clinica/linea-servicio-insumo.ts',
    ]) {
      const c = codigo(ruta).replace(/constructor\([^)]*\)\s*\{[\s\S]*?\n {2}\}/g, '');
      expect({ ruta, muta: /\bthis\.\w+\s*=[^=]/.test(c) }).toEqual({ ruta, muta: false });
      expect(codigo(ruta)).toMatch(/readonly/);
    }
  });

  it('la finalización corre en UNA transacción y el aviso va por el outbox (nada de RabbitMQ directo ni logs en la feature)', () => {
    const reg = codigo('src/application/services/clinica/registrar-atencion-clinica.service.ts');
    expect(reg).toMatch(/transaccion\.ejecutar/);
    for (const f of src) {
      expect({ ruta: f.ruta, logs: /console\.|Logger/.test(sinComentarios(f.texto)) }).toEqual({
        ruta: f.ruta,
        logs: false,
      });
      expect({
        ruta: f.ruta,
        amqp: /amqplib|ClientProxy|publish\(/.test(sinComentarios(f.texto)),
      }).toEqual({
        ruta: f.ruta,
        amqp: false,
      });
    }
    expect(
      codigo('src/infrastructure/adapters/out/messaging/atencion-eventos.outbox.ts'),
    ).toContain('outbox.agregar');
  });

  it('el orden de la finalización: reglas antes de congelar el precio y efectos después, con el estado exigido en BORRADOR', () => {
    const c = codigo('src/application/services/clinica/finalizar-atencion.service.ts');
    const iReglas = c.search(/verificar\(/);
    const iPrecio = c.search(/await this\.congelarPrecios\(/);
    const iFinaliza = c.search(/\.finalizar\(/);
    const iEfectos = c.search(/aplicar\(/);
    expect(iReglas).toBeGreaterThan(-1);
    expect(iReglas).toBeLessThan(iPrecio);
    expect(iPrecio).toBeLessThan(iFinaliza);
    expect(iFinaliza).toBeLessThan(iEfectos);
  });

  it('regla 9: M1-009 no importa nada de M1-010, M1-011 ni M1-012 (las extensiones se enchufan por el puerto)', () => {
    for (const f of src) {
      expect({
        ruta: f.ruta,
        importa:
          /from\s+['"][^'"]*(vacuna|receta|hospitaliz|consentimiento|insumos-aplicados)[^'"]*['"]/i.test(
            f.texto,
          ),
      }).toEqual({ ruta: f.ruta, importa: false });
    }
    const registro = codigo(
      'src/infrastructure/adapters/out/clinica/extensiones-finalizacion-atencion.registro.ts',
    );
    expect(registro).not.toMatch(/Prisma|Servicio|Vacuna|Receta/);
  });

  it('el evento está declarado en la configuración del módulo y la migración crea las tres tablas con clinica_id y sus CHECK', () => {
    const modulo = codigo('src/infrastructure/config/modulo.config.ts');
    expect(modulo).toContain('ATENCION_FINALIZADA');
    expect(modulo).toContain('pacientes.atencion.finalizada');
    const sql = readFileSync(
      join(RAIZ, 'prisma/migrations/20261201000900_registrar_atencion_clinica/migration.sql'),
      'utf8',
    );
    for (const t of ['atencion', 'atencion_servicio', 'atencion_insumo'])
      expect(sql).toMatch(new RegExp(`CREATE TABLE "${t}"\\s*\\(`));
    expect(sql).toMatch(/uq_atencion_clinica_cita/);
    expect(sql).toMatch(/CHECK/);
    expect(sql.match(/"clinica_id"\s+UUID NOT NULL/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('los endpoints son los 6 de la spec y solo el veterinario escribe', () => {
    const c = codigo(
      'src/infrastructure/adapters/in/http/clinica/registrar-atencion-clinica.controller.ts',
    );
    expect(c).toMatch(/@Controller\('api\/atenciones'\)/);
    expect((c.match(/@(Get|Post|Put|Delete)\(/g) ?? []).length).toBe(6);
    expect((c.match(/@Roles\('VETERINARIO'\)/g) ?? []).length).toBe(5);
    expect(c).toMatch(/@Roles\('VETERINARIO', 'ADMIN_CLINICA'\)/);
  });

  it('el contrato se prueba contra docs/contratos-integracion.md de la raíz y se llama *.spec.ts (si no, Jest no la corre)', () => {
    const contrato = leer('test/contract/atencion-finalizada.publicacion.spec.ts');
    expect(contrato).toBeDefined();
    expect(leer('test/support/contrato-atencion-finalizada.ts').texto).toContain(
      "'docs', 'contratos-integracion.md'",
    );
    expect(contrato.texto).toContain('RUTA_COPIA_M1_009');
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

describe('M1-010 · registrar servicios e insumos aplicados', () => {
  const deM1010 = archivos.filter((f) => DE_M1_010.test(f.ruta));
  const src = deM1010.filter((f) => f.ruta.startsWith('src/'));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);

  it('los archivos de la feature llevan "Feature M1-010" (primera línea)', () => {
    expect(deM1010.length).toBeGreaterThanOrEqual(20);
    const sinMarca = deM1010
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-010')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-010" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/domain/ports/out/clinica/atencion-servicio.repository.port.ts',
      'src/domain/ports/out/clinica/atencion-insumo.repository.port.ts',
      'src/domain/ports/out/clinica/atencion.repository.port.ts',
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion.repository.ts',
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-servicio.repository.ts',
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-insumo.repository.ts',
      'src/application/services/clinica/finalizar-atencion.service.ts',
      'src/infrastructure/config/clinica.module.ts',
      'test/support/app-clinica.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 14).includes('// Feature M1-010');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 16).join('\n')).toContain('// Feature M1-010');
  });

  it('el borrado de líneas y el bloqueo de fila solo actúan sobre borradores de la clínica, y todo where filtra por clinicaId', () => {
    for (const ruta of [
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-servicio.repository.ts',
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-insumo.repository.ts',
    ]) {
      const c = codigo(ruta);
      expect(c).toMatch(/deleteMany/);
      expect(c).toMatch(/estado:\s*'BORRADOR'/);
    }
    const atencion = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-atencion.repository.ts',
    );
    expect(atencion).toMatch(/version:\s*\{\s*increment:\s*0\s*\}/);
    for (const f of src.filter((a) => /persistence/.test(a.ruta)))
      for (const w of [...sinComentarios(f.texto).matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]))
        expect(w).toMatch(/clinicaId/);
  });

  it('la vacuna aplicada solo se agrega (sin update ni delete) y la finalización bloquea el borrador antes de leer las líneas', () => {
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository.ts',
    );
    expect(repo).not.toMatch(/\.delete\(|\.deleteMany\(|\.update\(|\.updateMany\(/);
    const fin = codigo('src/application/services/clinica/finalizar-atencion.service.ts');
    const iBloqueo = fin.search(/bloquearBorrador\(/);
    expect(iBloqueo).toBeGreaterThan(-1);
    expect(iBloqueo).toBeLessThan(fin.search(/listarPorAtencion\(/));
  });

  it('el aviso va por el outbox (nada de RabbitMQ directo ni logs) y se registra en el registro de M1-009 sin editarlo', () => {
    for (const f of src) {
      expect({ ruta: f.ruta, logs: /console\.|Logger/.test(sinComentarios(f.texto)) }).toEqual({
        ruta: f.ruta,
        logs: false,
      });
      expect({
        ruta: f.ruta,
        amqp: /amqplib|ClientProxy|publish\(/.test(sinComentarios(f.texto)),
      }).toEqual({ ruta: f.ruta, amqp: false });
    }
    expect(
      codigo('src/infrastructure/adapters/out/messaging/vacuna-aplicada-eventos.outbox.ts'),
    ).toContain('outbox.agregar');
    const registro = codigo(
      'src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos.ts',
    );
    expect(registro).toMatch(/onModuleInit/);
    expect(registro).toMatch(/registrarEfecto\(/);
  });

  it('la migración crea vacuna_aplicada con clinica_id, el índice único por línea y los CHECK de lote y dosis', () => {
    const sql = readFileSync(
      join(
        RAIZ,
        'prisma/migrations/20261201001000_registrar_servicios_e_insumos_aplicados/migration.sql',
      ),
      'utf8',
    );
    expect(sql).toMatch(/CREATE TABLE "vacuna_aplicada"\s*\(/);
    expect(sql).toMatch(/"clinica_id"\s+UUID NOT NULL/);
    expect(sql).toMatch(/uq_vacuna_aplicada_clinica_insumo_linea/);
    expect(sql).toMatch(/vacuna_aplicada_lote_chk/);
    expect(sql).toMatch(/vacuna_aplicada_dosis_chk/);
    expect(codigo('src/infrastructure/config/modulo.config.ts')).toContain(
      'pacientes.vacuna.aplicada',
    );
  });

  it('los endpoints son los 4 de la spec y solo el veterinario escribe', () => {
    const c = codigo(
      'src/infrastructure/adapters/in/http/clinica/registrar-servicios-e-insumos-aplicados.controller.ts',
    );
    expect((c.match(/@(Get|Post|Put|Delete)\(/g) ?? []).length).toBe(4);
    expect((c.match(/@Roles\('VETERINARIO'\)/g) ?? []).length).toBe(4);
  });

  it('el contrato se prueba contra docs/contratos-integracion.md de la raíz y se llama *.spec.ts', () => {
    const contrato = leer('test/contract/vacuna-aplicada.publicacion.spec.ts');
    expect(contrato).toBeDefined();
    expect(leer('test/support/contrato-vacuna-aplicada.ts').texto).toContain(
      "'docs', 'contratos-integracion.md'",
    );
    expect(contrato.texto).toContain('RUTA_COPIA_M1_010');
  });
});

describe('M1-011 · emitir receta', () => {
  const deM1011 = archivos.filter((f) => DE_M1_011.test(f.ruta));
  const src = deM1011.filter((f) => f.ruta.startsWith('src/'));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);

  it('los archivos de la feature llevan "Feature M1-011" (primera línea)', () => {
    expect(deM1011.length).toBeGreaterThanOrEqual(18);
    const sinMarca = deM1011
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-011')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-011" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/domain/ports/out/clinica/extensiones-finalizacion-atencion.port.ts',
      'src/infrastructure/adapters/out/clinica/extensiones-finalizacion-atencion.registro.ts',
      'src/application/services/clinica/registrar-atencion-clinica.service.ts',
      'src/infrastructure/config/clinica.module.ts',
      'test/support/app-atencion.ts',
      'test/support/atenciones-memoria.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 16).includes('// Feature M1-011');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 18).join('\n')).toContain('// Feature M1-011');
  });

  it('todo where de la persistencia filtra por clinicaId y la receta solo se cambia mientras es borrador', () => {
    for (const f of src.filter((a) => /persistence/.test(a.ruta)))
      for (const w of [...sinComentarios(f.texto).matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]))
        expect(w).toMatch(/clinicaId/);
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-receta.repository.ts',
    );
    expect(repo).toMatch(/estado:\s*'BORRADOR'/);
    expect(repo).toMatch(/updateMany/);
  });

  it('el aviso va por el outbox (nada de RabbitMQ directo ni logs) y se registra en el registro de M1-009 sin editarlo', () => {
    for (const f of src) {
      expect({ ruta: f.ruta, logs: /console\.|Logger/.test(sinComentarios(f.texto)) }).toEqual({
        ruta: f.ruta,
        logs: false,
      });
      expect({
        ruta: f.ruta,
        amqp: /amqplib|ClientProxy|publish\(/.test(sinComentarios(f.texto)),
      }).toEqual({ ruta: f.ruta, amqp: false });
    }
    expect(codigo('src/infrastructure/adapters/out/messaging/receta-eventos.outbox.ts')).toContain(
      'outbox.agregar',
    );
    const registro = codigo(
      'src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-receta.ts',
    );
    expect(registro).toMatch(/onModuleInit/);
    expect(registro).toMatch(/registrarRegla\(/);
    expect(registro).toMatch(/registrarEfecto\(/);
  });

  it('la migración crea receta y receta_item con clinica_id y el consecutivo sale del contador de la base', () => {
    const sql = readFileSync(
      join(RAIZ, 'prisma/migrations/20261201001100_emitir_receta/migration.sql'),
      'utf8',
    );
    expect(sql).toMatch(/CREATE TABLE "receta"\s*\(/);
    expect(sql).toMatch(/CREATE TABLE "receta_item"\s*\(/);
    expect(sql).toMatch(/"clinica_id"\s+UUID NOT NULL/);
    expect(codigo('src/infrastructure/config/modulo.config.ts')).toContain('RECETA_EMITIDA');
    expect(codigo('src/application/services/clinica/emitir-receta-al-finalizar.ts')).toMatch(
      /consecutivo/i,
    );
  });

  it('los endpoints son los 3 de la spec y solo el veterinario escribe', () => {
    const c = codigo('src/infrastructure/adapters/in/http/clinica/emitir-receta.controller.ts');
    expect((c.match(/@(Get|Post|Put|Delete)\(/g) ?? []).length).toBe(3);
    expect((c.match(/@Roles\('VETERINARIO'\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('el contrato se prueba contra docs/contratos-integracion.md de la raíz y se llama *.spec.ts', () => {
    const contrato = leer('test/contract/receta-emitida.publicacion.spec.ts');
    expect(contrato).toBeDefined();
    expect(leer('test/support/contrato-receta-emitida.ts').texto).toContain(
      "'docs', 'contratos-integracion.md'",
    );
    expect(contrato.texto).toContain('RUTA_COPIA_M1_011');
  });
});

describe('M1-012 · firmar consentimiento informado', () => {
  const deM1012 = archivos.filter((f) => DE_M1_012.test(f.ruta));
  const src = deM1012.filter((f) => f.ruta.startsWith('src/'));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);

  it('los archivos de la feature llevan "Feature M1-012" (primera línea)', () => {
    expect(deM1012.length).toBeGreaterThanOrEqual(18);
    const sinMarca = deM1012
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-012')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-012" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/clinica.module.ts',
      'src/infrastructure/config/aplicacion.ts',
      'test/support/app-atencion.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 18).includes('// Feature M1-012');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 20).join('\n')).toContain('// Feature M1-012');
  });

  it('M1-009 no importa nada del consentimiento: la regla se enchufa por el puerto de extensiones', () => {
    const registro = codigo(
      'src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-consentimiento.ts',
    );
    expect(registro).toMatch(/onModuleInit/);
    expect(registro).toMatch(/registrarRegla\(/);
    expect(registro).not.toMatch(/registrarEfecto\(/);
  });

  it('FR-003: ni el puerto ni el acceso a datos tienen operaciones de cambio o borrado del consentimiento', () => {
    const puerto = codigo('src/domain/ports/out/clinica/consentimiento.repository.port.ts');
    expect(puerto).not.toMatch(
      /\b(actualizar|modificar|guardar|eliminar|borrar|update|delete)\w*\(/i,
    );
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-consentimiento.repository.ts',
    );
    expect(repo).not.toMatch(/\.(update|updateMany|upsert|delete|deleteMany)\(/);
    const controlador = codigo(
      'src/infrastructure/adapters/in/http/clinica/firmar-consentimiento-informado.controller.ts',
    );
    expect(controlador).not.toMatch(/@(Put|Patch|Delete)\(/);
  });

  it('todo where de la persistencia filtra por clinicaId; sin logs ni RabbitMQ directo', () => {
    for (const f of src) {
      const c = sinComentarios(f.texto);
      if (/persistence/.test(f.ruta))
        for (const w of [...c.matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]))
          expect(w).toMatch(/clinicaId/);
      expect({ ruta: f.ruta, logs: /console\.|Logger/.test(c) }).toEqual({
        ruta: f.ruta,
        logs: false,
      });
      expect({ ruta: f.ruta, amqp: /amqplib|ClientProxy|publish\(/.test(c) }).toEqual({
        ruta: f.ruta,
        amqp: false,
      });
    }
  });

  it('la migración crea consentimiento con clinica_id, la firma PNG de hasta 200 KB y la cascada con el borrador', () => {
    const sql = readFileSync(
      join(RAIZ, 'prisma/migrations/20261201001200_firmar_consentimiento_informado/migration.sql'),
      'utf8',
    );
    expect(sql).toMatch(/CREATE TABLE "consentimiento"\s*\(/);
    expect(sql).toMatch(/"clinica_id"\s+UUID NOT NULL/);
    expect(sql).toMatch(/204800/);
    expect(sql).toMatch(/ON DELETE CASCADE/);
  });

  it('los endpoints son los 2 de la spec y solo el veterinario escribe', () => {
    const c = codigo(
      'src/infrastructure/adapters/in/http/clinica/firmar-consentimiento-informado.controller.ts',
    );
    expect((c.match(/@(Get|Post|Put|Patch|Delete)\(/g) ?? []).length).toBe(2);
    expect(c).toMatch(/@Post\([^)]*\)\s*@Roles\('VETERINARIO'\)/);
  });
});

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

describe('M1-013 · consultar historia clínica', () => {
  const deM1013 = archivos.filter((f) => DE_M1_013.test(f.ruta));
  const src = deM1013.filter((f) => f.ruta.startsWith('src/'));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);

  it('los archivos de la feature llevan "Feature M1-013" (primera línea)', () => {
    expect(deM1013.length).toBeGreaterThanOrEqual(9);
    const sinMarca = deM1013
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-013')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-013" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/clinica.module.ts',
      'test/support/app-atencion.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 18).includes('// Feature M1-013');
    });
    expect(sinMarca).toEqual([]);
  });

  it('FR-004: ni el puerto ni el acceso a datos ni el controlador escriben', () => {
    const puerto = codigo('src/domain/ports/out/clinica/historia-clinica.repository.port.ts');
    expect(puerto).not.toMatch(
      /\b(crear|agregar|guardar|actualizar|modificar|eliminar|borrar|update|delete|insert)\w*\(/i,
    );
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-historia-clinica.repository.ts',
    );
    expect(repo).not.toMatch(
      /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|\$executeRaw|\$queryRaw/,
    );
    const controlador = codigo(
      'src/infrastructure/adapters/in/http/clinica/consultar-historia-clinica.controller.ts',
    );
    expect(controlador).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect(controlador).toMatch(/@Roles\('VETERINARIO', 'ADMIN_CLINICA'\)/);
  });

  it('BR-001 y aislamiento: el acceso a datos filtra por clínica y por mascota, nunca por tutor', () => {
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-historia-clinica.repository.ts',
    );
    expect(repo).not.toMatch(/tutorId/);
    for (const f of src) {
      const c = sinComentarios(f.texto);
      if (/persistence/.test(f.ruta))
        for (const w of [...c.matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]))
          expect(w).toMatch(/clinicaId/);
      expect({ ruta: f.ruta, logs: /console\.|Logger/.test(c) }).toEqual({
        ruta: f.ruta,
        logs: false,
      });
    }
  });

  it('FR-004 y SC-002: el acceso a datos solo lee lo definitivo y el dominio rechaza borradores', () => {
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-historia-clinica.repository.ts',
    );
    expect(repo.match(/estado: 'FINALIZADA'/g)?.length).toBeGreaterThanOrEqual(3);
    expect(repo).toMatch(/estado: 'EMITIDA'/);
    expect(codigo('src/domain/model/clinica/historia-clinica.ts')).toMatch(
      /estado !== 'FINALIZADA'[\s\S]*estado !== 'EMITIDA'/,
    );
  });

  it('la migración no crea tablas: solo índices de la historia', () => {
    const sql = readFileSync(
      join(RAIZ, 'prisma/migrations/20261201001300_consultar_historia_clinica/migration.sql'),
      'utf8',
    )
      .split(/\r?\n/)
      .filter((l) => !l.startsWith('--'))
      .join('\n');
    expect(sql).not.toMatch(/CREATE TABLE|ALTER TABLE|DROP/i);
    expect(sql.match(/CREATE INDEX/g)).toHaveLength(3);
  });
});

describe('M1-014 · agregar adenda', () => {
  const deM1014 = archivos.filter((f) => DE_M1_014.test(f.ruta));
  const src = deM1014.filter((f) => f.ruta.startsWith('src/'));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);

  it('los archivos de la feature llevan "Feature M1-014" (primera línea)', () => {
    expect(deM1014.length).toBeGreaterThanOrEqual(11);
    const sinMarca = deM1014
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-014')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-014" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/clinica.module.ts',
      'src/application/services/clinica/consultar-historia-clinica.service.ts',
      'src/domain/ports/in/clinica/consultar-historia-clinica.use-case.ts',
      'src/infrastructure/adapters/in/http/clinica/consultar-historia-clinica.controller.ts',
      'src/infrastructure/adapters/in/http/clinica/consultar-historia-clinica.dto.ts',
      'test/unit/clinica/consultar-historia-clinica.service.spec.ts',
      'test/e2e/consultar-historia-clinica.e2e-spec.ts',
      'test/support/app-atencion.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 18).includes('// Feature M1-014');
    });
    expect(sinMarca).toEqual([]);
    const schema = readFileSync(join(RAIZ, 'prisma/schema.prisma'), 'utf8');
    expect(schema.split(/\r?\n/, 24).join('\n')).toContain('// Feature M1-014');
  });

  it('FR-003 y BR-001: ni el puerto, ni el acceso a datos, ni el controlador cambian o borran una adenda', () => {
    const puerto = codigo('src/domain/ports/out/clinica/adenda.repository.port.ts');
    expect(puerto).not.toMatch(
      /\b(actualizar|modificar|guardar|eliminar|borrar|editar|update|delete)\w*\(/i,
    );
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-adenda.repository.ts',
    );
    expect(repo).not.toMatch(
      /\.(update|updateMany|upsert|delete|deleteMany)\(|\$executeRaw|\$queryRaw/,
    );
    const controlador = codigo(
      'src/infrastructure/adapters/in/http/clinica/agregar-adenda.controller.ts',
    );
    expect((controlador.match(/@(Get|Post|Put|Patch|Delete)\(/g) ?? []).length).toBe(1);
    expect(controlador).toMatch(/@Post\([^)]*\)\s*@Roles\('VETERINARIO'\)/);
    expect(controlador).not.toMatch(/@(Get|Put|Patch|Delete)\(/);
  });

  it('BR-001 y FR-004: el caso de uso solo lee la atención y no usa transacción, outbox ni eventos', () => {
    const servicio = codigo('src/application/services/clinica/agregar-adenda.service.ts');
    expect(servicio).toMatch(/this\.atenciones\.buscar\(/);
    expect(servicio.match(/this\.atenciones\.\w+/g)).toEqual(['this.atenciones.buscar']);
    expect(servicio).not.toMatch(/Transaccion|Outbox|Eventos|publicar/i);
  });

  it('todo where de la persistencia filtra por clinicaId; sin logs ni RabbitMQ directo', () => {
    for (const f of src) {
      const c = sinComentarios(f.texto);
      if (/persistence/.test(f.ruta))
        for (const w of [...c.matchAll(/where:\s*\{[^}]*\}/g)].map((m) => m[0]))
          expect(w).toMatch(/clinicaId/);
      expect({ ruta: f.ruta, logs: /console\.|Logger/.test(c) }).toEqual({
        ruta: f.ruta,
        logs: false,
      });
      expect({ ruta: f.ruta, amqp: /amqplib|ClientProxy|publish\(/.test(c) }).toEqual({
        ruta: f.ruta,
        amqp: false,
      });
    }
  });

  it('la historia lee las adendas por el puerto de las adendas, no las escribe y no las usa para cambiar el total', () => {
    const servicio = codigo(
      'src/application/services/clinica/consultar-historia-clinica.service.ts',
    );
    expect(servicio).toMatch(/this\.adendas\.listarPorAtenciones\(/);
    expect(servicio).not.toMatch(/this\.adendas\.crear\(/);
  });

  it('la migración crea adenda con clinica_id, el CHECK de 10 a 2000, la hora now() y el disparador de inmutabilidad', () => {
    const sql = readFileSync(
      join(RAIZ, 'prisma/migrations/20261201001400_agregar_adenda/migration.sql'),
      'utf8',
    );
    expect(sql).toMatch(/CREATE TABLE "adenda"\s*\(/);
    expect(sql).toMatch(/"clinica_id"\s+UUID NOT NULL/);
    expect(sql).toMatch(/BETWEEN 10 AND 2000/);
    expect(sql).toMatch(/"creada_en" TIMESTAMPTZ\(6\) NOT NULL DEFAULT now\(\)/);
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON "adenda"/);
    expect(sql).toMatch(/ON DELETE RESTRICT/);
  });
});

describe('M1-015 · consultar carnet de vacunación', () => {
  const deM1015 = archivos.filter((f) => DE_M1_015.test(f.ruta));
  const leer = (ruta: string) => archivos.find((f) => f.ruta === ruta)!;
  const codigo = (ruta: string) => sinComentarios(leer(ruta).texto);

  it('los archivos de la feature llevan "Feature M1-015" (primera línea)', () => {
    expect(deM1015.length).toBeGreaterThanOrEqual(8);
    const sinMarca = deM1015
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M1-015')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos compartidos que la feature tocó llevan también "Feature M1-015" (debajo de la marca de origen)', () => {
    const tocados = [
      'src/infrastructure/config/clinica.module.ts',
      'src/domain/ports/out/clinica/vacuna-aplicada.repository.port.ts',
      'src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository.ts',
      'test/support/vacunas-memoria.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 18).includes('// Feature M1-015');
    });
    expect(sinMarca).toEqual([]);
  });

  it('BR-001 y solo lectura: el controlador solo lee (rol de los tres actores) y el dominio no toca NestJS ni Prisma', () => {
    const controlador = codigo(
      'src/infrastructure/adapters/in/http/clinica/consultar-carnet-de-vacunacion.controller.ts',
    );
    expect(controlador).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect(controlador).toMatch(/@Roles\('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA'\)/);
    expect(codigo('src/domain/model/clinica/carnet.ts')).not.toMatch(/@nestjs|@prisma/);
    expect(
      codigo('src/application/services/clinica/consultar-carnet-de-vacunacion.service.ts'),
    ).not.toMatch(/\.(agregar|crear|guardar)\(|TransaccionPort|OutboxPort/);
  });

  it('«hoy» sale del reloj inyectado y de la zona de la clínica, nunca de new Date() ni Date.now()', () => {
    for (const ruta of [
      'src/domain/model/clinica/carnet.ts',
      'src/application/services/clinica/consultar-carnet-de-vacunacion.service.ts',
    ]) {
      expect(codigo(ruta)).not.toMatch(/new Date\(\)|Date\.now\(\)/);
    }
  });

  it('el acceso a datos de las vacunas por mascota filtra por clínica', () => {
    const repo = codigo(
      'src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository.ts',
    );
    expect(repo).toMatch(/where: \{ clinicaId, mascotaId \}/);
  });
});
