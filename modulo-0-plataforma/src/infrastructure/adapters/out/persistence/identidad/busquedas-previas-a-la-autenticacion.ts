// Feature M0-001
// Consultas de identidad que ocurren antes de saber quién es el usuario (y por tanto su clínica).
// Cada una se identifica por un dato único en toda la plataforma o por un secreto. El verificador de
// aislamiento por `clinicaId` (pruebas) las deja pasar; cualquier otra consulta sin `clinicaId` falla.
export const BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION: readonly string[] = [
  // Inicio de sesión: el usuario se busca por id tras bloquear su fila por correo (FOR UPDATE).
  'Usuario.findUnique',
  // Inicio de sesión único: la cookie vet_sso (id secreto) y el código de un solo uso (hash).
  'SesionSso.findUnique',
  'CodigoAutorizacion.updateMany',
  'CodigoAutorizacion.findUnique',
];
