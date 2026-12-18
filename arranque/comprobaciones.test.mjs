// Feature ARRANQUE
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { preparar } from '../integracion/soporte/preparar.mjs';
import {
  confirmaBorrado, contrasenaValida, entornoBase, entornoPantalla, entornoServicio, entornoSiembra,
  modulos, pantallas, raiz, requiereCompilar, servicios, usuarios,
} from './configuracion.mjs';
import {
  borrarDatos, crearDemo, estadoDemo, prepararDatos, prepararModulo, prepararModulos,
} from './infraestructura.mjs';
import { esParadaSolicitada } from './procesos.mjs';

test('El hijo lanzado con abrir() sigue vivo cuando termina el padre', {
  skip: process.platform !== 'win32' && 'El cierre por objeto de trabajo es propio de Windows',
}, async t => {
  const temporal = mkdtempSync(join(tmpdir(), 'prueba-abrir-'));
  const archivo = join(temporal, 'hijo.pid');
  t.after(() => rmSync(temporal, { recursive: true, force: true }));
  writeFileSync(archivo, '');
  const hijo = `
    import { writeFileSync } from 'node:fs';
    writeFileSync(process.argv[1], String(process.pid));
    setTimeout(() => {}, 60_000);
  `;
  const padre = `
    import { readFileSync } from 'node:fs';
    import { setTimeout as esperar } from 'node:timers/promises';
    import { abrir } from './arranque/procesos.mjs';
    const [archivo, hijo] = process.argv.slice(1);
    await abrir(process.execPath, ['--input-type=module', '-e', hijo, archivo]);
    while (!readFileSync(archivo, 'utf8')) await esperar(20);
  `;
  const salida = spawnSync(process.execPath, ['--input-type=module', '-e', padre, archivo, hijo], {
    cwd: raiz, env: entornoBase(), encoding: 'utf8', timeout: 10_000, windowsHide: true,
  });
  const pid = Number(readFileSync(archivo, 'utf8'));
  if (pid > 0) t.after(() => {
    try { process.kill(pid, 'SIGKILL'); } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  });
  assert.ifError(salida.error);
  assert.equal(salida.status, 0, salida.stderr);
  assert.ok(pid > 0, 'El hijo debe escribir su PID antes de que salga el padre');
  // Dar tiempo a Windows para terminar los procesos asociados al padre.
  await esperar(200);
  assert.ok(process.kill(pid, 0));
});

test('El código de Ctrl+C de Windows pide la parada y las demás salidas son inesperadas', () => {
  assert.equal(esParadaSolicitada(3221225786), true);
  for (const codigo of [0, 1, 3221225477, null]) assert.equal(esParadaSolicitada(codigo), false);
});

test('La contraseña cuenta caracteres Unicode y exige letra y dígito decimal', () => {
  for (const clave of ['abc123', 'ABCDEFGHIJ', '1234567890', '𐐀12345678']) assert.equal(contrasenaValida(clave), false);
  for (const clave of ['Árbol12345', 'abcdefghi٢', '𐐀123456789']) assert.equal(contrasenaValida(clave), true);
});

test('El entorno descarta contraseñas y variables heredadas de otras instalaciones', () => {
  const permitidas = {
    Path: 'ruta', HTTP_PROXY: 'a', HTTPS_PROXY: 'b', NO_PROXY: 'c', http_proxy: 'd', https_proxy: 'e', no_proxy: 'f',
    SystemDrive: 'C:', PROCESSOR_ARCHITECTURE: 'AMD64', NUMBER_OF_PROCESSORS: '8', ProgramW6432: 'programas',
    CommonProgramFiles: 'comunes', 'CommonProgramFiles(x86)': 'comunes86', CommonProgramW6432: 'comunes64',
    ALLUSERSPROFILE: 'perfiles', PUBLIC: 'publico', OS: 'Windows_NT', COMPUTERNAME: 'equipo',
  };
  const filtrado = entornoBase({
    ...permitidas, SEED_SUPERADMIN_PASSWORD: 'secreto', VITE_CLAVE: 'secreto', JWT_PRIVATE_KEY_PEM: 'secreto',
    DATABASE_URL: 'otra', RABBITMQ_URL: 'otro', NODE_OPTIONS: 'externo', COMPOSE_FILE: 'externo',
    npm_config_registry: 'externo', NPM_CONFIG_USERCONFIG: 'externo', JWT_KID: 'otro',
  });
  assert.deepEqual(filtrado, { ...permitidas, COMPOSE_DISABLE_ENV_FILE: '1' });
});

