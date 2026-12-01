// Feature BASE
// Feature M0-001
// Feature M0-002
// Feature M0-003
// Feature M0-004
// Feature M0-005
// Regla 8 (cada archivo empieza con la marca de feature) y aislamiento por clínica.
import { leerFuentes, sinComentarios } from '../support/fuentes';

const MARCA = /^\/\/ Feature (BASE|M\d-\d{3})(\s|$)/;
const carpetas = ['src', 'test', 'scripts'];
const archivos = carpetas.flatMap((c) => leerFuentes(c, ['.ts', '.mjs']));
/** Archivos que nacieron en M0-003 (sedes y datos de la clínica): llevan solo su marca. */
const DE_M0_003 =
  /\/sede\.ts$|sede\.repository\.port|prisma-sede\.repository|gestionar-sedes-y-datos-de-la-clinica|sedes-y-datos-clinica|sedes-dominio|sedes-infraestructura|sedes\.repository\.spec/;

/** Archivos que nacieron en M0-004 (usuarios y roles): llevan solo su marca. */
const DE_M0_004_O_M0_005 =
  /\/usuarios\/|usuarios\.module|usuarios-memoria|gestionar-usuarios-y-roles|tarjeta-profesional-requerida|sede-inactiva\.error|usuario-no-encontrado|ultimo-administrador|usuario\.repository\.port|prisma-usuario\.repository/;

