// Feature INTEGRACION
// Feature M2-005
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { consultarArranque, esperarHasta } from './soporte/http.mjs';
import { preparar } from './soporte/preparar.mjs';

const carpeta = fileURLToPath(new URL('.', import.meta.url));
const raiz = resolve(carpeta, '..');
const registros = join(tmpdir(), 'veterinaria-integracion');
const nombres = ['plataforma', 'pacientes', 'agenda', 'facturacion', 'farmacia'];
const modulos = nombres.map((nombre, i) => ({
  nombre, puerto: 3000 + i, base: nombre + '_integracion',
  ruta: join(raiz, `modulo-${i}-${nombre}`), registro: join(registros, nombre + '.log'),
}));
const urls = modulos.map(({ puerto }) => 'http://localhost:' + puerto);
const interrupcion = new AbortController();
const { signal: senal } = interrupcion;
const servicios = [];
// Todo proceso hijo en marcha (comandos y servicios). Al interrumpir o terminar se detiene el árbol completo.
const activos = new Set();
let cerrando = false;
for (const evento of ['SIGINT', 'SIGTERM']) {
  process.on(evento, () => interrupcion.abort(new Error('Corrida interrumpida por ' + evento)));
}

// En Windows, `kill` solo detiene al hijo directo (por ejemplo cmd.exe) y deja huérfanos a npm y a node:
// taskkill /T detiene el árbol entero. Debe correr mientras el padre sigue vivo, por eso se engancha como
// primer oyente de la interrupción, antes de que `spawn` mate al hijo directo.
function detener(hijo, fuerza = false) {
  if (hijo.exitCode !== null || hijo.signalCode) return;
  if (process.platform === 'win32' && hijo.pid) {
    spawnSync('taskkill', ['/PID', String(hijo.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else {
    hijo.kill(fuerza ? 'SIGKILL' : 'SIGTERM');
  }
}
function seguir(hijo) {
  activos.add(hijo);
  hijo.once('close', () => activos.delete(hijo));
}
senal.addEventListener('abort', () => { for (const hijo of activos) detener(hijo); }, { once: true });

// Evita heredar claves, conexiones, credenciales o el modo (NODE_ENV) de otra instalación. DOCKER_HOST y
// DOCKER_CONTEXT sí se heredan: sin ellos `docker compose` no encuentra el motor del equipo.
const entorno = Object.fromEntries(Object.entries(process.env).filter(([nombre]) =>
  !/^(JWT_|PLATAFORMA_|FARMACIA_|PACIENTES_|AGENDA_|SEED_|SMTP_|DATABASE_URL|RABBITMQ_URL|INTEGRACION_|TEST_|APPS_PERMITIDAS|URL_LOGIN|COMPOSE_|NODE_ENV$)/i.test(nombre)));
const conexion = ({ base }) => ({ ...entorno, DATABASE_URL: 'postgresql://vet:vet@localhost:5432/' + base });

function ejecutar(programa, argumentos, cwd = raiz, env = entorno) {
  senal.throwIfAborted();
  const tarea = `${programa} ${argumentos.join(' ')} en ${cwd}`;
  // En Windows solo los dos comandos fijos de npm y npx necesitan cmd.
  const consola = process.platform === 'win32' && ['npm', 'npx'].includes(programa);
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(programa, argumentos, {
      cwd, env, stdio: 'inherit', shell: consola, signal: senal, windowsHide: true,
    });
    seguir(hijo);
    hijo.once('error', error => rechazar(senal.reason ?? new Error(`No se pudo ejecutar ${tarea}: ${error.message}`)));
    hijo.once('close', codigo => codigo === 0 ? resolver() : rechazar(new Error(`Falló ${tarea} (salida ${codigo})`)));
  });
}

async function comprobarPuerto(puerto) {
  await new Promise((resolver, rechazar) => {
    const servidor = createServer();
    servidor.once('error', error => rechazar(new Error(`Puerto ${puerto} ocupado o inaccesible (${error.code})`)));
    servidor.listen(puerto, () => servidor.close(resolver));
  });
}

async function recrearBases() {
  const sql = (base, ...sentencias) => ejecutar('docker', [
    'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'vet', '-d', base, '-v', 'ON_ERROR_STOP=1',
    ...sentencias.flatMap(sentencia => ['-c', sentencia]),
  ]);
  for (const { base } of modulos) {
    await sql('postgres', `DROP DATABASE IF EXISTS ${base} WITH (FORCE);`, `CREATE DATABASE ${base};`);
  }
  await sql(modulos[1].base, 'CREATE EXTENSION pg_trgm;', 'CREATE EXTENSION unaccent;');
  await sql(modulos[2].base, 'CREATE EXTENSION btree_gist;');
}

async function recrearVhost() {
  const api = 'http://localhost:15672/api/';
  const headers = { Authorization: 'Basic ' + Buffer.from('vet:vet').toString('base64'), 'Content-Type': 'application/json' };
  // El ping del contenedor puede preceder a la disponibilidad de la API de gestión.
  await esperarHasta(limite => consultarArranque(api + 'overview', limite, { headers }),
    { maxMs: 30_000, descripcion: 'Se esperaba la API de gestión de RabbitMQ', senal });
  async function gestionar(method, ruta, datos) {
    const respuesta = await fetch(api + ruta, {
      method, headers, body: JSON.stringify(datos), signal: AbortSignal.any([senal, AbortSignal.timeout(15_000)]),
    });
    if (!respuesta.ok && !(method === 'DELETE' && respuesta.status === 404)) {
      throw new Error(`RabbitMQ ${method} ${ruta}: HTTP ${respuesta.status} ${await respuesta.text()}`);
    }
  }
  await gestionar('DELETE', 'vhosts/integracion');
  await gestionar('PUT', 'vhosts/integracion', {});
  await gestionar('PUT', 'permissions/integracion/vet', { configure: '.*', write: '.*', read: '.*' });
}

function claves() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    JWT_PRIVATE_KEY_PEM: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    PLATAFORMA_PUBLIC_KEY_PEM: publicKey.export({ type: 'spki', format: 'pem' }),
    JWT_KID: randomUUID(),
  };
}