test('La contraseña definitiva no aparece en los valores de los diez procesos ni de la siembra', t => {
  const definitiva = 'Ejemplo98765';
  const anterior = process.env.SEED_SUPERADMIN_PASSWORD;
  t.after(() => {
    if (anterior === undefined) delete process.env.SEED_SUPERADMIN_PASSWORD;
    else process.env.SEED_SUPERADMIN_PASSWORD = anterior;
  });
  process.env.SEED_SUPERADMIN_PASSWORD = definitiva;
  const siembra = entornoSiembra();
  assert.match(siembra.SEED_SUPERADMIN_PASSWORD, /^Temporal9-/);
  assert.notEqual(siembra.SEED_SUPERADMIN_PASSWORD, entornoSiembra().SEED_SUPERADMIN_PASSWORD);
  const entornos = modulos.flatMap((_, i) => [entornoServicio(i), entornoPantalla(i)]);
  for (const env of [...entornos, siembra]) {
    assert.ok(!Object.values(env).some(valor => valor.includes(definitiva)));
  }
});

const bases = ['plataforma_local', 'pacientes_local', 'agenda_local', 'facturacion_local', 'farmacia_local'];
for (const [i, base] of bases.entries()) {
  test(base + ' usa conexiones, puertos y orígenes locales sin compartir secretos con la pantalla', () => {
    const servicio = entornoServicio(i);
    const pantalla = entornoPantalla(i);
    assert.equal(servicio.DATABASE_URL, 'postgresql://vet:vet@localhost:5432/' + base);
    assert.equal(servicio.RABBITMQ_URL, 'amqp://vet:vet@localhost:5672/local');
    assert.equal(servicio.PORT, String(3000 + i));
    assert.equal(servicio.CORS_ORIGIN, pantallas.join(','));
    assert.equal(servicio.RECORDATORIOS_ACTIVOS, 'true');
    assert.equal(servicio.SMTP_URL, 'smtp://127.0.0.1:1025');
    assert.equal(servicio.TRANSMISION_FE_ACTIVA, 'true');
    assert.equal(servicio.FE_PROVEEDOR, 'SIMULADOR');
    assert.equal(pantallas[i], 'http://localhost:' + (5170 + i));
    assert.equal(pantalla.BACKEND_URL, 'http://localhost:' + (3000 + i));
    assert.equal(pantalla.VITE_API_BASE_URL, '');
    assert.equal(pantalla.VITE_PLATAFORMA_URL, i ? servicios[0] : undefined);
    assert.equal(pantalla.VITE_PACIENTES_FRONTEND_URL, i === 2 ? pantallas[1] : undefined);
    assert.ok(!Object.keys(pantalla).some(k => /^(DATABASE_|RABBITMQ_|JWT_|SEED_)/.test(k)));
    assert.ok(!Object.keys(servicio).some(k => /PASSWORD|^SEED_/.test(k)));
    if (i === 0) {
      assert.equal(servicio.APPS_PERMITIDAS, 'http://localhost:5171,http://localhost:5172,http://localhost:5173,http://localhost:5174');
      assert.equal(servicio.URL_LOGIN, 'http://localhost:5170/login');
      assert.ok(servicio.JWT_PRIVATE_KEY_PEM && servicio.PLATAFORMA_PUBLIC_KEY_PEM);
      assert.ok(servicio.JWT_PRIVATE_KEY_PEM !== entornoServicio(0).JWT_PRIVATE_KEY_PEM);
    } else {
      assert.equal(servicio.PLATAFORMA_JWKS_URL, servicios[0] + '/.well-known/jwks.json');
      assert.equal(servicio.JWT_PRIVATE_KEY_PEM, undefined);
    }
    if (i === 1 || i === 3) assert.equal(servicio.FARMACIA_BASE_URL, 'http://localhost:3004');
    if (i === 2 || i === 3) assert.equal(servicio.PACIENTES_BASE_URL, 'http://localhost:3001');
    if (i === 1) assert.equal(servicio.AGENDA_FRONT_URL, 'http://localhost:5172');
    if (i === 2) {
      assert.equal(servicio.PLATAFORMA_BASE_URL, 'http://localhost:3000');
      assert.equal(servicio.PACIENTES_FRONT_URL, 'http://localhost:5171');
    }
    if (i === 3) assert.equal(servicio.FE_PIN_SOFTWARE, '12345');
  });
}

