// Feature ARRANQUE
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, fstatSync, mkdirSync, openSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { entornoBase, raiz, registros, validarComando } from './configuracion.mjs';

const windows = process.platform === 'win32';
const canal = windows ? '\\\\.\\pipe\\veterinaria-local' : join(registros, 'control.sock');
const archivoPID = join(registros, 'procesos.json');
const control = new AbortController();
export const senal = control.signal;
const activos = new Set();
const piezas = new Map();
const parada = new Error('Sistema detenido.');
const cancelar = () => control.abort(parada);

export async function preguntar(texto, oculta = false) {
  senal.throwIfAborted();
  if (oculta && !process.stdin.isTTY) throw new Error('Escriba la contraseña en una ventana interactiva.');
  // El eco y las secuencias de edición de readline se descartan, incluso al pegar texto.
  const salida = oculta ? new Writable({ write(_datos, _formato, fin) { fin(); } }) : process.stdout;
  const lector = createInterface({ input: process.stdin, output: salida, terminal: !!process.stdin.isTTY, historySize: 0 });
  const cierre = new AbortController();
  lector.once('SIGINT', cancelar);
  lector.once('close', () => cierre.abort());
  try {
    if (oculta) process.stdout.write(texto);
    return await lector.question(oculta ? '' : texto, { signal: AbortSignal.any([senal, cierre.signal]) });
  } catch (error) {
    if (cierre.signal.aborted) throw new Error('Se cerró la entrada. Operación cancelada.');
    throw error;
  } finally {
    lector.close();
    if (oculta) console.log();
  }
}

function guardarPID() {
  writeFileSync(archivoPID, JSON.stringify({ supervisor: process.pid, piezas: Object.fromEntries(piezas) }));
}

