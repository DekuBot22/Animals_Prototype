// Feature M2-015
import type { TramoParaLiquidar } from '../../src/domain/model/hospitalizacion/noche-cobrable';
import type { ContextoPeticionPort } from '../../src/domain/ports/out/contexto-peticion.port';
import type { TramoConsultado } from '../../src/domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { ESTANCIA_TABLERO, TRAMO_TABLERO } from './tablero-hospitalizacion';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from './tokens';

export const ZONA_ALTA = 'America/Bogota';
export const INGRESO_ALTA = new Date('2026-12-02T00:20:00-05:00');
export const AHORA_ALTA = new Date('2026-12-04T11:00:00-05:00');
export const CORRELACION_ALTA = '1b2c3d4e-5f6a-4b7c-8d8e-9f0a1b2c3d4e';

export const TRAMO_ALTA: TramoConsultado = {
  ...TRAMO_TABLERO,
  jaulaCodigo: 'G-03',
  tarifaNoche: '80000.00',
  desde: INGRESO_ALTA,
};
export const ESTANCIA_ALTA = {
  ...ESTANCIA_TABLERO,
  ingresoEn: INGRESO_ALTA,
  tramos: [TRAMO_ALTA],
};

export function contextoAlta(
  clinicaId = CLINICA_A,
  cambios: Partial<ReturnType<ContextoPeticionPort['obtener']>> = {},
): ContextoPeticionPort {
  const datos = {
    clinicaId,
    roles: ['VETERINARIO'],
    sedes: [SEDE_1, SEDE_2],
    sedeActiva: SEDE_1,
    zonaHoraria: ZONA_ALTA,
    usuarioId: USUARIO_1,
    nombre: 'Dra. Ana',
    correlacionId: CORRELACION_ALTA,
    ...cambios,
  };
  return { clinicaId: () => clinicaId, obtener: () => datos, obtenerOpcional: () => datos };
}

export function tramosConTraslado(
  desde: string,
  inicial: TramoParaLiquidar = TRAMO_ALTA,
): TramoParaLiquidar[] {
  const traslado = new Date(desde);
  return [
    { ...inicial, hasta: traslado },
    {
      tramoId: '3a5107b4-eaa9-4336-a443-b4475bb271b7',
      jaulaId: 'f797c5d7-555d-4d2f-989e-cbc34da58982',
      jaulaCodigo: 'UCI-01',
      area: 'UCI',
      tarifaNoche: '150000.00',
      categoriaImpuesto: 'EXENTO',
      desde: traslado,
      hasta: null,
    },
  ];
}