function moduloTemporal(t) {
  const ruta = mkdtempSync(join(tmpdir(), 'prueba-arranque-'));
  t.after(() => rmSync(ruta, { recursive: true, force: true }));
  for (const dir of ['src/capa', 'prisma', 'dist', 'frontend']) mkdirSync(join(ruta, dir), { recursive: true });
  const principal = join(ruta, 'dist/main.js');
  const fuente = join(ruta, 'src/capa/archivo.ts');
  const esquema = join(ruta, 'prisma/schema.prisma');
  for (const archivo of [fuente, esquema]) writeFileSync(archivo, '');
  const escribirCompilado = () => {
    writeFileSync(principal, '');
    utimesSync(principal, 2_000_000_000, 2_000_000_000);
  };
  return { ...modulos[0], ruta, frontend: join(ruta, 'frontend'), fuente, esquema, escribirCompilado };
}

test('Compila si falta dist/main.js o hay cambios anidados en src o prisma', t => {
  const m = moduloTemporal(t);
  assert.equal(requiereCompilar(m.ruta), true);
  m.escribirCompilado();
  assert.equal(requiereCompilar(m.ruta), false);
  for (const archivo of [m.fuente, m.esquema]) {
    utimesSync(archivo, 2_100_000_000, 2_100_000_000);
    assert.equal(requiereCompilar(m.ruta), true);
    utimesSync(archivo, 1_900_000_000, 1_900_000_000);
  }
});

test('Una instalación interrumpida se repite en el servicio y la pantalla aunque ya exista node_modules', async t => {
  const m = moduloTemporal(t);
  m.escribirCompilado();
  for (const ruta of [m.ruta, m.frontend]) mkdirSync(join(ruta, 'node_modules'));
  const instalaciones = [];
  await prepararModulo(m, async (programa, args, { cwd }) => {
    if (programa === 'npm' && args[0] === 'ci') instalaciones.push(cwd);
  });
  assert.deepEqual(instalaciones, [m.ruta, m.frontend]);
});

test('Instalar el servicio regenera Prisma aun con dist vigente. La pantalla se instala por separado', async t => {
  const m = moduloTemporal(t);
  m.escribirCompilado();
  const llamadas = [];
  const simular = async (programa, args, { cwd }) => {
    llamadas.push([cwd, programa === 'npm' ? args.join(' ') : args.slice(1).join(' ')]);
  };
  await prepararModulo(m, simular);
  assert.deepEqual(llamadas.splice(0), [[m.ruta, 'ci'], [m.ruta, 'generate'], [m.ruta, 'migrate deploy'], [m.frontend, 'ci']]);
  mkdirSync(join(m.ruta, 'node_modules'));
  writeFileSync(join(m.ruta, 'node_modules', '.package-lock.json'), '{}');
  await prepararModulo(m, simular);
  assert.deepEqual(llamadas.splice(0), [[m.ruta, 'migrate deploy'], [m.frontend, 'ci']]);
  mkdirSync(join(m.frontend, 'node_modules'));
  writeFileSync(join(m.frontend, 'node_modules', '.package-lock.json'), '{}');
  await prepararModulo(m, simular);
  assert.deepEqual(llamadas.splice(0), [[m.ruta, 'migrate deploy']]);
  utimesSync(m.fuente, 2_100_000_000, 2_100_000_000);
  await prepararModulo(m, simular);
  assert.deepEqual(llamadas, [[m.ruta, 'generate'], [m.ruta, 'migrate deploy'], [m.ruta, 'run build']]);
});