function arrancar(modulo, i, medir = false) {
  senal.throwIfAborted();
  const { puerto, nombre, registro, ruta } = modulo;
  const env = {
    ...conexion(modulo), PORT: String(puerto), CORS_ORIGIN: 'http://localhost:517' + i,
    RABBITMQ_URL: 'amqp://vet:vet@localhost:5672/integracion',
    ...(i === 0 ? claves() : { PLATAFORMA_JWKS_URL: urls[0] + '/.well-known/jwks.json' }),
    PLATAFORMA_BASE_URL: urls[0], PACIENTES_BASE_URL: urls[1], FARMACIA_BASE_URL: urls[4],
    SMTP_URL: 'smtp://127.0.0.1:1025', RECORDATORIOS_ACTIVOS: 'false', TRANSMISION_FE_ACTIVA: 'true',
  };
  console.log(`Arrancando ${nombre}. Registro en ${registro}`);
  const archivo = openSync(registro, 'w');
  try {
    const opciones = medir && i === 1
      ? ['--import', new URL('./medicion/registrar-consultas-m1.mjs', import.meta.url).href]
      : [];
    const hijo = spawn(process.execPath, [...opciones, 'dist/main'], {
      cwd: ruta, env, stdio: ['ignore', archivo, archivo], windowsHide: true,
    });
    hijo.once('error', error => interrupcion.abort(new Error(`Error de ${nombre}: ${error.message}`)));
    const fin = new Promise(resolver => hijo.once('close', (codigo, motivo) => {
      if (!cerrando) interrupcion.abort(new Error(`${nombre} terminó antes de tiempo (${codigo ?? motivo})`));
      resolver();
    }));
    seguir(hijo);
    servicios.push({ hijo, fin, registro });
  } finally {
    closeSync(archivo);
  }
  return esperarHasta(limite => consultarArranque(urls[i] + '/health', limite, { esSalud: true }),
    { maxMs: 60_000, descripcion: `Se esperaba HTTP 200 en ${urls[i]}/health`, senal });
}

