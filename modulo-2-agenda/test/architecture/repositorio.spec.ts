// Feature BASE
// Versiones exactas, Node 22 y scripts multiplataforma (el equipo usa Windows).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ } from '../support/fuentes';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { usaMensajeria } from '../../src/infrastructure/config/modulo.utilidades';

const paquete = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')) as {
  name: string;
  engines: { node: string };
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const hospitua = JSON.parse(
  readFileSync(join(RAIZ, 'test/fixtures/versiones-hospitua.json'), 'utf8'),
) as Record<string, string>;
const todas = { ...paquete.dependencies, ...paquete.devDependencies };

describe('package.json', () => {
  it('todas las versiones son exactas (sin ^ ni ~ ni rangos)', () => {
    const inexactas = Object.entries(todas).filter(([, v]) => !/^\d+\.\d+\.\d+$/.test(v));
    expect(inexactas).toEqual([]);
  });

  it('usa las mismas versiones que HOSPITUA para todo lo que HOSPITUA usa (salvo @types/node, que sube a 22)', () => {
    const distintas = Object.entries(hospitua)
      .filter(([nombre]) => nombre !== '@types/node' && nombre in todas)
      .filter(([nombre, version]) => todas[nombre] !== version)
      .map(([nombre, version]) => `${nombre}: HOSPITUA ${version} ≠ plantilla ${todas[nombre]}`);
    expect(distintas).toEqual([]);
    for (const clave of [
      '@nestjs/core',
      '@nestjs/common',
      '@prisma/client',
      'prisma',
      'typescript',
      'jest',
      'ts-jest',
      'supertest',
      'amqplib',
      'opossum',
      'class-validator',
      'decimal.js',
      'passport-jwt',
    ]) {
      expect(todas[clave]).toBe(hospitua[clave]);
    }
    expect(todas['@nestjs/core']).toBe('10.4.15');
    expect(todas.prisma).toBe('5.22.0');
    expect(todas.typescript).toBe('5.6.3');
    expect(todas.jest).toBe('29.7.0');
  });

  it('Node 22 LTS: engines >=22, .nvmrc con 22 y @types/node 22.x', () => {
    expect(paquete.engines).toEqual({ node: '>=22' });
    expect(readFileSync(join(RAIZ, '.nvmrc'), 'utf8').trim()).toBe('22');
    expect(todas['@types/node']).toMatch(/^22\./);
  });

  it('trae lo que HOSPITUA no tiene y la plataforma pide, con versión exacta', () => {
    for (const nombre of [
      'jwks-rsa',
      '@nestjs/terminus',
      '@nestjs/schedule',
      'eslint',
      '@typescript-eslint/parser',
      '@typescript-eslint/eslint-plugin',
      'prettier',
    ]) {
      expect(todas[nombre]).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('tiene los scripts de HOSPITUA y los de la plataforma', () => {
    for (const nombre of [
      'build',
      'start',
      'start:dev',
      'typecheck',
      'test',
      'test:e2e',
      'lint',
      'format',
      'prisma:generate',
      'prisma:migrate',
    ]) {
      expect(paquete.scripts[nombre]).toBeDefined();
    }
  });

  it('los scripts son multiplataforma: sin sintaxis bash ni variables de Prisma', () => {
    const texto = JSON.stringify(paquete.scripts);
    expect(texto).not.toMatch(/\$[A-Za-z_{(]/);
    expect(texto).not.toMatch(/\b(export|rm -rf|cp |mv |chmod|env [A-Z_]+=|sh -c|bash)\b/);
    expect(texto).not.toMatch(/(^|[ "])[A-Z_]{3,}=/);
    expect(texto).not.toContain('PRISMA_');
  });

  it('las variables de Prisma del contenedor no están en ningún archivo del repositorio', () => {
    const archivos = [
      'package.json',
      '.env.example',
      '.eslintrc.cjs',
      'tsconfig.json',
      '.gitattributes',
      '.editorconfig',
    ];
    for (const archivo of archivos) {
      const contenido = readFileSync(join(RAIZ, archivo), 'utf8');
      expect(contenido).not.toMatch(
        /PRISMA_(SCHEMA_ENGINE_BINARY|QUERY_ENGINE_LIBRARY|ENGINES_CHECKSUM_IGNORE_MISSING|SKIP_POSTINSTALL_GENERATE)/,
      );
    }
  });
});

describe('archivos de configuración del repositorio', () => {
  it('.gitattributes normaliza los finales de línea a LF', () => {
    expect(readFileSync(join(RAIZ, '.gitattributes'), 'utf8')).toContain('* text=auto eol=lf');
  });

  it.each([
    '.editorconfig',
    '.nvmrc',
    '.env.example',
    '.prettierrc',
    '.eslintrc.cjs',
    'nest-cli.json',
    'tsconfig.json',
    'tsconfig.build.json',
    'prisma/schema.prisma',
  ])('existe %s', (archivo) => {
    expect(existsSync(join(RAIZ, archivo))).toBe(true);
  });

  // Solo aplica a la plantilla: un repositorio de módulo ya trae README, docs y features (y su .git).
  const enPlantilla = paquete.name === 'veterinaria-plantilla-servicio';
  (enPlantilla ? it : it.skip)(
    'la plantilla no trae README.md, CLAUDE.md, docs/ ni features/ (vienen del paquete SDD)',
    () => {
      for (const ruta of ['README.md', 'CLAUDE.md', 'docs', 'features', '.git']) {
        expect(existsSync(join(RAIZ, ruta))).toBe(false);
      }
    },
  );

  it('el .env.example trae las variables comunes del plan', () => {
    const env = readFileSync(join(RAIZ, '.env.example'), 'utf8');
    for (const variable of [
      'PORT=',
      'DATABASE_URL=',
      'CORS_ORIGIN=',
      'PLATAFORMA_JWKS_URL=',
      'PLATAFORMA_PUBLIC_KEY_PEM',
    ]) {
      expect(env).toContain(variable);
    }
    if (usaMensajeria(MODULO)) expect(env).toContain('RABBITMQ_URL=');
  });
});