test('Solo se inicia una demostración nueva sin superadministrador ni marca', async () => {
  for (const [fila, esperado] of [
    ['f|', 'primero'], ['t|lista', 'lista'], ['t|', 'incompleta'], ['f|lista', 'incompleta'],
    ['f|preparando', 'incompleta'], ['t|preparando', 'incompleta'], ['t|borrando', 'incompleta'],
  ]) {
    assert.equal(await estadoDemo(async (base, sql) => {
      assert.equal(base, 'plataforma_local');
      assert.match(sql, /FROM usuario WHERE 'SUPERADMIN' = ANY\(roles\)/);
      assert.match(sql, /current_setting\('veterinaria.demo', true\)/);
      return fila;
    }), esperado);
  }
  await assert.rejects(estadoDemo(async () => ''), /comprobar/);
});

test('Una siembra fallida después del superadministrador no recibe la marca de fin', async () => {
  const marcas = [];
  const sql = async (base, sentencia) => {
    assert.equal(base, 'postgres');
    assert.match(sentencia, /^ALTER DATABASE plataforma_local SET veterinaria\.demo = '/);
    marcas.push(sentencia.split("'")[1]);
  };
  await assert.rejects(crearDemo(async () => { throw new Error('fallo simulado'); }, sql), /fallo simulado/);
  assert.deepEqual(marcas.splice(0), ['preparando']);
  await crearDemo(async () => marcas.push('sembrada'), sql);
  assert.deepEqual(marcas, ['preparando', 'sembrada', 'lista']);
});

test('Tras crear las bases, una migración fallida deja la marca intacta y reintenta antes de leer usuario', async t => {
  const m = moduloTemporal(t);
  const consultas = [];
  const sql = async (base, sentencia) => { consultas.push([base, sentencia]); return 'f|'; };
  const fallar = () => prepararModulo(m, async (_, args) => {
    if (args.includes('deploy')) throw new Error('fallo simulado');
  });
  await assert.rejects(prepararModulos(fallar, sql), /Falló la migración de plataforma_local/);
  assert.deepEqual(consultas, []);
  const migrados = [];
  assert.equal(await prepararModulos(async modulo => migrados.push(modulo.base), sql), 'primero');
  assert.deepEqual(migrados, bases);
  assert.equal(consultas.length, 1);
  assert.match(consultas[0][1], /^SELECT /);
});

test('Preparar conserva bases y vhost existentes y crea solo los locales que faltan', async () => {
  const acciones = [];
  const sql = async (_, ...sentencias) => { acciones.push(...sentencias); return bases.slice(1).join('\n'); };
  const conectar = existe => async () => async (metodo, ruta) => { acciones.push(metodo + ' ' + ruta); return existe; };
  await prepararDatos(sql, conectar(true));
  assert.deepEqual(acciones.splice(0), [
    'SELECT datname FROM pg_database', 'CREATE DATABASE plataforma_local',
    'CREATE EXTENSION IF NOT EXISTS pg_trgm', 'CREATE EXTENSION IF NOT EXISTS unaccent',
    'CREATE EXTENSION IF NOT EXISTS btree_gist', 'GET vhosts/local', 'PUT permissions/local/vet',
  ]);
  await prepararDatos(sql, conectar(false));
  assert.ok(acciones.includes('PUT vhosts/local'));
});

test('Solo BORRAR exacto confirma el reinicio', () => {
  for (const entrada of ['', 'borrar', 'BORRAR ', ' BORRAR', 'BORRAR TODO', 'sí']) assert.equal(confirmaBorrado(entrada), false);
  assert.equal(confirmaBorrado('BORRAR'), true);
});

test('El comando reiniciar-datos cancela con borrar en minúsculas sin llamar a Docker', t => {
  const temporal = mkdtempSync(join(tmpdir(), 'prueba-reinicio-'));
  t.after(() => rmSync(temporal, { recursive: true, force: true }));
  // Impedir que una regresión llegue a ejecutar Docker o abra Docker Desktop.
  const bloqueo = `
    import procesos from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    procesos.spawn = programa => {
      console.error('Ejecución inesperada de ' + programa);
      throw new Error('Proceso bloqueado por la prueba');
    };
    syncBuiltinESMExports();
  `;
  const salida = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(bloqueo), 'arranque/reiniciar-datos.mjs',
  ], {
    cwd: raiz, env: { ...entornoBase(), TMP: temporal, TEMP: temporal, TMPDIR: temporal },
    encoding: 'utf8', input: 'borrar\n', timeout: 5000, windowsHide: true,
  });
  assert.equal(salida.status, 0, salida.stderr);
  assert.equal(salida.stderr, '');
  assert.match(salida.stdout, /Escriba BORRAR para confirmar: Operación cancelada\. Los datos se conservan\.\s*$/);
});

