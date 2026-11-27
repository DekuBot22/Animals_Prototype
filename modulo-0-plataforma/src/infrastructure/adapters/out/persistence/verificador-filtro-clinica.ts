// Feature BASE
// Feature M0-001
// Middleware de verificación (se activa con `VERIFICAR_FILTRO_CLINICA=true`, en pruebas): lanza si
// una lectura, actualización o borrado de un modelo con `clinicaId` no filtra por `clinicaId`.
// Aísla a cada clínica (tenant): ningún repositorio puede olvidar el filtro.
const ACCIONES_CON_FILTRO = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'findUnique',
  'findUniqueOrThrow',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
  'groupBy',
]);

export interface ParametrosConsultaPrisma {
  model?: string;
  action: string;
  args?: { where?: unknown; [clave: string]: unknown } | undefined;
}

/**
 * Consultas `Modelo.accion` que una feature declara como previas a la autenticación (por ejemplo,
 * buscar al usuario por correo al iniciar sesión): aún no se conoce la clínica y el dato que se
 * busca es único en toda la plataforma o es un secreto. Se inyecta con este token; sin él, ninguna.
 */
export const BUSQUEDAS_SIN_CLINICA = Symbol('BUSQUEDAS_SIN_CLINICA');

export class FiltroClinicaOmitidoError extends Error {
  constructor(modelo: string, accion: string) {
    super(`La consulta ${modelo}.${accion} no filtra por clinicaId (aislamiento por clínica)`);
    this.name = 'FiltroClinicaOmitidoError';
  }
}

function contieneClinicaId(donde: unknown): boolean {
  if (typeof donde !== 'object' || donde === null) return false;
  const objeto = donde as Record<string, unknown>;
  if ('clinicaId' in objeto && objeto.clinicaId !== undefined) return true;
  // Claves únicas compuestas: `{ clinicaId_codigo: { clinicaId, codigo } }`.
  if (Object.keys(objeto).some((k) => k.startsWith('clinicaId_'))) return true;
  const grupos = ['AND', 'OR'] as const;
  return grupos.some((g) => {
    const valor = objeto[g];
    const lista = Array.isArray(valor) ? valor : valor ? [valor] : [];
    // En OR todas las ramas deben filtrar; en AND basta con una.
    return g === 'AND'
      ? lista.some(contieneClinicaId)
      : lista.length > 0 && lista.every(contieneClinicaId);
  });
}

export function crearVerificadorFiltroClinica(
  modelosConClinica: readonly string[],
  exentas: readonly string[] = [],
) {
  const modelos = new Set(modelosConClinica);
  const permitidas = new Set(exentas);
  return async (
    parametros: ParametrosConsultaPrisma,
    siguiente: (parametros: ParametrosConsultaPrisma) => Promise<unknown>,
  ): Promise<unknown> => {
    const { model, action } = parametros;
    if (model && permitidas.has(`${model}.${action}`)) return siguiente(parametros);
    if (model && modelos.has(model) && ACCIONES_CON_FILTRO.has(action)) {
      if (!contieneClinicaId(parametros.args?.where))
        throw new FiltroClinicaOmitidoError(model, action);
    }
    return siguiente(parametros);
  };
}
