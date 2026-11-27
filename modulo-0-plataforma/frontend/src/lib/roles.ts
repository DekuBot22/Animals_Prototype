// Feature M0-001
// Roles de la plataforma (plan de plataforma) y las pantallas de M0 que ve cada uno.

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

export interface PantallaM0 {
  ruta: string;
  titulo: string;
  rol: Rol;
}

// Menú según el rol: cada pantalla es de un solo rol (specs M0-002, M0-003 y M0-004).
export const PANTALLAS: PantallaM0[] = [
  { ruta: '/admin/clinicas', titulo: 'Clínicas suscritas', rol: 'SUPERADMIN' },
  { ruta: '/clinica', titulo: 'Mi clínica y sedes', rol: 'ADMIN_CLINICA' },
  { ruta: '/usuarios', titulo: 'Usuarios y roles', rol: 'ADMIN_CLINICA' },
];

export function pantallasDe(roles: readonly string[]): PantallaM0[] {
  return PANTALLAS.filter((pantalla) => roles.includes(pantalla.rol));
}

export function puedeVer(roles: readonly string[], ruta: string): boolean {
  return pantallasDe(roles).some((pantalla) => pantalla.ruta === ruta);
}
