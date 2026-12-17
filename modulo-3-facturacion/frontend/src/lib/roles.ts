// Feature BASE
// Feature M3-001
// Feature M3-002
// Feature M3-003
// Feature M3-010
// Feature M3-011
// Feature M3-008
// Feature M3-013
// Roles de la plataforma (plan de plataforma) y las pantallas de M3 que ve cada uno. Cada feature
// con pantalla agrega la suya a `PANTALLAS`.

export const ROLES_DE_CLINICA = [
  'ADMIN_CLINICA',
  'RECEPCIONISTA',
  'VETERINARIO',
  'CAJERO',
  'AUX_FARMACIA',
] as const;

export type RolDeClinica = (typeof ROLES_DE_CLINICA)[number];
export type Rol = 'SUPERADMIN' | RolDeClinica;

export const ETIQUETA_ROL: Record<string, string> = {
  SUPERADMIN: 'Superadministrador',
  ADMIN_CLINICA: 'Administrador de clínica',
  RECEPCIONISTA: 'Recepcionista',
  VETERINARIO: 'Veterinario',
  CAJERO: 'Cajero',
  AUX_FARMACIA: 'Auxiliar de farmacia',
};

export function etiquetaRol(rol: string): string {
  return ETIQUETA_ROL[rol] ?? rol;
}

export interface PantallaM3 {
  ruta: string;
  titulo: string;
  /** Solo se resalta en su ruta exacta. */
  exacta?: boolean;
  /** Con alguno de estos roles se ve la pantalla. */
  roles: Rol[];
}

// Menú según el rol. La pantalla de una feature es de los roles que su spec nombra como actores.
export const RUTA_CONFIGURACION_FISCAL = '/configuracion/facturacion';
export const RUTA_RECARGOS = '/configuracion/recargos';
export const RUTA_FESTIVOS = '/configuracion/festivos';
export const RUTA_CUENTAS = '/caja/cuentas';

export const RUTA_CAJA = '/caja';
export const RUTA_VENTA = '/caja/venta';
export const RUTA_ARQUEOS = '/caja/arqueos';
export const RUTA_TRANSMISIONES = '/caja/transmisiones';

export const PANTALLAS: PantallaM3[] = [
  { ruta: RUTA_CONFIGURACION_FISCAL, titulo: 'Impuestos y facturación', roles: ['ADMIN_CLINICA'] },
  { ruta: RUTA_RECARGOS, titulo: 'Recargos nocturno y festivo', roles: ['ADMIN_CLINICA'] },
  { ruta: RUTA_FESTIVOS, titulo: 'Calendario de festivos', roles: ['ADMIN_CLINICA'] },
  { ruta: RUTA_CUENTAS, titulo: 'Cuentas por facturar', roles: ['CAJERO', 'ADMIN_CLINICA'] },
  { ruta: RUTA_CAJA, titulo: 'Mi caja', roles: ['CAJERO'], exacta: true },
  { ruta: RUTA_VENTA, titulo: 'Venta de mostrador', roles: ['CAJERO'] },
  { ruta: RUTA_ARQUEOS, titulo: 'Arqueos de caja', roles: ['ADMIN_CLINICA'] },
  { ruta: RUTA_TRANSMISIONES, titulo: 'Transmisiones', roles: ['ADMIN_CLINICA'] },
];

export function pantallasDe(roles: readonly string[]): PantallaM3[] {
  return PANTALLAS.filter((pantalla) => pantalla.roles.some((rol) => roles.includes(rol)));
}

export function puedeVer(roles: readonly string[], ruta: string): boolean {
  return pantallasDe(roles).some((pantalla) => pantalla.ruta === ruta);
}
