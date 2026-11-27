// Feature M0-002
// Traduce lo leído de una clínica a lo que responde la API: fechas con el offset de la zona
// horaria de la clínica.
import type { FichaClinica } from '../../../domain/model/clinicas/ficha-clinica';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ClinicaVista,
  ResumenClinicaVista,
} from '../../../domain/ports/in/clinicas/consultar-clinicas.use-case';
import type { ResumenClinicaLeido } from '../../../domain/ports/out/clinicas/clinica.repository.port';

export function aResumenVista(leido: ResumenClinicaLeido): ResumenClinicaVista {
  return {
    clinicaId: leido.clinica.id,
    nombreComercial: leido.clinica.nombreComercial,
    nit: leido.clinica.nit,
    plan: leido.clinica.plan,
    estado: leido.clinica.estado,
    sedes: leido.sedesActivas,
    usuariosActivos: leido.usuariosActivos,
  };
}

export function aClinicaVista(ficha: FichaClinica): ClinicaVista {
  const { clinica } = ficha;
  return {
    ...aResumenVista({
      clinica,
      sedesActivas: ficha.sedesActivas,
      usuariosActivos: ficha.usuariosActivos,
    }),
    razonSocial: clinica.razonSocial,
    zonaHoraria: clinica.zonaHoraria,
    motivoSuspension: clinica.motivoSuspension,
    version: clinica.version,
    creadoEn: fechaConOffset(ficha.creadoEn, clinica.zonaHoraria),
    actualizadoEn: fechaConOffset(ficha.actualizadoEn, clinica.zonaHoraria),
  };
}
