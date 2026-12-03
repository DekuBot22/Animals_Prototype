// Feature M1-009
// Lo que reciben las reglas y los efectos de la finalización (puertos de extensión, regla 9 del plan
// de plataforma): la atención, la mascota, el tutor al iniciar, las líneas y quién finaliza. Las
// reglas lo reciben ANTES de congelar los precios (la atención sigue en BORRADOR y las líneas de
// servicio con `precioBase` nulo); los efectos, DESPUÉS (la atención ya FINALIZADA y los precios
// congelados). Solo lectura: lo que una extensión quiera cambiar lo cambia con sus propios puertos,
// dentro de la misma transacción.
import type { Mascota } from '../registro/mascota';
import type { Tutor } from '../registro/tutor';
import type { UsuarioAutenticado } from '../shared/claims-token';
import type { Atencion } from './atencion';
import type { LineaInsumo, LineaServicio } from './linea-servicio-insumo';

export interface ContextoFinalizacionAtencion {
  readonly atencion: Atencion;
  readonly mascota: Mascota;
  /** El tutor al iniciar la atención (`atencion.tutorId`). */
  readonly tutor: Tutor;
  /** Código de la especie de la mascota (catálogo de M1-001). */
  readonly especieCodigo: string;
  readonly servicios: readonly LineaServicio[];
  readonly insumos: readonly LineaInsumo[];
  readonly actor: UsuarioAutenticado;
  /** El instante de la finalización (el mismo del `ocurridoEn` del aviso). */
  readonly ahora: Date;
}
