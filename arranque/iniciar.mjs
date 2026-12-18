// Feature ARRANQUE
import { once } from 'node:events';
import { consultarArranque, esperarHasta } from '../integracion/soporte/http.mjs';
import { preparar } from '../integracion/soporte/preparar.mjs';
import {
  contrasenaValida, entornoPantalla, entornoServicio, entornoSiembra, modulos, pantallas, servicios, usuarios,
} from './configuracion.mjs';
import {
  comprobarDocker, comprobarPuertos, crearDemo, levantarContenedores, prepararDatos, prepararModulos,
} from './infraestructura.mjs';
import { abrir, ejecutar, falloPieza, informar, iniciarPieza, preguntar, senal, supervisar } from './procesos.mjs';

const incompleta = 'La demostración quedó incompleta. Para empezar de cero, use reiniciar-datos.cmd. ' +
  'Se borrarán todos los datos locales de la clínica.';

async function pedirContrasena() {
  console.log('Elija una contraseña para los seis usuarios. Debe tener al menos 10 caracteres, una letra y un número.');
  while (true) {
    const primera = await preguntar('Contraseña (no se mostrará): ', true);
    const segunda = await preguntar('Repítala: ', true);
    if (primera !== segunda) console.error('Las contraseñas no coinciden.');
    else if (!contrasenaValida(primera)) console.error('Use al menos 10 caracteres, una letra y un número.');
    else return primera;
  }
}

async function arrancar(i, pantalla = false) {
  const m = modulos[i];
  const nombre = pantalla ? m.nombre + '-pantalla' : m.nombre;
  const url = pantalla ? pantallas[i] : servicios[i] + '/health';
  if (pantalla) {
    iniciarPieza(nombre, m.frontend, ['node_modules/vite/bin/vite.js', '--port', String(m.pantalla), '--strictPort'],
      entornoPantalla(i));
  } else {
    iniciarPieza(nombre, m.ruta, ['dist/main.js'], entornoServicio(i));
  }
  try {
    await esperarHasta(limite => consultarArranque(url, limite, { esSalud: !pantalla }),
      { maxMs: 60_000, descripcion: 'Se esperaba ' + url, senal });
  } catch {
    senal.throwIfAborted();
    throw falloPieza(nombre, 'no respondió correctamente en ' + url);
  }
}

async function serviciosLocales() {
  console.log('Iniciando los servicios…');
  await arrancar(0);
  await Promise.all(modulos.slice(1).map((_, i) => arrancar(i + 1)));
}

async function primerArranque() {
  const definitiva = await pedirContrasena();
  const env = entornoSiembra();
  try {
    await crearDemo(async () => {
      await ejecutar(process.execPath, ['-r', 'ts-node/register', 'scripts/sembrar-superadmin.ts'], {
        cwd: modulos[0].ruta, env,
      });
      await serviciosLocales();
      // La contraseña elegida solo se entrega a M0 por HTTP. No imprimir cuerpos de respuesta.
      try {
        await preparar(servicios, env.SEED_SUPERADMIN_EMAIL, env.SEED_SUPERADMIN_PASSWORD, senal, { usuarios, definitiva });
      } catch (error) {
        throw new Error('Falló la preparación de la clínica' + (error.estado ? ' (HTTP ' + error.estado + ')' : '') + '.');
      }
    });
  } catch (error) {
    console.error(incompleta);
    throw error;
  }
}

function mostrarAccesos() {
  const filas = ['Plataforma', 'Pacientes', 'Agenda', 'Facturación y caja', 'Farmacia', 'Mailpit'];
  console.log('\nPantalla              Dirección');
  filas.forEach((nombre, i) => console.log(nombre.padEnd(21), pantallas[i] ?? 'http://localhost:8025'));
  console.log('\nUsuario               Correo');
  for (const { nombre, email } of Object.values(usuarios)) console.log(nombre.padEnd(21), email);
  console.log('\nMantenga abierta esta ventana. Para detener el sistema, pulse Ctrl+C o use detener.cmd.');
}

async function iniciar() {
  await comprobarDocker();
  await comprobarPuertos();
  await levantarContenedores();
  await prepararDatos();
  const estado = await prepararModulos();
  if (estado === 'incompleta') throw new Error(incompleta);
  if (estado === 'primero') await primerArranque();
  else await serviciosLocales();
  console.log('Iniciando las pantallas…');
  await Promise.all(modulos.map((_, i) => arrancar(i, true)));
  senal.throwIfAborted();
  mostrarAccesos();
  try {
    await abrir('rundll32.exe', ['url.dll,FileProtocolHandler', pantallas[0]]);
  } catch {
    console.error('Abra la plataforma en el navegador en ' + pantallas[0]);
  }
  if (!senal.aborted) await once(senal, 'abort');
}

await supervisar('iniciar', iniciar).catch(informar);
