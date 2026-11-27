// Feature BASE
// Feature M0-001
// Regla 8 (cada archivo empieza con la marca de feature) y aislamiento por clínica.
import { leerFuentes, sinComentarios } from '../support/fuentes';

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
