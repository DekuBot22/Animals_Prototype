// Feature M3-008
import { RegistrarVentaDeMostradorService } from '../../src/application/services/caja/registrar-venta-de-mostrador.service';
import type { VentaMostrador } from '../../src/domain/model/caja/venta-mostrador';
import type { VentaMostradorRepositoryPort } from '../../src/domain/ports/out/caja/venta-mostrador.repository.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { cajaEnMemoria } from './caja';
import { relojFijo } from './configuracion-fiscal';
import { OutboxMemoria, type TransaccionMemoria } from './dobles';
import { alimento, farmaciaSimulada } from './farmacia';
import type { AlmacenFacturas } from './facturar-cuenta';
import { CLINICA_A, SEDE_1, USUARIO_1 } from './tokens';

export const tx = { __tipo: 'ContextoTransaccion' } as const;

export const bolsa = {
  ...alimento,
  precioBase: '85000.00',
  existenciaSede: '10.00',
  unidad: 'BOLSA',
};
export const item = { productoId: bolsa.productoId, cantidad: '2' };
export const pedido = { items: [item] };
export const contextoVenta = {
  clinicaId: CLINICA_A,
  sedeActiva: SEDE_1,
  usuarioId: USUARIO_1,
  roles: ['CAJERO'],
  sedes: [SEDE_1],
  zonaHoraria: 'America/Bogota',
  correlacionId: '3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f6a',
};
export function ventaSimulada(datos = contextoVenta, ahora = relojFijo) {
  const contexto = new ContextoPeticionService();
  const farmacia = farmaciaSimulada();
  farmacia.obtenerProducto.mockResolvedValue(bolsa);
  const actual = jest.fn().mockResolvedValue({ sesionCajaId: USUARIO_1, sedeId: datos.sedeActiva });
  const ventas: jest.Mocked<VentaMostradorRepositoryPort> = {
    bloquearAbierta: jest.fn().mockResolvedValue(true),
    insertarCargos: jest.fn().mockResolvedValue(undefined),
    insertar: jest.fn().mockResolvedValue(ahora()),
  };
  const emitir = jest.fn().mockResolvedValue({
    facturaId: SEDE_1,
    numero: 'FE-1',
    total: '202300.00',
    saldo: '202300.00',
  });
  const agregar = jest.fn().mockResolvedValue(undefined);
  const ejecutar = jest.fn((trabajo) => trabajo(tx));
  const servicio = new RegistrarVentaDeMostradorService(
    contexto,
    { ejecutar },
    { actual },
    farmacia,
    ventas,
    { emitir },
    new FabricaSobres(contexto),
    { agregar },
    { ahora },
  );
  const vender = (solicitud: Parameters<typeof servicio.registrar>[0] = pedido) =>
    contexto.iniciar(datos, () => servicio.registrar(solicitud));
  return { vender, actual, farmacia, ventas, emitir, agregar, ejecutar };
}

export function ventasEnMemoria(
  almacen: AlmacenFacturas,
  transaccion: TransaccionMemoria,
  ahora: () => Date,
) {
  const caja = cajaEnMemoria(ahora);
  const filas: VentaMostrador[] = [];
  const outbox = new OutboxMemoria();
  transaccion.registrar(outbox);
  transaccion.registrar({
    guardar() {
      const largo = filas.length;
      return () => {
        filas.length = largo;
      };
    },
  });
  const acceso: VentaMostradorRepositoryPort = {
    async bloquearAbierta(clinica, cajero, sede, id) {
      const abierta = await caja.acceso.actual(clinica, cajero);
      return abierta?.sedeId === sede && abierta.sesionCajaId === id;
    },
    async insertarCargos(clinicaId, cargos) {
      for (const cargo of cargos)
        almacen.agregarCargo(clinicaId, { ...cargo, fechaServicio: ahora() });
    },
    async insertar(venta) {
      filas.push(venta);
      return ahora();
    },
  };
  return { filas, acceso, caja, outbox };
}
