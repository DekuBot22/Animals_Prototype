// Feature BASE
// Feature M4-012
// Feature M4-001
// Feature M4-002
// Feature M4-003
// Feature M4-004
// Feature M4-009
// Feature M4-011
// Roles de la plataforma (plan de plataforma) y las pantallas de M4 que ve cada uno. Cada feature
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

export interface PantallaM4 {
  ruta: string;
  titulo: string;
  /** Solo se resalta en su ruta exacta. */
  exacta?: boolean;
  /** Con alguno de estos roles se ve la pantalla. */
  roles: Rol[];
}

// Menú según el rol. La pantalla de una feature es de los roles que su spec nombra como actores.
export const PANTALLAS: PantallaM4[] = [
  // Feature M4-001: el administrador mantiene los proveedores.
  { ruta: '/configuracion/proveedores', titulo: 'Proveedores', roles: ['ADMIN_CLINICA'] },
  // Feature M4-002: el administrador mantiene el catálogo de productos.
  { ruta: '/configuracion/productos', titulo: 'Productos', roles: ['ADMIN_CLINICA'] },
  // Feature M4-003: el auxiliar de farmacia (y el administrador) registran la mercancía que llega.
  {
    ruta: '/inventario/entradas',
    titulo: 'Entradas de mercancía',
    roles: ['AUX_FARMACIA', 'ADMIN_CLINICA'],
  },
  // Feature M4-004: el auxiliar de farmacia (y el administrador) consultan existencias y kardex.
  {
    ruta: '/inventario',
    titulo: 'Existencias y kardex',
    exacta: true,
    roles: ['AUX_FARMACIA', 'ADMIN_CLINICA'],
  },
  // Feature M4-009: solo el auxiliar de farmacia dispensa (el administrador consulta por la API).
  { ruta: '/farmacia/recetas', titulo: 'Recetas por dispensar', roles: ['AUX_FARMACIA'] },
  // Feature M4-011: el auxiliar de farmacia (y el administrador) atienden las alertas de la sede.
  {
    ruta: '/inventario/alertas',
    titulo: 'Alertas',
    roles: ['AUX_FARMACIA', 'ADMIN_CLINICA'],
  },
  {
    ruta: '/compras/ordenes',
    titulo: 'Órdenes de compra',
    roles: ['ADMIN_CLINICA', 'AUX_FARMACIA'],
  },
];

export function pantallasDe(roles: readonly string[]): PantallaM4[] {
  return PANTALLAS.filter((pantalla) => pantalla.roles.some((rol) => roles.includes(rol)));
}

export function puedeVer(roles: readonly string[], ruta: string): boolean {
  return pantallasDe(roles).some((pantalla) => pantalla.ruta === ruta);
}
