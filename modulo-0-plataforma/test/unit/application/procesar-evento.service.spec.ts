// Feature BASE
import {
  DatosInvalidosError,
  DependenciaNoDisponibleError,
  ErrorDominio,
} from '../../../src/domain/errors/error-dominio';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../../support/dobles';
import { sobreAtencionFinalizada } from '../../support/sobres';

function montar() {
  const transaccion = new TransaccionMemoria();
  const eventos = new EventosProcesadosMemoria();
  transaccion.registrar(eventos);
  const advertencias: string[] = [];
  const servicio = new ProcesarEventoService(transaccion, eventos, {
    advertir: (m) => advertencias.push(m),
  });
  const efectos: string[] = [];
  const efecto = jest.fn(async (sobre) => {
    efectos.push(sobre.eventoId);
  });
  return { servicio, eventos, efecto, efectos, advertencias };
}

const opciones = {
  cola: 'agenda.atencion-finalizada',
  reintentos: 0,
  tipoEsperado: 'ATENCION_FINALIZADA',
};

describe('ProcesarEventoService (inbox)', () => {
  it('PROCESADO: aplica el efecto y deja evento_procesado en la misma transacción', async () => {
    const { servicio, eventos, efecto } = montar();
    const sobre = sobreAtencionFinalizada();

    const r = await servicio.procesar(JSON.stringify(sobre), opciones, efecto);

    expect(r).toMatchObject({ accion: 'ACK', estado: 'PROCESADO', duplicado: false });
    expect(efecto).toHaveBeenCalledTimes(1);
    expect(eventos.estadoDe(sobre.eventoId)).toBe('PROCESADO');
  });

  it('acepta el contenido como bytes', async () => {
    const { servicio, efecto } = montar();
    const r = await servicio.procesar(
      Buffer.from(JSON.stringify(sobreAtencionFinalizada())),
      opciones,
      efecto,
    );
    expect(r.accion).toBe('ACK');
  });

  it('idempotente: el mismo eventoId entregado dos veces aplica el efecto una sola vez', async () => {
    const { servicio, efecto } = montar();
    const contenido = JSON.stringify(sobreAtencionFinalizada());
    await servicio.procesar(contenido, opciones, efecto);
    const segundo = await servicio.procesar(contenido, opciones, efecto);
    expect(segundo).toMatchObject({ accion: 'ACK', duplicado: true });
    expect(efecto).toHaveBeenCalledTimes(1);
  });

  it('si el efecto falla, la transacción se revierte: no queda evento_procesado y se reintenta', async () => {
    const { servicio, eventos } = montar();
    const sobre = sobreAtencionFinalizada();
    const r = await servicio.procesar(JSON.stringify(sobre), opciones, async () => {
      throw new Error('deadlock');
    });
    expect(r).toEqual({ accion: 'REINTENTAR', intento: 1, motivo: 'deadlock' });
    expect(eventos.estadoDe(sobre.eventoId)).toBeUndefined();
  });

  it('cuenta los reintentos hasta 5 y el sexto fallo va a REVISION_MANUAL en la DLQ', async () => {
    const { servicio, eventos } = montar();
    const sobre = sobreAtencionFinalizada();
    const falla = async (): Promise<void> => {
      throw new Error('PostgreSQL caído');
    };
    for (let intento = 0; intento < 5; intento += 1) {
      const r = await servicio.procesar(
        JSON.stringify(sobre),
        { ...opciones, reintentos: intento },
        falla,
      );
      expect(r).toMatchObject({ accion: 'REINTENTAR', intento: intento + 1 });
    }
    const agotado = await servicio.procesar(
      JSON.stringify(sobre),
      { ...opciones, reintentos: 5 },
      falla,
    );
    expect(agotado).toEqual({
      accion: 'DLQ',
      estado: 'REVISION_MANUAL',
      codigoError: 'REINTENTOS_AGOTADOS',
      motivo: 'PostgreSQL caído',
    });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
  });

  it('un REVISION_MANUAL se puede reprocesar (reenvío desde la DLQ) y pasa a PROCESADO', async () => {
    const { servicio, eventos, efecto } = montar();
    const sobre = sobreAtencionFinalizada();
    await servicio.procesar(JSON.stringify(sobre), { ...opciones, reintentos: 5 }, async () => {
      throw new Error('x');
    });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');

    const r = await servicio.procesar(JSON.stringify(sobre), opciones, efecto);

    expect(r).toMatchObject({ accion: 'ACK', duplicado: false });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('PROCESADO');
  });

  it('RECHAZADO: un error de negocio no recuperable va directo a la DLQ sin reintentos', async () => {
    const { servicio, eventos } = marcar();
    function marcar() {
      return montar();
    }
    const sobre = sobreAtencionFinalizada();
    const r = await servicio.procesar(JSON.stringify(sobre), opciones, async () => {
      throw new ErrorDominio('CITA_NO_ENCONTRADA', 404, 'No existe la cita');
    });
    expect(r).toEqual({
      accion: 'DLQ',
      estado: 'RECHAZADO',
      codigoError: 'CITA_NO_ENCONTRADA',
      motivo: 'No existe la cita',
    });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('RECHAZADO');
    expect(eventos.filas.get(sobre.eventoId)).toMatchObject({ codigoError: 'CITA_NO_ENCONTRADA' });
  });

  it('un error de datos de dominio (400) también se rechaza', async () => {
    const { servicio } = montar();
    const r = await servicio.procesar(
      JSON.stringify(sobreAtencionFinalizada()),
      opciones,
      async () => {
        throw new DatosInvalidosError([{ campo: 'x', problema: 'y' }]);
      },
    );
    expect(r).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO', codigoError: 'DATOS_INVALIDOS' });
  });

  it('una dependencia caída (424) es transitoria: se reintenta', async () => {
    const { servicio } = montar();
    const r = await servicio.procesar(
      JSON.stringify(sobreAtencionFinalizada()),
      opciones,
      async () => {
        throw new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE');
      },
    );
    expect(r).toMatchObject({ accion: 'REINTENTAR', intento: 1 });
  });

  it('RECHAZADO: JSON ilegible (sin eventoId no hay nada que registrar)', async () => {
    const { servicio, eventos } = montar();
    const r = await servicio.procesar('{no es json', opciones, jest.fn());
    expect(r).toMatchObject({
      accion: 'DLQ',
      estado: 'RECHAZADO',
      codigoError: 'SOBRE_MALFORMADO',
    });
    expect(eventos.filas.size).toBe(0);
  });

  it('RECHAZADO: sobre inválido con eventoId se registra con el motivo', async () => {
    const { servicio, eventos, efecto } = montar();
    const sobre = { ...sobreAtencionFinalizada(), clinicaId: 'no-uuid' };
    const r = await servicio.procesar(JSON.stringify(sobre), opciones, efecto);
    expect(r).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO', codigoError: 'SOBRE_INVALIDO' });
    expect((r as { motivo: string }).motivo).toContain('clinicaId');
    expect(efecto).not.toHaveBeenCalled();
    expect(eventos.estadoDe(sobre.eventoId)).toBe('RECHAZADO');
  });

  it('RECHAZADO: un tipo de evento distinto al de la cola', async () => {
    const { servicio, efecto } = montar();
    const r = await servicio.procesar(
      JSON.stringify(sobreAtencionFinalizada({ tipoEvento: 'OTRO_EVENTO' })),
      opciones,
      efecto,
    );
    expect(r).toMatchObject({
      accion: 'DLQ',
      estado: 'RECHAZADO',
      codigoError: 'TIPO_EVENTO_NO_ESPERADO',
    });
    expect(efecto).not.toHaveBeenCalled();
  });

  it('si no se puede registrar el estado (BD caída) igual manda a la DLQ y avisa', async () => {
    const { servicio, eventos, advertencias } = montar();
    eventos.falla = true;
    const r = await servicio.procesar(
      JSON.stringify(sobreAtencionFinalizada({ clinicaId: 'x' })),
      opciones,
      jest.fn(),
    );
    expect(r).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO' });
    expect(advertencias).toHaveLength(1);
  });
});