/** Archivos que nacieron en M0-005 (consultar datos de plataforma): llevan solo su marca. */
const DE_M0_005 = /consultar-datos-de-plataforma|resumen-usuario|s-m0-01/;
const DE_M0_004 = {
  test: (ruta: string) => DE_M0_004_O_M0_005.test(ruta) && !DE_M0_005.test(ruta),
};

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

  it('los archivos de la base llevan "Feature BASE"; los demás, la marca de una feature de M0 (Feature M0-NNN)', () => {
    const ajenos = archivos
      .filter((f) => !f.texto.startsWith('// Feature BASE'))
      .filter((f) => !/^\/\/ Feature M0-\d{3}(\s|$)/.test(f.texto.split(/\r?\n/, 1)[0]))
      .map((f) => f.ruta);
    expect(ajenos).toEqual([]);
  });

  it('M0-001: los archivos de identidad llevan "Feature M0-001" (primera línea, o debajo de "Feature BASE" si ya existían)', () => {
    const deIdentidad = archivos.filter((f) =>
      /\/identidad\/|identidad\.module|entorno-identidad|hasheador-bcrypt|emisor-token-jose|generador-secretos-crypto|reloj-sistema|generar-claves|sembrar-superadmin|iniciar-sesion/.test(
        f.ruta,
      ),
    );
    expect(deIdentidad.length).toBeGreaterThan(30);
    const sinMarca = deIdentidad
      .filter((f) => !f.texto.split(/\r?\n/, 3).slice(0, 2).includes('// Feature M0-001'))
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('M0-002: los archivos de clínicas llevan "Feature M0-002" (primera línea, o debajo de las marcas de la base)', () => {
    const deClinicas = archivos
      .filter((f) =>
        /\/clinicas\/|clinicas\.module|generador-contrasena-temporal|clinicas-memoria|registrar-clinica-y-suscripcion/.test(
          f.ruta,
        ),
      )
      .filter((f) => !DE_M0_003.test(f.ruta));
    expect(deClinicas.length).toBeGreaterThan(20);
    const sinMarca = deClinicas
      .filter((f) => !f.texto.split(/\r?\n/, 3).includes('// Feature M0-002'))
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('M0-003: los archivos de sedes y datos de la clínica llevan "Feature M0-003" (primera línea, o debajo de otras marcas)', () => {
    const deSedes = archivos.filter((f) => DE_M0_003.test(f.ruta));
    expect(deSedes.length).toBeGreaterThan(8);
    const sinMarca = deSedes
      .filter((f) => !f.texto.split(/\r?\n/, 4).includes('// Feature M0-003'))
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('M0-003: los archivos de la base y de M0-002 que la feature tocó llevan también "Feature M0-003"', () => {
    const tocados = [
      'src/domain/model/clinicas/clinica.ts',
      'src/domain/model/clinicas/plan-suscripcion.ts',
      'src/domain/ports/out/clinicas/clinica.repository.port.ts',
      'src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository.ts',
      'src/infrastructure/config/clinicas.module.ts',
      'test/support/clinicas-memoria.ts',
      'test/support/app-identidad.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 5).includes('// Feature M0-003');
    });
    expect(sinMarca).toEqual([]);
  });

  it('M0-003 / BR-002: una sede nunca se borra (ningún código de src/ borra de la tabla sede)', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.sede\.(delete|deleteMany)\b/.test(codigo) || /DELETE\s+FROM\s+"?sede\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('M0-003: las consultas crudas de sedes y de datos de la clínica filtran por clínica o por la versión de la fila', () => {
    const codigo = sinComentarios(
      leerFuentes('src')
        .filter((f) => /prisma-sede\.repository/.test(f.ruta))
        .map((f) => f.texto)
        .join('\n'),
    );
    // Los dos UPDATE de sede llevan `clinica_id` en el WHERE (aislamiento) y la versión.
    const updates = codigo.match(/UPDATE sede[\s\S]*?`/g) ?? [];
    expect(updates).toHaveLength(2);
    for (const u of updates) {
      expect(u).toMatch(/clinica_id = /);
      expect(u).toMatch(/version = \$\{/);
    }
  });

  it('M0-004: los archivos de usuarios y roles llevan "Feature M0-004" (primera línea)', () => {
    const deUsuarios = archivos.filter((f) => DE_M0_004.test(f.ruta));
    expect(deUsuarios.length).toBeGreaterThan(12);
    const sinMarca = deUsuarios
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M0-004')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('M0-004: los archivos de la base y de features anteriores que la feature tocó llevan también "Feature M0-004"', () => {
    const tocados = [
      'src/app.module.ts',
      'src/domain/model/clinicas/plan-suscripcion.ts',
      'src/infrastructure/config/clinicas.module.ts',
      'test/support/app-identidad.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 6).includes('// Feature M0-004');
    });
    expect(sinMarca).toEqual([]);
  });

  it('M0-004 / BR-002: un usuario nunca se borra (ningún código de src/ borra de la tabla usuario)', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.usuario\.(delete|deleteMany)\b/.test(codigo) ||
          /DELETE\s+FROM\s+"?usuario\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('M0-004 / NFR-001: el acceso a datos de usuarios nunca lee la contraseña y sus UPDATE filtran por clínica', () => {
    const codigo = sinComentarios(
      leerFuentes('src')
        .filter((f) => /prisma-usuario\.repository/.test(f.ruta))
        .map((f) => f.texto)
        .join('\n'),
    );
    expect(codigo).not.toMatch(/contrasenaHash:\s*true/);
    const updates = codigo.match(/UPDATE usuario[\s\S]*?`/g) ?? [];
    expect(updates).toHaveLength(3);
    for (const u of updates) expect(u).toMatch(/clinica_id = /);
    // Los dos que se protegen con la versión (datos y estado) la comparan en el WHERE.
    expect(updates.filter((u) => /version = \$\{/.test(u))).toHaveLength(2);
  });

  it('M0-004: el código de usuarios no escribe en logs ni en consola (la contraseña temporal no se registra)', () => {
    const sospechosos = leerFuentes('src')
      .filter((f) => DE_M0_004.test(f.ruta))
      .filter((f) => /console\.|\bLogger\b|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(sospechosos).toEqual([]);
  });

  it('M0-002 / NFR-002: el código de clínicas no escribe en logs ni en consola (la contraseña temporal no se registra)', () => {
    const sospechosos = leerFuentes('src')
      .filter((f) => /\/clinicas\/|clinicas\.module|generador-contrasena-temporal/.test(f.ruta))
      .filter((f) => /console\.|\bLogger\b|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(sospechosos).toEqual([]);
  });

  it('M0-002 / caso límite: una clínica nunca se borra (ningún código de src/ borra de la tabla clinica)', () => {
    const borran = leerFuentes('src')
      .filter((f) => {
        const codigo = sinComentarios(f.texto);
        return (
          /\.clinica\.(delete|deleteMany)\b/.test(codigo) ||
          /DELETE\s+FROM\s+"?clinica\b/i.test(codigo)
        );
      })
      .map((f) => f.ruta);
    expect(borran).toEqual([]);
  });

  it('FR-008: el código de identidad no escribe en logs ni en consola (no hay dónde filtrar contraseñas)', () => {
    const sospechosos = leerFuentes('src')
      .filter((f) =>
        /\/identidad\/|identidad\.module|entorno-identidad|hasheador-bcrypt|emisor-token-jose|generador-secretos-crypto/.test(
          f.ruta,
        ),
      )
      .filter((f) => /console\.|\bLogger\b|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(sospechosos).toEqual([]);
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

describe('M0-005 · consultar datos de plataforma', () => {
  it('los archivos de S-M0-01 llevan "Feature M0-005" (primera línea)', () => {
    const deM0005 = archivos.filter((f) => DE_M0_005.test(f.ruta));
    expect(deM0005.length).toBeGreaterThanOrEqual(8);
    const sinMarca = deM0005
      .filter((f) => f.texto.split(/\r?\n/, 1)[0] !== '// Feature M0-005')
      .map((f) => f.ruta);
    expect(sinMarca).toEqual([]);
  });

  it('los archivos de M0-004 y de la base que la feature tocó llevan también "Feature M0-005"', () => {
    const tocados = [
      'src/domain/ports/out/usuarios/usuario.repository.port.ts',
      'src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository.ts',
      'src/infrastructure/config/usuarios.module.ts',
      'test/support/usuarios-memoria.ts',
      'test/architecture/marca-y-aislamiento.spec.ts',
    ];
    const sinMarca = tocados.filter((ruta) => {
      const f = archivos.find((a) => a.ruta === ruta);
      return !f || !f.texto.split(/\r?\n/, 6).includes('// Feature M0-005');
    });
    expect(sinMarca).toEqual([]);
  });

  it('BR-001: el servicio es de solo lectura: el controller solo tiene @Get y el caso de uso no abre transacciones ni escribe', () => {
    const controller = sinComentarios(
      archivos.find((f) => /consultar-datos-de-plataforma\.controller/.test(f.ruta))!.texto,
    );
    expect(controller).not.toMatch(/@(Post|Put|Patch|Delete)\(/);
    expect((controller.match(/@Get\(/g) ?? []).length).toBe(3);

    const servicio = sinComentarios(
      archivos.find((f) => /consultar-datos-de-plataforma\.service/.test(f.ruta))!.texto,
    );
    expect(servicio).not.toMatch(
      /transaccion|\.(crear|guardar\w*|restablecer\w*|bloquear\w*|registrar|eliminar|borrar)\(/i,
    );
  });

  it('FR-003: el resumen de usuario y la respuesta no tienen campos de acceso (contraseña, intentos, bloqueo)', () => {
    const codigo = sinComentarios(
      archivos
        .filter(
          (f) =>
            f.ruta.startsWith('src/') &&
            /resumen-usuario|consultar-datos-de-plataforma\.(dto|service|controller)/.test(f.ruta),
        )
        .map((f) => f.texto)
        .join('\n'),
    );
    expect(codigo).not.toMatch(/contrasena|hash|intentos|bloquead|version/i);
  });

  it('el código de S-M0-01 no escribe en logs ni en consola', () => {
    const sospechosos = archivos
      .filter((f) => f.ruta.startsWith('src/') && DE_M0_005.test(f.ruta))
      .filter((f) => /console\.|\bLogger\b|process\.stdout/.test(sinComentarios(f.texto)))
      .map((f) => f.ruta);
    expect(sospechosos).toEqual([]);
  });
});
