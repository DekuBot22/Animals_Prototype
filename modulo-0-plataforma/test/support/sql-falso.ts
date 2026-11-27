// Feature BASE
// Doble de un cliente Prisma (o de su transacción) que solo registra el SQL crudo que recibe.
export interface LlamadaSql {
  tipo: 'executeRaw' | 'queryRaw';
  sql: string;
  valores: unknown[];
}

export function crearClienteSqlFalso(
  respuestas: { executeRaw?: number[]; queryRaw?: unknown[][] } = {},
) {
  const llamadas: LlamadaSql[] = [];
  const ejecuciones = [...(respuestas.executeRaw ?? [])];
  const consultas = [...(respuestas.queryRaw ?? [])];
  const normalizar = (strings: TemplateStringsArray): string =>
    strings.join('?').replace(/\s+/g, ' ').trim();
  const cliente = {
    $executeRaw: jest.fn(async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      llamadas.push({ tipo: 'executeRaw', sql: normalizar(strings), valores });
      return ejecuciones.length > 0 ? ejecuciones.shift()! : 1;
    }),
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      llamadas.push({ tipo: 'queryRaw', sql: normalizar(strings), valores });
      return consultas.length > 0 ? consultas.shift()! : [];
    }),
  };
  return {
    cliente,
    llamadas,
    tx: cliente as unknown as import('../../src/domain/ports/out/transaccion.port').ContextoTransaccion,
  };
}