function detenerArboles() {
  const vivos = [...activos].filter(h => h.pid && h.exitCode === null && !h.signalCode);
  for (const h of vivos) {
    if (windows) {
      // Si el proceso ya salió, taskkill falla solo para ese árbol.
      const fin = spawnSync('taskkill', ['/PID', String(h.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      if (fin.error) h.kill('SIGKILL');
    } else {
      try { process.kill(-h.pid, 'SIGKILL'); } catch { h.kill('SIGKILL'); }
    }
  }
}

function lanzar(programa, args, opciones) {
  senal.throwIfAborted();
  const hijo = spawn(programa, args, { windowsHide: true, detached: !windows, ...opciones });
  activos.add(hijo);
  hijo.once('close', () => activos.delete(hijo));
  return hijo;
}

// Solo npm necesita el intérprete de Windows. Sus argumentos son constantes.
export function ejecutar(programa, args, { cwd = raiz, env = entornoBase(), silencio = false, timeout } = {}) {
  return new Promise((resolver, rechazar) => {
    const hijo = lanzar(programa, args, {
      cwd, env, shell: windows && programa === 'npm', timeout,
      stdio: silencio ? 'ignore' : ['ignore', 'pipe', 'pipe'],
    });
    let salida = '', errores = '';
    hijo.stdout?.on('data', datos => { salida += datos; });
    hijo.stderr?.on('data', datos => { errores = (errores + datos).slice(-3000); });
    hijo.once('error', rechazar);
    hijo.once('close', codigo => {
      if (senal.aborted) rechazar(senal.reason);
      else if (codigo === 0) resolver(salida.trim());
      else rechazar(new Error('Falló ' + programa + ' en ' + cwd + '. ' + (errores || salida.slice(-1500))));
    });
  });
}

export function abrir(programa, args = [], env = entornoBase()) {
  return new Promise((resolver, rechazar) => {
    // En Windows, detached evita que al salir del arranque se cierren Docker Desktop y el navegador.
    const hijo = spawn(programa, args, { detached: true, stdio: 'ignore', windowsHide: true, env });
    hijo.once('error', rechazar);
    hijo.once('spawn', () => { hijo.unref(); resolver(); });
  });
}

export function falloPieza(nombre, motivo) {
  const ruta = join(registros, nombre + '.log');
  let ultimas = '';
  try {
    // El sistema puede llevar días abierto. Leer solo el final del registro.
    const archivo = openSync(ruta, 'r');
    try {
      const tamano = fstatSync(archivo).size;
      const bloque = Buffer.alloc(Math.min(tamano, 64 * 1024));
      const leidos = readSync(archivo, bloque, 0, bloque.length, tamano - bloque.length);
      ultimas = bloque.toString('utf8', 0, leidos).trimEnd().split(/\r?\n/).slice(-20).join('\n');
    } finally {
      closeSync(archivo);
    }
  } catch { /* Puede fallar antes de crear el registro. */ }
  return new Error(nombre + ' ' + motivo + '. Registro en ' + ruta + '\n' + ultimas);
}

export function esParadaSolicitada(codigo) {
  return codigo === 3221225786; // STATUS_CONTROL_C_EXIT de Windows
}

export function iniciarPieza(nombre, cwd, args, env) {
  const archivo = openSync(join(registros, nombre + '.log'), 'w');
  try {
    const hijo = lanzar(process.execPath, ['--import', new URL('./vigilar.mjs', import.meta.url).href, ...args], {
      cwd, env, stdio: ['ignore', archivo, archivo, 'ipc'],
    });
    hijo.once('error', () => control.abort(falloPieza(nombre, 'no pudo arrancar')));
    hijo.once('close', (codigo, motivo) => {
      if (senal.aborted) return;
      if (esParadaSolicitada(codigo)) cancelar();
      else control.abort(falloPieza(nombre, 'terminó antes de tiempo (' + (codigo ?? motivo) + ')'));
    });
    piezas.set(nombre, hijo.pid);
    guardarPID();
  } finally {
    closeSync(archivo);
  }
}

// Se conserva el canal en exclusiva desde antes de preparar Docker hasta liberar todos los procesos.
// detener pide el cierre al dueño vivo. Nunca mata un PID viejo que Windows haya reasignado.
export async function supervisar(nombre, tarea) {
  validarComando(nombre);
  mkdirSync(registros, { recursive: true });
  const solicitudes = new Set();
  const servidor = createServer(socket => {
    socket.on('error', () => socket.destroy());
    socket.setTimeout(5000, () => socket.destroy());
    socket.once('data', datos => {
      if (nombre !== 'iniciar' || datos.toString() !== 'detener') return socket.end('Ocupado');
      socket.setTimeout(0);
      solicitudes.add(socket);
      control.abort(parada);
    });
  });
  try {
    servidor.listen(canal);
    await once(servidor, 'listening');
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    throw new Error('Hay otro arranque o reinicio de datos en curso. Use detener.cmd antes de continuar.');
  }
  for (const evento of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(evento, cancelar);
  senal.addEventListener('abort', detenerArboles, { once: true });
  process.once('exit', detenerArboles);
  try {
    if (nombre === 'iniciar') guardarPID();
    await tarea();
    senal.throwIfAborted();
  } catch (error) {
    const causa = senal.reason ?? error;
    if (causa !== parada) throw causa;
    console.log(parada.message);
  } finally {
    control.abort(parada);
    await Promise.all([...activos].map(h => new Promise(fin => h.once('close', fin))));
    rmSync(archivoPID, { force: true });
    for (const socket of solicitudes) socket.end('Detenido');
    servidor.close();
  }
}

export async function solicitarParada() {
  validarComando('detener');
  const socket = createConnection(canal);
  socket.setTimeout(30_000, () => socket.destroy(new Error('El arranque no confirmó el cierre.')));
  try {
    await once(socket, 'connect');
    socket.write('detener');
    const [dato] = await once(socket, 'data');
    if (dato.toString() !== 'Detenido') throw new Error('Se están reiniciando los datos.');
    console.log('Sistema detenido. Los contenedores y los datos se conservan.');
  } catch (error) {
    if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error;
    console.log('No hay un arranque abierto.');
  } finally {
    socket.destroy();
  }
}

export function informar(error) {
  process.exitCode = 1;
  console.error(error.message);
}
