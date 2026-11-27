// Feature BASE
import { construirSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { CLINICA_A } from './tokens';

export const CORRELACION = '99999999-9999-4999-8999-999999999999';

/** Ejemplo de `ATENCION_FINALIZADA` según contratos-integracion.md (recortado). */
export function sobreAtencionFinalizada(extra: Partial<SobreEvento> = {}): SobreEvento {
  return {
    ...construirSobre({
      tipoEvento: 'ATENCION_FINALIZADA',
      moduloOrigen: 'PACIENTES',
      clinicaId: CLINICA_A,
      zonaHoraria: 'America/Bogota',
      correlacionId: CORRELACION,
      ocurridoEn: new Date('2026-12-01T20:30:00Z'),
      datos: {
        atencionId: '55555555-5555-4555-8555-555555555555',
        tipo: 'CONSULTA',
        sedeId: '22222222-2222-4222-8222-222222222222',
        iniciadaEn: '2026-12-01T15:00:00-05:00',
        finalizadaEn: '2026-12-01T15:30:00-05:00',
        mascota: { mascotaId: '66666666-6666-4666-8666-666666666666', nombre: 'Rocky' },
        servicios: [
          {
            lineaId: '77777777-7777-4777-8777-777777777777',
            cantidad: '1.00',
            precioBase: '60000.00',
          },
        ],
        insumos: [],
      },
    }),
    ...extra,
  };
}
