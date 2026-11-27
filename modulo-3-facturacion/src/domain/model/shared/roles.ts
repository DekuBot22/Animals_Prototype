// Feature BASE
// Roles del plan de plataforma (sección Roles). Un usuario puede tener varios.
export const ROLES = [
  'SUPERADMIN',
  'ADMIN_CLINICA',
  'RECEPCIONISTA',
  'VETERINARIO',
  'CAJERO',
  'AUX_FARMACIA',
] as const;

export type Rol = (typeof ROLES)[number];