function seleccionarFlujos(argumentos) {
  if (argumentos.length && !(argumentos.length === 2 && argumentos[0] === '--flujo' && /^[1-5]$/.test(argumentos[1]))) {
    throw new Error('Uso: node correr.mjs [--flujo N | --medir], con N de 1 a 5');
  }
  const pruebas = readdirSync(join(carpeta, 'flujos')).sort()
    .filter(nombre => /^flujo-[1-5]-.*\.test\.mjs$/.test(nombre))
    .filter(nombre => !argumentos.length || nombre.startsWith('flujo-' + argumentos[1] + '-'))
    .map(nombre => join('flujos', nombre));
  if (pruebas.length !== (argumentos.length ? 1 : 5)) throw new Error('Faltan archivos de flujos');
  return pruebas;
}

async function correr() {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Se necesita Node 22 o superior');
  const argumentos = process.argv.slice(2);
  const medir = argumentos.length === 1 && argumentos[0] === '--medir';
  const pruebas = medir ? [join('medicion', 'disponibilidad.test.mjs')] : seleccionarFlujos(argumentos);
  for (const { puerto } of modulos) await comprobarPuerto(puerto);
  await ejecutar('docker', ['compose', 'up', '-d', '--wait']);
  await recrearBases();
  await recrearVhost();
  for (const modulo of modulos) {
    const { ruta } = modulo;
    if (!existsSync(join(ruta, 'node_modules'))) throw new Error('Ejecute npm ci en ' + ruta);
    console.log('Migrando y compilando ' + modulo.nombre);
    await ejecutar('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], ruta, conexion(modulo));
    await ejecutar('npm', ['run', 'build'], ruta, conexion(modulo));
  }
  mkdirSync(registros, { recursive: true });
  await arrancar(modulos[0], 0);
  await Promise.all(modulos.slice(1).map((modulo, i) => arrancar(modulo, i + 1, medir)));
  const email = `super-${randomUUID()}@example.test`;
  const contrasena = 'Temporal9-' + randomUUID();
  await ejecutar(process.execPath, ['-r', 'ts-node/register', 'scripts/sembrar-superadmin.ts'], modulos[0].ruta, {
    ...conexion(modulos[0]), SEED_SUPERADMIN_EMAIL: email, SEED_SUPERADMIN_PASSWORD: contrasena,
  });
  const contexto = await preparar(urls, email, contrasena, senal);
  if (medir) contexto.registroPacientes = modulos[1].registro;
  await ejecutar(process.execPath, ['--test', '--test-concurrency=1', ...pruebas], carpeta, {
    ...entorno, INTEGRACION_CONTEXTO: JSON.stringify(contexto),
  });
}

try {
  await correr();
  senal.throwIfAborted();
} catch (error) {
  process.exitCode = 1;
  console.error('Falló la integración.', senal.reason ?? error);
} finally {
  cerrando = true;
  interrupcion.abort();
  // La interrupción de arriba ya detuvo el árbol de cada hijo en Windows; aquí se repite por si algún
  // proceso nació después y, fuera de Windows, se pide el cierre y se fuerza a los 3 segundos.
  for (const hijo of activos) detener(hijo);
  const forzar = setTimeout(() => { for (const hijo of activos) detener(hijo, true); }, 3000);
  await Promise.all(servicios.map(({ fin }) => fin));
  clearTimeout(forzar);
  if (process.exitCode) {
    for (const { registro } of servicios) {
      console.error(registro, '\n' + readFileSync(registro, 'utf8').trimEnd().split(/\r?\n/).slice(-40).join('\n'));
    }
  }
}
