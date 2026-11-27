// Feature BASE
// Claims del JWT que emite M0 (plan de plataforma, sección Autenticación): `sub`, `clinicaId`,
// `nombre`, `roles`, `sedes`, `zonaHoraria`, `tarjetaProfesional` (solo veterinarios) y `exp`.
import { NoAutenticadoError } from '../../errors/error-dominio';
import { esZonaHorariaValida, ZONA_HORARIA_POR_DEFECTO } from './fechas';
import { ROLES } from './roles';

export interface UsuarioAutenticado {
  usuarioId: string;
  /** Nulo solo para `SUPERADMIN` (operador del SaaS, sin clínica). */
  clinicaId: string | null;
  nombre: string;
  roles: string[];
  sedes: string[];
  zonaHoraria: string;
  tarjetaProfesional?: string;
}

function listaDeTexto(valor: unknown): string[] | null {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) return null;
  return valor.every((v) => typeof v === 'string' && v.trim() !== '') ? (valor as string[]) : null;
}

/** Traduce los claims ya verificados al usuario; lanza `NO_AUTENTICADO` si faltan o son inválidos. */
export function usuarioDesdeClaims(claims: unknown): UsuarioAutenticado {
  if (typeof claims !== 'object' || claims === null) throw new NoAutenticadoError();
  const c = claims as Record<string, unknown>;
  if (typeof c.sub !== 'string' || c.sub.trim() === '') throw new NoAutenticadoError();

  const roles = listaDeTexto(c.roles);
  const sedes = listaDeTexto(c.sedes);
  if (roles === null || sedes === null || roles.length === 0) throw new NoAutenticadoError();
  if (roles.some((rol) => !(ROLES as readonly string[]).includes(rol)))
    throw new NoAutenticadoError();

  const esSuperadmin = roles.includes('SUPERADMIN');
  const clinicaId =
    typeof c.clinicaId === 'string' && c.clinicaId.trim() !== '' ? c.clinicaId : null;
  if (clinicaId === null && !esSuperadmin) throw new NoAutenticadoError();

  const zonaHoraria =
    c.zonaHoraria === undefined || c.zonaHoraria === null
      ? ZONA_HORARIA_POR_DEFECTO
      : c.zonaHoraria;
  if (!esZonaHorariaValida(zonaHoraria)) throw new NoAutenticadoError();

  return {
    usuarioId: c.sub,
    clinicaId,
    nombre: typeof c.nombre === 'string' ? c.nombre : '',
    roles,
    sedes,
    zonaHoraria,
    ...(typeof c.tarjetaProfesional === 'string'
      ? { tarjetaProfesional: c.tarjetaProfesional }
      : {}),
  };
}
