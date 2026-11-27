// Feature M0-001
// Arma los claims del JWT y la respuesta de sesión (la comparten el inicio de sesión y el canje
// de código del inicio de sesión único). Una misma sesión sirve en todos los módulos (BR-001).
import type {
  ClaimsSesion,
  RespuestaSesion,
} from '../../../domain/model/identidad/respuesta-sesion';
import type { Usuario } from '../../../domain/model/identidad/usuario';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type { EmisorTokenPort } from '../../../domain/ports/out/identidad/emisor-token.port';

export function claimsDe(usuario: Usuario): ClaimsSesion {
  const tarjeta = usuario.tarjetaProfesional;
  return {
    sub: usuario.id,
    clinicaId: usuario.clinicaId,
    nombre: usuario.nombre,
    roles: usuario.roles,
    sedes: usuario.sedes,
    zonaHoraria: usuario.zonaHoraria,
    ...(usuario.roles.includes('VETERINARIO') && tarjeta ? { tarjetaProfesional: tarjeta } : {}),
    ...(usuario.debeCambiarContrasena ? { debeCambiarContrasena: true as const } : {}),
  };
}

export async function emitirSesion(
  usuario: Usuario,
  emisor: EmisorTokenPort,
  ahora: Date,
): Promise<RespuestaSesion> {
  const { token, expiraEn } = await emisor.emitir(claimsDe(usuario), ahora);
  return {
    tokenAcceso: token,
    tipo: 'Bearer',
    expiraEn: fechaConOffset(expiraEn, usuario.zonaHoraria),
    usuario: {
      usuarioId: usuario.id,
      nombre: usuario.nombre,
      clinicaId: usuario.clinicaId,
      roles: usuario.roles,
      sedes: usuario.sedes,
      debeCambiarContrasena: usuario.debeCambiarContrasena,
    },
  };
}
