// Feature M3-005
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import type { ConsumidorBase } from '../../src/infrastructure/adapters/in/messaging/consumidor-base';
import { CanalFalso, mensajeFalso } from './amqp-falso';
import { RAIZ } from './fuentes';
import { LiquidarEstanciaHospitalariaService } from '../../src/application/services/cargos/liquidar-estancia-hospitalaria.service';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AltaRegistradaConsumer } from '../../src/infrastructure/adapters/in/messaging/cargos/alta-registrada.consumer';
import type { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import type { EventoProcesadoPort } from '../../src/domain/ports/out/evento-procesado.port';
import { EventosProcesadosMemoria, TransaccionMemoria } from './dobles';

interface DatosAlta {
  hospitalizacionId: string;
  sedeId: string;
  ingresoEn: string;
  altaEn: string;
  motivoAlta: string;
  mascota: { mascotaId: string; nombre: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  noches: Array<{
    fecha: string;
    tramoId: string;
    jaulaId: string;
    jaulaCodigo: string;
    area: string;
    tarifaNoche: string;
    categoriaImpuesto: string;
  }>;
}

const copia = readFileSync(
  join(
    RAIZ,
    'features/005-liquidar-estancia-hospitalaria/2-technical/contracts/evento-ALTA_REGISTRADA.md',
  ),
  'utf8',
);
export function avisoAlta(): SobreEvento<DatosAlta> {
  return JSON.parse(copia.split('```json')[1].split('```')[0]);
}

export function trasladar(aviso: ReturnType<typeof avisoAlta>) {
  Object.assign(aviso.datos.noches[1], {
    tramoId: randomUUID(),
    jaulaId: randomUUID(),
    jaulaCodigo: 'UCI-01',
    area: 'UCI',
    tarifaNoche: '150000.00',
    categoriaImpuesto: 'REDUCIDA',
  });
}

export async function entregar(consumidor: ConsumidorBase, sobre: unknown) {
  const canal = new CanalFalso();
  await consumidor.manejarMensaje(
    canal as unknown as ConfirmChannel,
    mensajeFalso(sobre) as ConsumeMessage,
  );
  return canal;
}

export function prepararAlta() {
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  const reclamar = jest.spyOn(eventos as EventoProcesadoPort, 'reclamar');
  const estancia = jest.fn().mockResolvedValue(true);
  const cargos = jest.fn().mockResolvedValue(undefined);
  const consumidor = new AltaRegistradaConsumer(
    {} as ConexionRabbit,
    new ProcesarEventoService(transaccion, eventos),
    new ContextoPeticionService(),
    new LiquidarEstanciaHospitalariaService({ insertar: estancia }, { insertar: cargos }),
  );
  return {
    eventos,
    reclamar,
    estancia,
    cargos,
    enviar: (sobre: unknown) => entregar(consumidor, sobre),
  };
}
