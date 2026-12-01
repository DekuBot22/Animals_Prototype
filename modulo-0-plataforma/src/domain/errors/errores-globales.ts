// Feature BASE
// Feature M0-001
// Errores globales de la plataforma. Los códigos, el HTTP y el mensaje salen de
// `errores-globales.json` (generado del modelo SDD); aquí viven como constantes TypeScript para
// no leer el JSON en tiempo de ejecución. `RUTA_NO_ENCONTRADA` es la única extensión local:
// el plan exige un 404 con `ErrorApi` para rutas inexistentes y el JSON no le da código.
export const ERRORES_GLOBALES = {
  DATOS_INVALIDOS: {
    http: 400,
    mensaje: 'Uno o más datos no cumplen las reglas; revise los campos marcados.',
  },
  NO_AUTENTICADO: {
    http: 401,
    mensaje: 'Su sesión no es válida o venció; inicie sesión de nuevo.',
  },
  PROHIBIDO: {
    http: 403,
    mensaje: 'El rol del usuario no permite esta operación o el recurso no le corresponde.',
  },
  SEDE_NO_PERMITIDA: {
    http: 403,
    mensaje: 'No tiene acceso a la sede seleccionada.',
  },
  VERSION_EN_CONFLICTO: {
    http: 409,
    mensaje: 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
  },
  ERROR_INESPERADO: {
    http: 422,
    mensaje:
      'Ocurrió un error inesperado. Informe al soporte el identificador que aparece en el mensaje.',
  },
  PLATAFORMA_NO_DISPONIBLE: {
    http: 424,
    mensaje: 'Plataforma no respondió a tiempo. Intente de nuevo en unos segundos.',
  },
  PACIENTES_NO_DISPONIBLE: {
    http: 424,
    mensaje: 'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
  },
  FARMACIA_NO_DISPONIBLE: {
    http: 424,
    mensaje: 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.',
  },
} as const;

export type CodigoErrorGlobal = keyof typeof ERRORES_GLOBALES;

export const CODIGOS_NO_DISPONIBLE = [
  'PLATAFORMA_NO_DISPONIBLE',
  'PACIENTES_NO_DISPONIBLE',
  'FARMACIA_NO_DISPONIBLE',
] as const;

export type CodigoNoDisponible = (typeof CODIGOS_NO_DISPONIBLE)[number];

export const RUTA_NO_ENCONTRADA = {
  codigo: 'RUTA_NO_ENCONTRADA',
  http: 404,
  mensaje: 'La ruta solicitada no existe.',
} as const;
