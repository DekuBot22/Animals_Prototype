// Feature M0-001
// Genera (o reutiliza) el par RSA de desarrollo y muestra las líneas del `.env` de M0.
// El par queda en `.claves-dev/` (carpeta ignorada por git) con el mismo formato que `token-dev`:
// así los tokens de `token-dev` y los de M0 se validan con claves que tú controlas.
//
//   npm run claves:dev                       # crea .claves-dev/ si no existe y muestra las líneas
//   npm run claves:dev -- --claves ../otra   # otra carpeta
//
// Rotación: guarda la clave pública vigente como `JWT_PREVIOUS_PUBLIC_KEY_PEM` (con su kid en
// `JWT_PREVIOUS_KID`), genera un par nuevo en otra carpeta y cambia `JWT_PRIVATE_KEY_PEM` y `JWT_KID`.
import { resolve } from 'node:path';
import { cargarOCrearClaves, type ParClaves } from './token-dev';

const enUnaLinea = (pem: string): string => pem.trim().replace(/\r?\n/g, '\\n');

export function lineasEnv(par: ParClaves, kid: string): string[] {
  return [
    `JWT_PRIVATE_KEY_PEM="${enUnaLinea(par.privadaPem)}"`,
    `JWT_KID=${kid}`,
    '',
    '# Los otros cuatro servicios pueden validar con la clave pública en local (o con PLATAFORMA_JWKS_URL):',
    `PLATAFORMA_PUBLIC_KEY_PEM="${enUnaLinea(par.publicaPem)}"`,
  ];
}

function principal(): void {
  const argumentos = process.argv.slice(2);
  const indice = argumentos.indexOf('--claves');
  const carpeta = resolve(indice >= 0 ? (argumentos[indice + 1] ?? '.claves-dev') : '.claves-dev');
  const par = cargarOCrearClaves(carpeta);
  console.log(`# Claves en ${carpeta} (no se versionan). Agrega estas líneas al .env de M0:`);
  console.log(lineasEnv(par, 'vet-dev-1').join('\n'));
}

if (require.main === module) {
  try {
    principal();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