test('Reiniciar marca el borrado, elimina solo el vhost local y deja plataforma para el final', async () => {
  const acciones = [];
  await borrarDatos(async (base, sentencia) => {
    assert.equal(base, 'postgres');
    acciones.push(sentencia);
    return '1';
  }, async () => async (metodo, ruta) => acciones.push(metodo + ' ' + ruta));
  assert.deepEqual(acciones.slice(1), [
    "ALTER DATABASE plataforma_local SET veterinaria.demo = 'borrando'", 'DELETE vhosts/local',
    ...bases.toReversed().map(base => 'DROP DATABASE IF EXISTS ' + base + ' WITH (FORCE)'),
  ]);
});

test('Un argumento desconocido muestra el uso y termina antes de iniciar nada', () => {
  const salida = spawnSync(process.execPath, ['arranque/iniciar.mjs', '--desconocido'], {
    cwd: raiz, env: entornoBase(), encoding: 'utf8', timeout: 5000, windowsHide: true,
  });
  assert.equal(salida.status, 1);
  assert.equal(salida.stdout, '');
  assert.equal(salida.stderr.trim(), 'Uso: node arranque/iniciar.mjs');
});

// A esta hora la suite elige Nairobi y la clínica local sigue en Bogotá.
async function simularPreparacion(t, demo) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T06:00:00Z') });
  const cuentas = new Map();
  const peticiones = [];
  const lotes = new Map();
  const crear = (rol, email) => {
    const cuenta = { rol, email, clave: 'Temporal9-' + rol, temporal: true };
    cuentas.set(email, cuenta);
    return { email, usuarioId: rol, contrasenaTemporal: cuenta.clave };
  };
  const superadmin = crear('SUPERADMIN', demo ? usuarios.SUPERADMIN.email : 'super@example.test');
  t.mock.method(globalThis, 'fetch', async (url, { method, body, headers }) => {
    const ruta = new URL(url).pathname;
    const datos = body && JSON.parse(body);
    peticiones.push({ ruta, datos });
    let status = method === 'POST' ? 201 : 200;
    let respuesta = {};
    if (ruta === '/auth/login') {
      const cuenta = cuentas.get(datos.email);
      assert.ok(cuenta && cuenta.clave === datos.contrasena);
      status = 200;
      respuesta = { tokenAcceso: cuenta.email, usuario: {
        usuarioId: cuenta.rol, roles: [cuenta.rol], debeCambiarContrasena: cuenta.temporal,
      } };
    } else if (ruta === '/auth/cambiar-contrasena') {
      const cuenta = cuentas.get(headers.Authorization.slice(7));
      assert.ok(cuenta.temporal && cuenta.clave === datos.contrasenaActual);
      cuenta.clave = datos.contrasenaNueva;
      cuenta.temporal = false;
      return new Response(null, { status: 204 });
    } else if (ruta === '/admin/clinicas') {
      respuesta = { clinicaId: 'clinica', sedeId: 'sede', administrador: crear('ADMIN_CLINICA', datos.administrador.email) };
    } else if (ruta === '/admin/usuarios') respuesta = crear(datos.roles[0], datos.email);
    else if (ruta === '/api/especies') respuesta = { items: [{ codigo: 'CANINO', especieId: 'canino' }] };
    else if (ruta === '/admin/servicios') respuesta = { servicioId: datos.codigo };
    else if (ruta === '/admin/plataforma/sincronizar') status = 200;
    else if (ruta === '/admin/productos') respuesta = { productoId: datos.codigo };
    else if (ruta === '/api/entradas') {
      for (const { productoId, codigoLote } of datos.items) {
        if (!lotes.has(productoId)) lotes.set(productoId, []);
        lotes.get(productoId).push({ codigoLote, loteId: codigoLote });
      }
    } else if (ruta.startsWith('/api/productos/')) respuesta = { lotes: lotes.get(ruta.split('/').at(-1)) };
    return Response.json(respuesta, { status });
  });
  const contexto = await preparar(servicios, superadmin.email, superadmin.contrasenaTemporal,
    new AbortController().signal, demo);
  assert.equal(cuentas.size, 6);
  assert.ok([...cuentas.values()].every(cuenta => !cuenta.temporal));
  assert.equal(peticiones.filter(p => p.ruta === '/auth/login').length, 12);
  assert.ok(!peticiones.some(p => /cajas|citas|mascotas|pacientes/.test(p.ruta)));
  const buscar = ruta => peticiones.find(p => p.ruta === ruta)?.datos;
  assert.deepEqual(peticiones.filter(p => p.ruta === '/admin/servicios').map(p => p.datos.codigo),
    demo ? ['CONSULTA', 'VACUNACION'] : ['INT-CON', 'INT-VAC']);
  return { cuentas, contexto, buscar, clinica: buscar('/admin/clinicas'),
    franjas: buscar('/admin/veterinarios/VETERINARIO/franjas').franjas };
}

