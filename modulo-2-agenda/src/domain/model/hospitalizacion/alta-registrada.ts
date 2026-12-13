// Feature M2-015
import type { DatosContexto } from '../shared/contexto';
import { fechaConOffset } from '../shared/fechas';
import { construirSobre, type SobreEvento } from '../shared/sobre-evento';
import type { MotivoAlta } from './alta';
import type { Hospitalizacion } from './hospitalizacion';
import type { NochesCobrables } from './noche-cobrable';

export interface AltaRegistradaDatos {
  hospitalizacionId: string;
  sedeId: string;
  ingresoEn: string;
  altaEn: string;
  motivoAlta: MotivoAlta;
  mascota: { mascotaId: string; nombre: string };
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: Hospitalizacion['tutorTipoDocumento'];
    numeroDocumento: string;
  };
  noches: NochesCobrables;
}

export function sobreDeAltaRegistrada(
  {
    clinicaId,
    zonaHoraria,
    correlacionId,
  }: Pick<DatosContexto, 'zonaHoraria' | 'correlacionId'> & { clinicaId: string },
  datos: Omit<AltaRegistradaDatos, 'ingresoEn' | 'altaEn'>,
  ingreso: Date,
  alta: Date,
): SobreEvento<AltaRegistradaDatos> {
  return construirSobre({
    tipoEvento: 'ALTA_REGISTRADA',
    moduloOrigen: 'AGENDA',
    clinicaId,
    zonaHoraria,
    correlacionId,
    ocurridoEn: alta,
    datos: {
      ...datos,
      ingresoEn: fechaConOffset(ingreso, zonaHoraria),
      altaEn: fechaConOffset(alta, zonaHoraria),
    },
  });
}
