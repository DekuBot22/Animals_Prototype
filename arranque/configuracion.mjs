// Feature ARRANQUE
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { claves } from '../integracion/soporte/infraestructura.mjs';

export const raiz = fileURLToPath(new URL('../', import.meta.url));
export const registros = join(tmpdir(), 'veterinaria-local');
export const modulos = ['plataforma', 'pacientes', 'agenda', 'facturacion', 'farmacia'].map((nombre, i) => {
  const ruta = join(raiz, 'modulo-' + i + '-' + nombre);
  return {
    nombre, ruta, frontend: join(ruta, 'frontend'), base: nombre + '_local',
    puerto: 3000 + i, pantalla: 5170 + i,
  };
});
export const servicios = modulos.map(m => 'http://localhost:' + m.puerto);
export const pantallas = modulos.map(m => 'http://localhost:' + m.pantalla);
export const usuarios = {
  SUPERADMIN: { nombre: 'Superadministrador', email: 'super@demo.test' },
  ADMIN_CLINICA: { nombre: 'Administración', email: 'admin@demo.test' },
  VETERINARIO: { nombre: 'Veterinario', email: 'vet@demo.test' },
  RECEPCIONISTA: { nombre: 'Recepción', email: 'recepcion@demo.test' },
  CAJERO: { nombre: 'Cajero', email: 'caja@demo.test' },
  AUX_FARMACIA: { nombre: 'Auxiliar de farmacia', email: 'farmacia@demo.test' },
};

// No propagar credenciales ni configuración de otra instalación a Node o Vite.
export function entornoBase(origen = process.env) {
  const sistema = /^(path|pathext|systemroot|windir|comspec|temp|tmp|tmpdir|home|userprofile|appdata|localappdata|programfiles(?:\(x86\))?|programdata|username|userdomain|homedrive|homepath|lang|lc_all|docker_(host|context|config|tls_verify|cert_path)|node_extra_ca_certs)$/i;
  const windows = /^(systemdrive|processor_architecture|number_of_processors|programw6432|commonprogramfiles(?:\(x86\))?|commonprogramw6432|allusersprofile|public|os|computername)$/i;
  const proxy = /^(https?|no)_proxy$/i;
  return { ...Object.fromEntries(Object.entries(origen).filter(([k]) => sistema.test(k) || windows.test(k) || proxy.test(k))),
    COMPOSE_DISABLE_ENV_FILE: '1' };
}

export function conexion(m) {
  return { ...entornoBase(), DATABASE_URL: 'postgresql://vet:vet@localhost:5432/' + m.base };
}

export function entornoSiembra() {
  const { nombre, email } = usuarios.SUPERADMIN;
  return {
    ...conexion(modulos[0]), SEED_SUPERADMIN_EMAIL: email, SEED_SUPERADMIN_NOMBRE: nombre,
    SEED_SUPERADMIN_PASSWORD: 'Temporal9-' + randomUUID(),
  };
}

export function entornoServicio(i) {
  const m = modulos[i];
  return {
    ...conexion(m), PORT: String(m.puerto), CORS_ORIGIN: pantallas.join(','),
    RABBITMQ_URL: 'amqp://vet:vet@localhost:5672/local',
    ...(i === 0 ? { ...claves(), APPS_PERMITIDAS: pantallas.slice(1).join(','), URL_LOGIN: pantallas[0] + '/login' }
      : { PLATAFORMA_JWKS_URL: servicios[0] + '/.well-known/jwks.json' }),
    PLATAFORMA_BASE_URL: servicios[0], PACIENTES_BASE_URL: servicios[1], FARMACIA_BASE_URL: servicios[4],
    AGENDA_FRONT_URL: pantallas[2], PACIENTES_FRONT_URL: pantallas[1],
    SMTP_URL: 'smtp://127.0.0.1:1025', RECORDATORIOS_ACTIVOS: 'true',
    FARMACIA_SMTP_HOST: '127.0.0.1', FARMACIA_SMTP_PORT: '1025',
    TRANSMISION_FE_ACTIVA: 'true', FE_PROVEEDOR: 'SIMULADOR', FE_PIN_SOFTWARE: '12345',
  };
}

export function entornoPantalla(i) {
  return {
    // Vite no debe cerrar el servidor al recibir el fin de la entrada estándar del hijo.
    ...entornoBase(), CI: 'true', BACKEND_URL: servicios[i], VITE_API_BASE_URL: '',
    ...(i !== 0 && { VITE_PLATAFORMA_URL: servicios[0] }),
    ...(i === 2 && { VITE_PACIENTES_FRONTEND_URL: pantallas[1] }),
  };
}

// Misma regla Unicode que ContrasenaPolicy de M0, incluso antes de instalar sus dependencias.
export function contrasenaValida(valor) {
  return [...valor].length >= 10 && /\p{L}/u.test(valor) && /\p{Nd}/u.test(valor);
}

export function confirmaBorrado(respuesta) {
  return respuesta === 'BORRAR';
}

export function requiereCompilar(ruta) {
  const principal = join(ruta, 'dist', 'main.js');
  if (!existsSync(principal)) return true;
  const referencia = statSync(principal).mtimeMs;
  function cambio(directorio) {
    if (statSync(directorio).mtimeMs > referencia) return true;
    return readdirSync(directorio, { withFileTypes: true }).some(entrada => {
      const archivo = join(directorio, entrada.name);
      return entrada.isDirectory() ? cambio(archivo) : statSync(archivo).mtimeMs > referencia;
    });
  }
  return cambio(join(ruta, 'src')) || cambio(join(ruta, 'prisma'));
}

export function validarComando(nombre) {
  if (process.argv.length !== 2) throw new Error('Uso: node arranque/' + nombre + '.mjs');
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Se necesita Node 22 o superior.');
}