test('Demostración por REST con seis contraseñas definitivas, lunes a sábado, sin festivo ni apertura de caja', async t => {
  const definitiva = 'Ejemplo98765';
  const { cuentas, clinica, franjas, buscar, contexto } = await simularPreparacion(t, { usuarios, definitiva });
  assert.equal(contexto, undefined);
  assert.equal(clinica.zonaHoraria, 'America/Bogota');
  assert.equal(clinica.razonSocial, 'Clínica Demo');
  assert.equal(clinica.primeraSede.nombre, 'Sede Principal');
  for (const [rol, { email }] of Object.entries(usuarios)) {
    assert.equal(cuentas.get(email).rol, rol);
    assert.ok(cuentas.get(email).clave === definitiva);
  }
  assert.deepEqual(franjas.map(f => f.diaSemana), [1, 2, 3, 4, 5, 6]);
  assert.ok(franjas.every(f => f.horaInicio === '08:00' && f.horaFin === '18:00'));
  assert.equal(buscar('/admin/recargos/FESTIVO'), undefined);
  assert.equal(buscar('/admin/festivos'), undefined);
});

test('Sin demo se mantienen el contexto de integración, la zona por hora y el festivo del 10 %', async t => {
  const { contexto, clinica, franjas, buscar } = await simularPreparacion(t);
  assert.equal(clinica.zonaHoraria, 'Africa/Nairobi');
  assert.equal(clinica.razonSocial, 'Clínica Integración SAS');
  assert.equal(clinica.primeraSede.nombre, 'Centro');
  assert.equal(clinica.administrador.email, 'admin-' + contexto.corrida + '@example.test');
  assert.equal(franjas.length, 7);
  assert.equal(contexto.recargoFestivo, '10.00');
  assert.equal(buscar('/admin/recargos/FESTIVO').porcentaje, '10.00');
  assert.equal(buscar('/admin/festivos').fecha, contexto.hoy);
  assert.equal(contexto.zonaHoraria, clinica.zonaHoraria);
  assert.ok(!('demo' in contexto) && !('senal' in contexto));
  assert.deepEqual(Object.keys(contexto.tokens).sort(), ['AUX_FARMACIA', 'CAJERO', 'RECEPCIONISTA', 'VETERINARIO']);
  assert.ok(contexto.lotes['MED-A'] && contexto.lotes['VAC-A']);
});
