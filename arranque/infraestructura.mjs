// Feature ARRANQUE
import { setTimeout as pausa } from 'node:timers/promises';
import { comprobarPuerto, gestionRabbit } from '../integracion/soporte/infraestructura.mjs';
import { conexion, entornoBase, modulos, requiereCompilar } from './configuracion.mjs';
import { abrir, ejecutar, senal } from './procesos.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export async function comprobarDocker() {
  const responde = timeout => ejecutar('docker', ['info'], { timeout, silencio: true })
    .then(() => true, () => { senal.throwIfAborted(); return false; });
  if (await responde(5000)) return;
  console.log('Abriendo Docker Desktop. Puede tardar hasta dos minutos.');
  const ayuda = 'Abra Docker Desktop, espere a que el motor esté listo y vuelva a intentarlo.';
  try {
    const entornoDocker = { ...process.env };
    delete entornoDocker.COMPOSE_DISABLE_ENV_FILE;
    await abrir('C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe', [], entornoDocker);
  } catch {
    throw new Error('No se pudo abrir Docker Desktop. ' + ayuda);
  }
  const limite = Date.now() + 120_000;
  while (Date.now() < limite) {
    if (await responde(Math.max(1, Math.min(5000, limite - Date.now())))) return;
    await pausa(Math.min(2000, limite - Date.now()), undefined, { signal: senal });
  }
  throw new Error('Docker no responde. ' + ayuda);
}

export async function comprobarPuertos() {
  for (const { puerto, pantalla } of modulos) {
    for (const numero of [puerto, pantalla]) {
      try { await comprobarPuerto(numero); }
      catch (error) {
        throw new Error(error.message + '. Cierre la suite de integración o el arranque anterior y vuelva a intentarlo.');
      }
    }
  }
}

export async function levantarContenedores() {
  console.log('Preparando PostgreSQL, RabbitMQ y Mailpit…');
  await ejecutar('docker', ['compose', 'up', '-d', '--wait']);
}

function sql(base, ...sentencias) {
  return ejecutar('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-XAtq', '-U', 'vet',
    '-d', base, '-v', 'ON_ERROR_STOP=1', ...sentencias.flatMap(s => ['-c', s])]);
}

export async function prepararDatos(ejecutarSql = sql, conectar = gestionRabbit) {
  const bases = (await ejecutarSql('postgres', 'SELECT datname FROM pg_database')).split(/\r?\n/);
  for (const { base } of modulos) {
    if (!bases.includes(base)) await ejecutarSql('postgres', 'CREATE DATABASE ' + base);
  }
  await ejecutarSql(modulos[1].base, 'CREATE EXTENSION IF NOT EXISTS pg_trgm', 'CREATE EXTENSION IF NOT EXISTS unaccent');
  await ejecutarSql(modulos[2].base, 'CREATE EXTENSION IF NOT EXISTS btree_gist');
  const gestionar = await conectar(senal);
  if (!await gestionar('GET', 'vhosts/local')) await gestionar('PUT', 'vhosts/local', {});
  await gestionar('PUT', 'permissions/local/vet', { configure: '.*', write: '.*', read: '.*' });
}

export async function prepararModulo(m, correr = ejecutar) {
  // Nest, Prisma y Vite buscan estos archivos automáticamente en sus carpetas de trabajo.
  const archivos = [join(m.ruta, '.env'), join(m.ruta, 'prisma', '.env'),
    ...['.env', '.env.local', '.env.development', '.env.development.local'].map(n => join(m.frontend, n))];
  for (const archivo of archivos) {
    if (existsSync(archivo)) console.warn('Aviso: se encontró ' + archivo + '. Tienen prioridad los valores del arranque.');
  }
  const opciones = { cwd: m.ruta, env: conexion(m) };
  const prisma = (...args) => correr(process.execPath, ['node_modules/prisma/build/index.js', ...args], opciones);
  const instalado = ruta => existsSync(join(ruta, 'node_modules', '.package-lock.json'));
  const instalar = !instalado(m.ruta);
  if (instalar) await correr('npm', ['ci'], opciones);
  const compilar = requiereCompilar(m.ruta);
  if (instalar || compilar) await prisma('generate');
  try {
    await prisma('migrate', 'deploy');
  } catch (error) {
    throw new Error('Falló la migración de ' + m.base + '. Si es el primer arranque y desea descartar ' +
      'los datos locales, use reiniciar-datos.cmd.\n' + error.message);
  }
  if (compilar) {
    console.log('Compilando ' + m.nombre + '…');
    await correr('npm', ['run', 'build'], opciones);
  }
  if (!instalado(m.frontend)) {
    await correr('npm', ['ci'], { cwd: m.frontend, env: entornoBase() });
  }
}

const plataforma = modulos[0].base;

export function interpretarEstado(superadmin, marca) {
  if (!superadmin && !marca) return 'primero';
  if (superadmin && marca === 'lista') return 'lista';
  return 'incompleta';
}

export async function estadoDemo(consultar = sql) {
  const resultado = await consultar(plataforma,
    "SELECT EXISTS (SELECT 1 FROM usuario WHERE 'SUPERADMIN' = ANY(roles)), current_setting('veterinaria.demo', true)");
  const [existe, marca] = resultado.split('|');
  if (!['t', 'f'].includes(existe) || marca === undefined) throw new Error('No se pudo comprobar la demostración.');
  return interpretarEstado(existe === 't', marca);
}

// Las migraciones se reintentan sin tocar la marca. Cada consulta abre una conexión nueva.
export async function prepararModulos(preparar = prepararModulo, consultar = sql) {
  for (const m of modulos) {
    console.log('Preparando ' + m.nombre + '…');
    await preparar(m);
  }
  return estadoDemo(consultar);
}

export async function crearDemo(sembrar, ejecutarSql = sql) {
  await ejecutarSql('postgres', "ALTER DATABASE plataforma_local SET veterinaria.demo = 'preparando'");
  await sembrar();
  await ejecutarSql('postgres', "ALTER DATABASE plataforma_local SET veterinaria.demo = 'lista'");
}

export async function borrarDatos(ejecutarSql = sql, conectar = gestionRabbit) {
  const gestionar = await conectar(senal);
  const existe = await ejecutarSql('postgres', "SELECT 1 FROM pg_database WHERE datname = 'plataforma_local'");
  // Si se interrumpe el borrado, no presentar las bases restantes como una demo íntegra.
  if (existe === '1') await ejecutarSql('postgres', "ALTER DATABASE plataforma_local SET veterinaria.demo = 'borrando'");
  await gestionar('DELETE', 'vhosts/local');
  for (const { base } of [...modulos].reverse()) await ejecutarSql('postgres', 'DROP DATABASE IF EXISTS ' + base + ' WITH (FORCE)');
}
