// Feature BASE
// Feature M2-006
// Feature M2-005
// Feature M2-001
// Feature M2-002
// Feature M2-008
// Feature M2-009
// Feature M2-012
// Feature M2-013
// Roles de la plataforma (plan de plataforma) y las pantallas de M2 que ve cada uno. Cada feature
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

export interface PantallaM2 {
  ruta: string;
  titulo: string;
  /** Solo se resalta en su ruta exacta. */
  exacta?: boolean;
  /** Con alguno de estos roles se ve la pantalla. */
  roles: Rol[];
}

// Menú según el rol. La pantalla de una feature es de los roles que su spec nombra como actores.
export const RUTA_HORARIOS = '/configuracion/horarios';
export const RUTA_JAULAS = '/configuracion/jaulas';

export const RUTA_AGENDA = '/agenda';
export const RUTA_AGENDAR_CITA = '/agenda/nueva';
export const RUTA_RECEPCION = '/recepcion';
export const RUTA_SALA_ESPERA = '/sala-espera';
export const RUTA_TABLERO_HOSPITALIZACION = '/hospitalizacion';
export const RUTA_INGRESO_HOSPITALIZACION = '/hospitalizacion/ingreso';

export function puedeProgramarCitas(roles: readonly string[]): boolean {
  return roles.includes('RECEPCIONISTA') || roles.includes('ADMIN_CLINICA');
}

export const PANTALLAS: PantallaM2[] = [
  { ruta: RUTA_HORARIOS, titulo: 'Horarios de veterinarios', roles: ['ADMIN_CLINICA'] },
  { ruta: RUTA_JAULAS, titulo: 'Jaulas y tarifas', roles: ['ADMIN_CLINICA'] },
  {
    ruta: RUTA_AGENDAR_CITA,
    titulo: 'Agendar cita',
    roles: ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO'],
  },
  {
    ruta: RUTA_AGENDA,
    titulo: 'Agenda',
    exacta: true,
    roles: ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO'],
  },
  { ruta: RUTA_RECEPCION, titulo: 'Llegadas del día', roles: ['RECEPCIONISTA', 'ADMIN_CLINICA'] },
  {
    ruta: RUTA_SALA_ESPERA,
    titulo: 'Sala de espera',
    roles: ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO'],
  },
  {
    ruta: RUTA_TABLERO_HOSPITALIZACION,
    titulo: 'Tablero de hospitalización',
    exacta: true,
    roles: ['VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA'],
  },
  {
    ruta: RUTA_INGRESO_HOSPITALIZACION,
    titulo: 'Ingreso a hospitalización',
    roles: ['VETERINARIO'],
  },
];

export function pantallasDe(roles: readonly string[]): PantallaM2[] {
  return PANTALLAS.filter((pantalla) => pantalla.roles.some((rol) => roles.includes(rol))).map(
    (pantalla) =>
      pantalla.ruta === RUTA_AGENDAR_CITA && !puedeProgramarCitas(roles)
        ? { ...pantalla, titulo: 'Registrar urgencia' }
        : pantalla,
  );
}

export function puedeVer(roles: readonly string[], ruta: string): boolean {
  return pantallasDe(roles).some((pantalla) => pantalla.ruta === ruta);
}
