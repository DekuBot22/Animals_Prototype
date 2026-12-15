// Feature M3-002
// Feature M3-003
import {
  CalculadoraRecargo,
  type Recargo,
} from '../../../domain/model/configuracion/calculadora-recargo';
import {
  CATEGORIAS_SERVICIO,
  type CategoriaServicio,
} from '../../../domain/model/configuracion/regla-recargo';
import type { CalendarioFestivosPort } from '../../../domain/ports/out/configuracion/calendario-festivos.port';
import type { ReglaRecargoRepositoryPort } from '../../../domain/ports/out/configuracion/regla-recargo.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

const formatos = new Map<string, Intl.DateTimeFormat>();
function formatoDeZona(zonaHoraria: string) {
  let formato = formatos.get(zonaHoraria);
  if (!formato) {
    formato = new Intl.DateTimeFormat('en-US', {
      timeZone: zonaHoraria,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    });
    formatos.set(zonaHoraria, formato);
  }
  return formato;
}

// Una sola conversión da la fecha, el día de semana y la hora, incluso en zonas
// con desplazamientos históricos que no son múltiplos de un minuto.
function inicioLocal(instante: Date, zonaHoraria: string) {
  const formato = formatoDeZona(zonaHoraria);
  const partes = Object.fromEntries(formato.formatToParts(instante).map((p) => [p.type, p.value]));
  return {
    fecha: `${partes.year.padStart(4, '0')}-${partes.month}-${partes.day}`,
    hora: `${partes.hour}:${partes.minute}`,
    domingo: partes.weekday === 'Sun',
  };
}

export class RecargosService {
  constructor(
    private readonly reglas: ReglaRecargoRepositoryPort,
    private readonly calendario: CalendarioFestivosPort,
    private readonly transaccion: TransaccionPort,
  ) {}

  async recargo(
    clinicaId: string,
    categoriaServicio: CategoriaServicio,
    instante: Date,
    zonaHoraria: string,
    tx?: ContextoTransaccion,
  ): Promise<Recargo | null> {
    if (!CATEGORIAS_SERVICIO.includes(categoriaServicio)) return null;
    const local = inicioLocal(instante, zonaHoraria);
    const consultar = async (actual: ContextoTransaccion) => {
      const reglas = await this.reglas.listar(clinicaId, actual);
      const festivo =
        reglas.some(
          (r) =>
            r.tipo === 'FESTIVO' && r.activa && r.categoriasServicio.includes(categoriaServicio),
        ) && (await this.calendario.esFestivo(clinicaId, local.fecha, actual));
      return CalculadoraRecargo.calcular(
        reglas,
        categoriaServicio,
        local.hora,
        festivo,
        local.domingo,
      );
    };
    return tx ? consultar(tx) : this.transaccion.ejecutar(consultar);
  }
}
