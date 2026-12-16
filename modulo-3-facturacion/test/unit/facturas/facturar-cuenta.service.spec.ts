// Feature M3-010
// Feature M3-008
import { CONSUMIDOR_FINAL } from '../../../src/domain/model/facturas/adquiriente-factura';
import { NumeracionService } from '../../../src/application/services/configuracion/numeracion.service';
import { TarifasImpuestoService } from '../../../src/application/services/configuracion/tarifas-impuesto.service';
import { CuentasPorFacturarService } from '../../../src/application/services/facturas/cuentas-por-facturar.service';
import { EmisionFacturaService } from '../../../src/application/services/facturas/emision-factura.service';
import { FacturarCuentaService } from '../../../src/application/services/facturas/facturar-cuenta.service';
import { CargoNoEncontradoError } from '../../../src/domain/errors/cargo-no-encontrado.error';
import { CargoNoPendienteError } from '../../../src/domain/errors/cargo-no-pendiente.error';
import { CargosDeOtroTutorError } from '../../../src/domain/errors/cargos-de-otro-tutor.error';
import { ConfiguracionFiscalIncompletaError } from '../../../src/domain/errors/configuracion-fiscal-incompleta.error';
import { CuentaSinCargosError } from '../../../src/domain/errors/cuenta-sin-cargos.error';
import { DatosAdquirienteIncompletosError } from '../../../src/domain/errors/datos-adquiriente-incompletos.error';
import {
  DatosInvalidosError,
  DependenciaNoDisponibleError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { FacturaNoEncontradaError } from '../../../src/domain/errors/factura-no-encontrada.error';
import { HospitalizacionEnCursoError } from '../../../src/domain/errors/hospitalizacion-en-curso.error';
import { SinResolucionVigenteError } from '../../../src/domain/errors/sin-resolucion-vigente.error';
import { TutorNoEncontradoError } from '../../../src/domain/errors/tutor-no-encontrado.error';
import type { DatosContexto } from '../../../src/domain/model/shared/contexto';
import type { ContextoPeticionPort } from '../../../src/domain/ports/out/contexto-peticion.port';
import type { EfectoEmisionDocumento } from '../../../src/domain/ports/out/facturas/efecto-emision-documento.port';
import { HOY, relojFijo } from '../../support/configuracion-fiscal';
import {
  cargoDe,
  datosEnMemoria,
  MASCOTA_MAX,
  OTRO_TUTOR_ID,
  productoExcluido,
  SEDE_OTRA,
  TUTOR_ID,
} from '../../support/facturar-cuenta';
import { pacientesSimulados, tutor } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

const OTRA_CLINICA = '99999999-9999-4999-8999-999999999999';
const HOSPITALIZACION = '4f8a6c61-0b1d-4b8e-9a4b-6d0c2f7b1a10';
const reloj = { ahora: relojFijo };

async function armar(
  opciones: {
    electronica?: boolean;
    configurada?: boolean;
    contexto?: Partial<DatosContexto>;
    efectos?: EfectoEmisionDocumento[];
    liquidada?: boolean;
  } = {},
) {
  const { fiscal, almacen, transaccion, configurarClinica } = datosEnMemoria(reloj);
  if (opciones.configurada !== false) {
    await configurarClinica(CLINICA_A, { electronica: opciones.electronica });
  }
  const datos: DatosContexto = {
    clinicaId: CLINICA_A,
    usuarioId: USUARIO_1,
    roles: ['CAJERO'],
    sedes: [SEDE_1],
    sedeActiva: SEDE_1,
    zonaHoraria: 'America/Bogota',
    correlacionId: 'c-1',
    ...opciones.contexto,
  };
  const contexto: ContextoPeticionPort = {
    obtener: () => datos,
    obtenerOpcional: () => datos,
    clinicaId: () => CLINICA_A,
  };
  const tarifas = new TarifasImpuestoService(
    contexto,
    fiscal.accesoEmisor,
    fiscal.accesoTarifa,
    fiscal.accesoNumeracion,
    transaccion,
    reloj,
  );
  const numeracion = new NumeracionService(fiscal.accesoNumeracion, contexto);
  const cargos = almacen.accesoCargos();
  const facturas = almacen.accesoFacturas();
  const lineas = almacen.accesoLineas();
  const estancias = { liquidada: jest.fn().mockResolvedValue(opciones.liquidada ?? false) };
  const efectos = opciones.efectos ?? [];
  const pacientes = pacientesSimulados();
  // M1 se consulta fuera de la transacción: la prueba anota cuántas se habían abierto.
  const transaccionesAlConsultarM1: number[] = [];
  pacientes.obtenerTutor.mockImplementation(async () => {
    transaccionesAlConsultarM1.push(transaccion.opcionesUsadas.length);
    return tutor;
  });
  const emision = new EmisionFacturaService(
    tarifas,
    numeracion,
    fiscal.accesoEmisor,
    cargos,
    facturas,
    lineas,
    estancias,
    efectos,
    reloj,
  );
  const cuentas = new CuentasPorFacturarService(
    contexto,
    cargos,
    tarifas,
    estancias,
    transaccion,
    reloj,
  );
  const servicio = new FacturarCuentaService(
    contexto,
    transaccion,
    pacientes,
    emision,
    cuentas,
    cargos,
    facturas,
    lineas,
  );
  const sembrar = (...lista: Array<ReturnType<typeof cargoDe>>) =>
    lista.map((cargo) => almacen.agregarCargo(CLINICA_A, cargo));
  const solicitud = (ids: string[], adquiriente?: unknown) => ({
    tutorId: TUTOR_ID,
    cargoIds: ids,
    adquiriente,
  });
  const numeroActual = async () =>
    (await fiscal.accesoNumeracion.listar(CLINICA_A))[0]?.ultimoNumero;
  return {
    fiscal,
    almacen,
    transaccion,
    tarifas,
    numeracion,
    cargos,
    facturas,
    lineas,
    estancias,
    pacientes,
    transaccionesAlConsultarM1,
    emision,
    servicio,
    sembrar,
    solicitud,
    numeroActual,
  };
}

const ids = (...cargos: Array<{ cargoId: string }>) => cargos.map((c) => c.cargoId);

describe('FacturarCuentaService.emitir', () => {
  it('Factura: consulta de 60.000 GENERAL y producto de 18.000 EXCLUIDO dan FE-1, impuesto 11.400 y total 89.400', async () => {
    const t = await armar();
    const [consulta, producto] = t.sembrar(cargoDe(), productoExcluido());

    const respuesta = await t.servicio.emitir(t.solicitud(ids(consulta, producto)));

    expect(respuesta).toEqual({
      facturaId: expect.any(String),
      numero: 'FE-1',
      subtotal: '78000.00',
      totalRecargos: '0.00',
      totalImpuestos: '11400.00',
      total: '89400.00',
      saldo: '89400.00',
      estadoDian: 'NO_APLICA',
    });
    for (const cargo of [consulta, producto]) {
      expect(t.almacen.cargo(cargo.cargoId)).toMatchObject({
        estado: 'FACTURADO',
        facturaId: respuesta.facturaId,
      });
    }
    const lineas = await t.lineas.listar(CLINICA_A, respuesta.facturaId);
    expect(lineas.map((l) => l.totalLinea).sort()).toEqual(['18000.00', '71400.00']);
    expect(await t.facturas.buscarPorId(CLINICA_A, respuesta.facturaId)).toMatchObject({
      estado: 'EMITIDA',
      estadoPago: 'PENDIENTE',
      saldo: '89400.00',
      estadoDian: null,
      emitidaPor: USUARIO_1,
    });
  });

  it('Selección: de tres cargos pendientes se eligen dos y el tercero sigue pendiente', async () => {
    const t = await armar();
    const [a, b, c] = t.sembrar(cargoDe(), cargoDe(), cargoDe());
    await t.servicio.emitir(t.solicitud(ids(a, b)));
    expect(t.almacen.cargo(a.cargoId).estado).toBe('FACTURADO');
    expect(t.almacen.cargo(b.cargoId).estado).toBe('FACTURADO');
    expect(t.almacen.cargo(c.cargoId)).toMatchObject({ estado: 'PENDIENTE', facturaId: null });
  });

  it('M3-009 T008: el adquiriente es el tutor y copia los datos vigentes de M1', async () => {
    const t = await armar();
    const [cargo] = t.sembrar(cargoDe());
    const { facturaId } = await t.servicio.emitir(t.solicitud(ids(cargo)));
    const factura = await t.facturas.buscarPorId(CLINICA_A, facturaId);
    expect(factura?.adquiriente).toEqual({
      tipo: 'TUTOR',
      tutorId: TUTOR_ID,
      nombre: 'Ana Gómez',
      tipoDocumento: 'CC',
      numeroDocumento: '0010823',
      email: 'ana@example.test',
      direccion: 'Calle 20 # 10-40',
      ciudad: 'Bogotá',
    });
    expect(t.pacientes.obtenerTutor).toHaveBeenCalledWith(TUTOR_ID);
  });

  it('copia el emisor y congela el cálculo: cambiar la tarifa y la razón social no altera la factura', async () => {
    const t = await armar();
    const [cargo] = t.sembrar(cargoDe());
    const { facturaId } = await t.servicio.emitir(t.solicitud(ids(cargo)));
    const antes = await t.facturas.buscarPorId(CLINICA_A, facturaId);
    const lineasAntes = await t.lineas.listar(CLINICA_A, facturaId);

    const tx = { __tipo: 'ContextoTransaccion' } as const;
    const cambio = { clinicaId: CLINICA_A, usuarioId: USUARIO_1 };
    await t.fiscal.accesoTarifa.guardar(
      cambio,
      { categoria: 'GENERAL', porcentaje: '25.00', vigenteDesde: HOY },
      tx,
    );
    const emisor = (await t.fiscal.accesoEmisor.buscar(CLINICA_A))!;
    await t.fiscal.accesoEmisor.actualizar(
      cambio,
      { ...emisor, razonSocial: 'Otro nombre SAS' },
      emisor.version,
      tx,
    );

    expect(antes?.emisor.razonSocial).toBe('Patitas SAS');
    expect(await t.facturas.buscarPorId(CLINICA_A, facturaId)).toEqual(antes);
    expect(await t.lineas.listar(CLINICA_A, facturaId)).toEqual(lineasAntes);
    expect(lineasAntes[0]).toMatchObject({
      porcentajeImpuesto: '19.00',
      valorImpuesto: '11400.00',
    });
  });

  it('el porcentaje se pide una vez por categoría y con la fecha local de la clínica', async () => {
    const t = await armar();
    const porcentaje = jest.spyOn(t.tarifas, 'porcentaje');
    const lista = t.sembrar(cargoDe(), cargoDe(), cargoDe(), productoExcluido());
    await t.servicio.emitir(t.solicitud(ids(...lista)));
    const pedidos = porcentaje.mock.calls.map((llamada) => `${llamada[1]} ${llamada[2]}`);
    // Una sola consulta por categoría, aunque haya tres cargos GENERAL.
    expect([...pedidos].sort()).toEqual([`EXCLUIDO ${HOY}`, `GENERAL ${HOY}`]);
  });

  it('el recargo ya calculado del cargo entra en la base gravable', async () => {
    const t = await armar();
    const [cargo] = t.sembrar(
      cargoDe({
        precioUnitario: '95000.00',
        recargoTipo: 'NOCTURNO',
        recargoPorcentaje: '30.00',
        recargoValor: '28500.00',
      }),
    );
    const respuesta = await t.servicio.emitir(t.solicitud(ids(cargo)));
    expect(respuesta).toMatchObject({
      subtotal: '95000.00',
      totalRecargos: '28500.00',
      totalImpuestos: '23465.00',
      total: '146965.00',
    });
  });

  it('un importe que no cabe en numeric(12,2) da DATOS_INVALIDOS sobre cargoIds y no escribe nada', async () => {
    const t = await armar();
    const [cargo] = t.sembrar(cargoDe({ precioUnitario: '9999999999.99' }));
    const insertar = jest.spyOn(t.facturas, 'insertar');
    const siguiente = jest.spyOn(t.numeracion, 'siguiente');
    await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [
        {
          campo: 'cargoIds',
          problema: 'El total de la factura excede el importe máximo permitido.',
        },
      ],
    });
    expect(insertar).not.toHaveBeenCalled();
    expect(siguiente).not.toHaveBeenCalled();
    expect(await t.numeroActual()).toBe(0);
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
  });

  it('el orden dentro de la transacción es fijo: configuración, cargos, hospitalización, tarifas, numeración, factura, líneas, cargos y efectos', async () => {
    const efecto = { ejecutar: jest.fn().mockResolvedValue(undefined) };
    const t = await armar({ efectos: [efecto], liquidada: true });
    const emision = jest.spyOn(t.emision, 'emitir');
    const pasos = [
      jest.spyOn(t.tarifas, 'verificarPuedeFacturar'),
      jest.spyOn(t.cargos, 'bloquearPorIds'),
      t.estancias.liquidada,
      jest.spyOn(t.tarifas, 'porcentaje'),
      jest.spyOn(t.numeracion, 'siguiente'),
      jest.spyOn(t.facturas, 'insertar'),
      jest.spyOn(t.lineas, 'insertar'),
      jest.spyOn(t.cargos, 'marcarFacturados'),
      efecto.ejecutar,
    ];
    const [cargo] = t.sembrar(cargoDe({ hospitalizacionId: HOSPITALIZACION }));
    await t.servicio.emitir(t.solicitud(ids(cargo)));
    const tx = emision.mock.calls[0][1];
    expect(tx).toBeDefined();
    for (const paso of pasos) {
      for (const llamada of paso.mock.calls) expect(llamada.at(-1)).toBe(tx);
    }
    const orden = pasos.map((paso) => paso.mock.invocationCallOrder[0]);
    expect(orden.every((n) => n !== undefined)).toBe(true);
    expect([...orden]).toEqual([...orden].sort((a, b) => a - b));
  });

  describe('validaciones, en el orden de la decisión 5', () => {
    it('un cargo que no está en la clínica da CARGO_NO_ENCONTRADO aunque haya otros fallos', async () => {
      const t = await armar();
      const [facturado] = t.sembrar(cargoDe({ estado: 'FACTURADO' }));
      const ajeno = cargoDe();
      t.almacen.agregarCargo(OTRA_CLINICA, ajeno);
      await expect(t.servicio.emitir(t.solicitud(ids(facturado, ajeno)))).rejects.toBeInstanceOf(
        CargoNoEncontradoError,
      );
      await expect(
        t.servicio.emitir(t.solicitud(['0d5c1b96-72a4-4f2f-9d3a-7d8a5b0a8e11'])),
      ).rejects.toBeInstanceOf(CargoNoEncontradoError);
    });

    it.each(['FACTURADO', 'DESCARTADO'] as const)(
      'un cargo %s da CARGO_NO_PENDIENTE antes que otro tutor u hospitalización',
      async (estado) => {
        const t = await armar();
        const [cerrado, deOtro] = t.sembrar(
          cargoDe({ estado }),
          cargoDe({ tutorId: OTRO_TUTOR_ID, hospitalizacionId: HOSPITALIZACION }),
        );
        await expect(t.servicio.emitir(t.solicitud(ids(deOtro, cerrado)))).rejects.toBeInstanceOf(
          CargoNoPendienteError,
        );
      },
    );

    it('el cargo de otro tutor o de otra sede da CARGOS_DE_OTRO_TUTOR antes que la hospitalización', async () => {
      const t = await armar();
      const [propio, otroTutor, otraSede] = t.sembrar(
        cargoDe({ hospitalizacionId: HOSPITALIZACION }),
        cargoDe({ tutorId: OTRO_TUTOR_ID }),
        cargoDe({ sedeId: SEDE_OTRA }),
      );
      await expect(t.servicio.emitir(t.solicitud(ids(propio, otroTutor)))).rejects.toBeInstanceOf(
        CargosDeOtroTutorError,
      );
      await expect(t.servicio.emitir(t.solicitud(ids(propio, otraSede)))).rejects.toBeInstanceOf(
        CargosDeOtroTutorError,
      );
      expect(t.estancias.liquidada).not.toHaveBeenCalled();
    });

    it('Hospitalización en curso: un cargo de una evolución sin alta se rechaza y nada cambia', async () => {
      const t = await armar();
      const [normal, evolucion] = t.sembrar(
        cargoDe(),
        cargoDe({ hospitalizacionId: HOSPITALIZACION }),
      );
      await expect(t.servicio.emitir(t.solicitud(ids(normal, evolucion)))).rejects.toBeInstanceOf(
        HospitalizacionEnCursoError,
      );
      expect(t.estancias.liquidada).toHaveBeenCalledWith(
        CLINICA_A,
        HOSPITALIZACION,
        expect.anything(),
      );
      expect(t.almacen.facturas).toHaveLength(0);
      expect(t.almacen.cargo(normal.cargoId).estado).toBe('PENDIENTE');
      expect(await t.numeroActual()).toBe(0);
    });

    it('con la hospitalización liquidada (alta) el cargo se factura', async () => {
      const t = await armar({ liquidada: true });
      const [evolucion] = t.sembrar(cargoDe({ hospitalizacionId: HOSPITALIZACION }));
      await expect(t.servicio.emitir(t.solicitud(ids(evolucion)))).resolves.toMatchObject({
        numero: 'FE-1',
      });
    });

    it('Sin configuración: una clínica sin emisor ni numeración se rechaza antes de tocar los cargos', async () => {
      const t = await armar({ configurada: false });
      const [cargo] = t.sembrar(cargoDe());
      const bloquear = jest.spyOn(t.cargos, 'bloquearPorIds');
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toBeInstanceOf(
        ConfiguracionFiscalIncompletaError,
      );
      expect(bloquear).not.toHaveBeenCalled();
    });

    it('con la numeración agotada se rechaza y el cargo sigue pendiente', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      const [resolucion] = await t.fiscal.accesoNumeracion.listar(CLINICA_A);
      resolucion.ultimoNumero = resolucion.rangoHasta;
      // `verificarPuedeFacturar` ya detecta que no quedan números: es el aviso de configuración.
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toBeInstanceOf(
        ConfiguracionFiscalIncompletaError,
      );
      expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
    });

    it('con la numeración agotada en siguiente devuelve 409 sin escrituras posteriores', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      const siguiente = jest
        .spyOn(t.numeracion, 'siguiente')
        .mockRejectedValueOnce(new SinResolucionVigenteError());
      const insertar = jest.spyOn(t.facturas, 'insertar');
      const lineas = jest.spyOn(t.lineas, 'insertar');
      const marcar = jest.spyOn(t.cargos, 'marcarFacturados');
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toMatchObject({
        codigo: 'SIN_RESOLUCION_VIGENTE',
        http: 409,
      });
      expect(siguiente).toHaveBeenCalledTimes(1);
      for (const paso of [insertar, lineas, marcar]) expect(paso).not.toHaveBeenCalled();
      expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
      expect(await t.numeroActual()).toBe(0);
    });
  });

  describe('adquiriente', () => {
    it('sin cargos da CUENTA_SIN_CARGOS sin consultar a M1 ni abrir la transacción', async () => {
      const t = await armar();
      await expect(t.servicio.emitir(t.solicitud([]))).rejects.toBeInstanceOf(CuentaSinCargosError);
      expect(t.pacientes.obtenerTutor).not.toHaveBeenCalled();
      expect(t.transaccion.opcionesUsadas).toHaveLength(0);
    });

    it('M3-009 T022: con el tutor, M1 se consulta antes de abrir la transacción', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      await t.servicio.emitir(t.solicitud(ids(cargo)));
      expect(t.transaccionesAlConsultarM1).toEqual([0]);
      expect(t.transaccion.opcionesUsadas).toHaveLength(1);
    });

    it('M3-009 T010: con M1 caído sale 424, no hay factura, el consecutivo no avanza y el cargo sigue pendiente', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      t.pacientes.obtenerTutor.mockRejectedValueOnce(
        new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
      );
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toMatchObject({
        codigo: 'PACIENTES_NO_DISPONIBLE',
        http: 424,
      });
      expect(t.almacen.facturas).toHaveLength(0);
      expect(await t.numeroActual()).toBe(0);
      expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
      // Cuando M1 vuelve, el consecutivo sigue en FE-1.
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).resolves.toMatchObject({
        numero: 'FE-1',
      });
    });

    it('un tutor que M1 no conoce sale como TUTOR_NO_ENCONTRADO sin emitir', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      t.pacientes.obtenerTutor.mockRejectedValueOnce(new TutorNoEncontradoError());
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toBeInstanceOf(
        TutorNoEncontradoError,
      );
      expect(t.almacen.facturas).toHaveLength(0);
    });

    it('CONSUMIDOR_FINAL no consulta a M1 y emite a nombre de «Consumidor final»', async () => {
      const t = await armar({ electronica: true });
      const [cargo] = t.sembrar(cargoDe());
      const { facturaId } = await t.servicio.emitir(
        t.solicitud(ids(cargo), { tipo: 'CONSUMIDOR_FINAL', nombre: 'se ignora' }),
      );
      expect(t.pacientes.obtenerTutor).not.toHaveBeenCalled();
      expect((await t.facturas.buscarPorId(CLINICA_A, facturaId))?.adquiriente).toEqual({
        tipo: 'CONSUMIDOR_FINAL',
        tutorId: null,
        nombre: 'Consumidor final',
        tipoDocumento: 'CC',
        numeroDocumento: '222222222222',
        email: null,
        direccion: null,
        ciudad: null,
      });
    });

    it('OTRO completo no consulta a M1 y guarda sus datos sin tutor', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      const { facturaId } = await t.servicio.emitir(
        t.solicitud(ids(cargo), {
          tipo: 'OTRO',
          tipoDocumento: 'NIT',
          numeroDocumento: '900123456',
          nombre: ' Empresa SAS ',
          email: 'contacto@empresa.test',
        }),
      );
      expect(t.pacientes.obtenerTutor).not.toHaveBeenCalled();
      expect((await t.facturas.buscarPorId(CLINICA_A, facturaId))?.adquiriente).toEqual({
        tipo: 'OTRO',
        tutorId: null,
        nombre: 'Empresa SAS',
        tipoDocumento: 'NIT',
        numeroDocumento: '900123456',
        email: 'contacto@empresa.test',
        direccion: null,
        ciudad: null,
      });
    });

    it('OTRO incompleto da DATOS_ADQUIRIENTE_INCOMPLETOS sin consultar a M1 ni abrir la transacción', async () => {
      const t = await armar();
      const [cargo] = t.sembrar(cargoDe());
      await expect(
        t.servicio.emitir(t.solicitud(ids(cargo), { tipo: 'OTRO', nombre: 'Empresa SAS' })),
      ).rejects.toBeInstanceOf(DatosAdquirienteIncompletosError);
      expect(t.pacientes.obtenerTutor).not.toHaveBeenCalled();
      expect(t.transaccion.opcionesUsadas).toHaveLength(0);
    });

    it('con facturación electrónica, el tutor sin correo da DATOS_ADQUIRIENTE_INCOMPLETOS antes del consecutivo', async () => {
      const t = await armar({ electronica: true });
      const [cargo] = t.sembrar(cargoDe());
      t.pacientes.obtenerTutor.mockResolvedValueOnce({ ...tutor, email: null });
      const siguiente = jest.spyOn(t.numeracion, 'siguiente');
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toBeInstanceOf(
        DatosAdquirienteIncompletosError,
      );
      expect(siguiente).not.toHaveBeenCalled();
      expect(await t.numeroActual()).toBe(0);
    });

    it('con facturación electrónica, OTRO sin correo se rechaza; con correo se emite', async () => {
      const t = await armar({ electronica: true });
      const [cargo] = t.sembrar(cargoDe());
      const datos = { tipo: 'OTRO', tipoDocumento: 'CC', numeroDocumento: '1', nombre: 'Juan' };
      await expect(t.servicio.emitir(t.solicitud(ids(cargo), datos))).rejects.toBeInstanceOf(
        DatosAdquirienteIncompletosError,
      );
      await expect(
        t.servicio.emitir(t.solicitud(ids(cargo), { ...datos, email: 'juan@example.test' })),
      ).resolves.toMatchObject({ numero: 'FE-1' });
    });

    it('sin sede activa se rechaza', async () => {
      const t = await armar({ contexto: { sedeActiva: undefined } });
      const [cargo] = t.sembrar(cargoDe());
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toBeInstanceOf(
        SedeNoPermitidaError,
      );
    });
  });

  describe('efectos de emisión (FR-006)', () => {
    it('se ejecutan con el mismo tx que la emisión y el id de la factura', async () => {
      const efecto = { ejecutar: jest.fn().mockResolvedValue(undefined) };
      const t = await armar({ efectos: [efecto, efecto] });
      const bloquear = jest.spyOn(t.cargos, 'bloquearPorIds');
      const [cargo] = t.sembrar(cargoDe());
      const { facturaId } = await t.servicio.emitir(t.solicitud(ids(cargo)));
      expect(efecto.ejecutar).toHaveBeenCalledTimes(2);
      const txDeLaEmision = bloquear.mock.calls[0][2];
      for (const [documento, tx] of efecto.ejecutar.mock.calls) {
        expect(documento).toEqual({
          tipo: 'FACTURA',
          clinicaId: CLINICA_A,
          documentoId: facturaId,
        });
        expect(tx).toBe(txDeLaEmision);
      }
    });

    it('si un efecto falla se revierte todo: factura, líneas, cargos y consecutivo', async () => {
      const efecto = { ejecutar: jest.fn().mockRejectedValue(new Error('transmisión caída')) };
      const t = await armar({ efectos: [efecto] });
      const [cargo] = t.sembrar(cargoDe());
      await expect(t.servicio.emitir(t.solicitud(ids(cargo)))).rejects.toThrow('transmisión caída');
      expect(t.almacen.facturas).toHaveLength(0);
      expect(t.almacen.lineas).toHaveLength(0);
      expect(t.almacen.cargo(cargo.cargoId)).toMatchObject({
        estado: 'PENDIENTE',
        facturaId: null,
      });
      expect(await t.numeroActual()).toBe(0);
    });
  });

  it('dos facturas seguidas llevan consecutivos distintos (FE-1 y FE-2) y un cargo no se factura dos veces', async () => {
    const t = await armar();
    const [a, b] = t.sembrar(cargoDe(), cargoDe());
    const primera = await t.servicio.emitir(t.solicitud(ids(a)));
    const segunda = await t.servicio.emitir(t.solicitud(ids(b)));
    expect([primera.numero, segunda.numero]).toEqual(['FE-1', 'FE-2']);
    await expect(t.servicio.emitir(t.solicitud(ids(a)))).rejects.toBeInstanceOf(
      CargoNoPendienteError,
    );
  });
});

describe('FacturarCuentaService.descartarCargo', () => {
  const motivo = 'Cortesía de la clínica';

  it('Descartar: el cargo pendiente queda DESCARTADO con motivo y responsable', async () => {
    const t = await armar();
    const [cargo] = t.sembrar(cargoDe());
    await expect(t.servicio.descartarCargo(cargo.cargoId, `  ${motivo}  `)).resolves.toEqual({
      cargoId: cargo.cargoId,
      estado: 'DESCARTADO',
      motivoDescarte: motivo,
      descartadoPor: USUARIO_1,
    });
    expect(t.almacen.cargo(cargo.cargoId)).toMatchObject({
      estado: 'DESCARTADO',
      motivoDescarte: motivo,
      descartadoPor: USUARIO_1,
    });
  });

  it('Ya facturado: un cargo facturado o descartado da CARGO_NO_PENDIENTE', async () => {
    const t = await armar();
    const [facturado, descartado] = t.sembrar(
      cargoDe({ estado: 'FACTURADO' }),
      cargoDe({ estado: 'DESCARTADO' }),
    );
    for (const cargo of [facturado, descartado]) {
      await expect(t.servicio.descartarCargo(cargo.cargoId, motivo)).rejects.toBeInstanceOf(
        CargoNoPendienteError,
      );
    }
    expect(t.almacen.cargo(facturado.cargoId).motivoDescarte).toBeNull();
  });

  it('un id que no es UUID, o de otra clínica, da CARGO_NO_ENCONTRADO', async () => {
    const t = await armar();
    const ajeno = cargoDe();
    t.almacen.agregarCargo(OTRA_CLINICA, ajeno);
    await expect(t.servicio.descartarCargo('no-es-uuid', motivo)).rejects.toBeInstanceOf(
      CargoNoEncontradoError,
    );
    await expect(t.servicio.descartarCargo(ajeno.cargoId, motivo)).rejects.toBeInstanceOf(
      CargoNoEncontradoError,
    );
    expect(t.almacen.cargo(ajeno.cargoId).estado).toBe('PENDIENTE');
  });

  it.each([
    ['con menos de 10 caracteres', 'corto'],
    ['con 9 caracteres tras recortar', '   123456789   '],
    ['con más de 500 caracteres', 'm'.repeat(501)],
    ['vacío', ''],
    ['que no es texto', 7],
    ['ausente', undefined],
  ])('el motivo %s da DATOS_INVALIDOS', async (_nombre, valor) => {
    const t = await armar();
    const [cargo] = t.sembrar(cargoDe());
    await expect(t.servicio.descartarCargo(cargo.cargoId, valor)).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
  });

  it('acepta los límites de 10 y 500 caracteres', async () => {
    const t = await armar();
    const [a, b] = t.sembrar(cargoDe(), cargoDe());
    await expect(t.servicio.descartarCargo(a.cargoId, '1234567890')).resolves.toBeDefined();
    await expect(t.servicio.descartarCargo(b.cargoId, 'm'.repeat(500))).resolves.toBeDefined();
  });

  it('permite descartar un cargo de una hospitalización en curso', async () => {
    const t = await armar();
    const [cargo] = t.sembrar(cargoDe({ hospitalizacionId: HOSPITALIZACION }));
    await expect(t.servicio.descartarCargo(cargo.cargoId, motivo)).resolves.toMatchObject({
      estado: 'DESCARTADO',
    });
  });
});

describe('FacturarCuentaService: cuentas', () => {
  it('Agrupación: dos mascotas y dos atenciones salen en grupos por mascota y por atención', async () => {
    const t = await armar();
    const atencionA = '7a1d5b2e-0c44-4e0e-8c69-1b8f7a0f3d55';
    const atencionB = 'b2f4c7a1-3d55-4f60-9a1e-5c8d7e6f4a21';
    t.sembrar(
      cargoDe({ origenId: atencionA }),
      productoExcluido({ origenId: atencionA }),
      cargoDe({ origenId: atencionB, mascotaId: MASCOTA_MAX, mascotaNombre: 'Max' }),
      cargoDe({ origenId: atencionB }),
    );
    const cuenta = await t.servicio.obtenerCuenta(TUTOR_ID);
    expect(cuenta.tutor).toEqual({
      tutorId: TUTOR_ID,
      nombre: 'Ana Gómez',
      tipoDocumento: 'CC',
      numeroDocumento: '0010823',
    });
    expect(
      cuenta.grupos.map((g) => [g.mascota.nombre, g.origenId, g.cargos.length, g.liquidada]),
    ).toEqual([
      ['Luna', atencionA, 2, true],
      ['Luna', atencionB, 1, true],
      ['Max', atencionB, 1, true],
    ]);
    expect(cuenta.totales).toEqual({
      subtotal: '198000.00',
      totalRecargos: '0.00',
      totalImpuestos: '34200.00',
      total: '232200.00',
    });
    expect(cuenta.grupos[0].cargos[0]).toMatchObject({
      baseEstimada: '60000.00',
      impuestoEstimado: '11400.00',
      totalEstimado: '71400.00',
    });
  });

  it('agrupa por hospitalización (sin origenId) y la marca sin liquidar', async () => {
    const t = await armar();
    t.sembrar(
      cargoDe({
        hospitalizacionId: HOSPITALIZACION,
        origenId: 'a1111111-1111-4111-8111-111111111111',
      }),
      cargoDe({
        hospitalizacionId: HOSPITALIZACION,
        origenId: 'a2222222-2222-4222-8222-222222222222',
      }),
    );
    const cuenta = await t.servicio.obtenerCuenta(TUTOR_ID);
    expect(cuenta.grupos).toHaveLength(1);
    expect(cuenta.grupos[0]).toMatchObject({
      origen: 'HOSPITALIZACION',
      origenId: null,
      hospitalizacionId: HOSPITALIZACION,
      liquidada: false,
    });
    expect(cuenta.grupos[0].cargos).toHaveLength(2);
  });

  it('solo cuenta los cargos pendientes de la sede activa', async () => {
    const t = await armar();
    t.sembrar(
      cargoDe(),
      cargoDe({ sedeId: SEDE_OTRA }),
      cargoDe({ estado: 'FACTURADO' }),
      cargoDe({ estado: 'DESCARTADO' }),
    );
    const cuenta = await t.servicio.obtenerCuenta(TUTOR_ID);
    expect(cuenta.grupos.flatMap((g) => g.cargos)).toHaveLength(1);
  });

  it('sin cargos pendientes responde grupos vacíos, totales en cero y el tutor de su cargo más reciente', async () => {
    const t = await armar();
    t.sembrar(cargoDe({ estado: 'FACTURADO', tutorNombre: 'Ana María Gómez' }));
    const cuenta = await t.servicio.obtenerCuenta(TUTOR_ID);
    expect(cuenta.grupos).toEqual([]);
    expect(cuenta.totales.total).toBe('0.00');
    expect(cuenta.tutor?.nombre).toBe('Ana María Gómez');
    expect((await t.servicio.obtenerCuenta(OTRO_TUTOR_ID)).tutor).toBeNull();
  });

  it('un tutorId que no es UUID da TUTOR_NO_ENCONTRADO', async () => {
    const t = await armar();
    await expect(t.servicio.obtenerCuenta('abc')).rejects.toBeInstanceOf(TutorNoEncontradoError);
  });

  it('sin emisor ni tarifas el detalle y la lista dan CONFIGURACION_FISCAL_INCOMPLETA', async () => {
    const t = await armar({ configurada: false });
    t.sembrar(cargoDe());
    await expect(t.servicio.obtenerCuenta(TUTOR_ID)).rejects.toBeInstanceOf(
      ConfiguracionFiscalIncompletaError,
    );
    await expect(t.servicio.listarCuentas({})).rejects.toBeInstanceOf(
      ConfiguracionFiscalIncompletaError,
    );
  });

  it('lista las cuentas por nombre con total estimado, hospitalización en curso y búsqueda', async () => {
    const t = await armar();
    t.sembrar(
      cargoDe({ tutorNombre: 'Zoe Pérez', tutorId: OTRO_TUTOR_ID, tutorNumeroDocumento: '555' }),
      cargoDe(),
      productoExcluido(),
      cargoDe({ hospitalizacionId: HOSPITALIZACION }),
    );
    const pagina = await t.servicio.listarCuentas({});
    expect(pagina).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 2 });
    expect(pagina.items).toEqual([
      {
        tutorId: TUTOR_ID,
        tutorNombre: 'Ana Gómez',
        tutorDocumento: 'CC 0010823',
        cargosPendientes: 3,
        totalEstimado: '160800.00',
        hospitalizacionEnCurso: true,
      },
      {
        tutorId: OTRO_TUTOR_ID,
        tutorNombre: 'Zoe Pérez',
        tutorDocumento: 'CC 555',
        cargosPendientes: 1,
        totalEstimado: '71400.00',
        hospitalizacionEnCurso: false,
      },
    ]);
    expect((await t.servicio.listarCuentas({ q: 'ZOE' })).items.map((c) => c.tutorId)).toEqual([
      OTRO_TUTOR_ID,
    ]);
    expect((await t.servicio.listarCuentas({ q: '0010' })).items.map((c) => c.tutorId)).toEqual([
      TUTOR_ID,
    ]);
    expect((await t.servicio.listarCuentas({ tamanoPagina: 1, pagina: 2 })).items).toHaveLength(1);
  });
});

describe('FacturarCuentaService: facturas', () => {
  it('Impresión: la factura trae emisor, adquiriente, líneas con recargo e impuesto, totales, estado de pago y pagos vacíos', async () => {
    const t = await armar();
    const [consulta, producto] = t.sembrar(
      cargoDe({ recargoTipo: 'FESTIVO', recargoPorcentaje: '25.00', recargoValor: '15000.00' }),
      productoExcluido(),
    );
    const { facturaId } = await t.servicio.emitir(t.solicitud(ids(consulta, producto)));
    const factura = await t.servicio.obtenerFactura(facturaId);
    expect(factura).toMatchObject({
      facturaId,
      numero: 'FE-1',
      sedeId: SEDE_1,
      emitidaEn: '2026-12-31T23:30:00-05:00',
      emisor: { razonSocial: 'Patitas SAS', nit: '800197268', digitoVerificacion: '4' },
      adquiriente: { tipo: 'TUTOR', nombre: 'Ana Gómez' },
      subtotal: '78000.00',
      totalRecargos: '15000.00',
      totalImpuestos: '14250.00',
      total: '107250.00',
      estado: 'EMITIDA',
      estadoPago: 'PENDIENTE',
      saldo: '107250.00',
      cufe: null,
      estadoDian: 'NO_APLICA',
      pagos: [],
      version: 1,
    });
    expect(factura.lineas).toHaveLength(2);
    expect(factura.lineas.find((l) => l.recargoValor)).toMatchObject({
      recargoTipo: 'FESTIVO',
      recargoPorcentaje: '25.00',
      baseGravable: '75000.00',
      valorImpuesto: '14250.00',
      totalLinea: '89250.00',
    });
  });

  it('un id inválido o de otra clínica da FACTURA_NO_ENCONTRADA', async () => {
    const t = await armar();
    await expect(t.servicio.obtenerFactura('x')).rejects.toBeInstanceOf(FacturaNoEncontradaError);
    await expect(
      t.servicio.obtenerFactura('0d5c1b96-72a4-4f2f-9d3a-7d8a5b0a8e11'),
    ).rejects.toBeInstanceOf(FacturaNoEncontradaError);
  });

  it('el filtro de fechas usa el día local de la clínica, inclusivo en ambos extremos', async () => {
    const t = await armar();
    const buscar = jest.spyOn(t.facturas, 'buscar');
    await t.servicio.listarFacturas({ desde: '2026-12-31', hasta: '2026-12-31', q: ' FE-1 ' });
    expect(buscar).toHaveBeenCalledWith(
      CLINICA_A,
      {
        q: 'FE-1',
        desde: new Date('2026-12-31T05:00:00.000Z'),
        hastaExclusivo: new Date('2027-01-01T05:00:00.000Z'),
      },
      { pagina: 1, tamanoPagina: 20 },
    );
  });

  it.each([
    ['desde', '2026-02-30'],
    ['hasta', '31/12/2026'],
    ['estado', 'BORRADOR'],
    ['estadoPago', 'DEBE'],
  ])('un %s inválido (%s) da DATOS_INVALIDOS', async (campo, valor) => {
    const t = await armar();
    await expect(t.servicio.listarFacturas({ [campo]: valor })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo }],
    });
  });

  it('lista por emisión descendente y filtra por número, adquiriente, estado y estado de pago', async () => {
    const t = await armar();
    const [a, b] = t.sembrar(cargoDe(), cargoDe());
    await t.servicio.emitir(t.solicitud(ids(a)));
    await t.servicio.emitir(
      t.solicitud(ids(b), {
        tipo: 'OTRO',
        tipoDocumento: 'NIT',
        numeroDocumento: '900',
        nombre: 'Clínica Norte',
      }),
    );
    const todas = await t.servicio.listarFacturas({});
    expect(todas.items.map((f) => f.numero)).toEqual(['FE-2', 'FE-1']);
    expect(todas.items[0]).toMatchObject({
      adquirienteNombre: 'Clínica Norte',
      estadoDian: 'NO_APLICA',
      estado: 'EMITIDA',
    });
    expect((await t.servicio.listarFacturas({ q: 'fe-1' })).items).toHaveLength(1);
    expect((await t.servicio.listarFacturas({ q: 'norte' })).items.map((f) => f.numero)).toEqual([
      'FE-2',
    ]);
    expect((await t.servicio.listarFacturas({ q: '0010823' })).items.map((f) => f.numero)).toEqual([
      'FE-1',
    ]);
    expect((await t.servicio.listarFacturas({ estado: 'ANULADA' })).total).toBe(0);
    expect((await t.servicio.listarFacturas({ estadoPago: 'PENDIENTE' })).total).toBe(2);
    expect((await t.servicio.listarFacturas({ estadoPago: 'PAGADA' })).total).toBe(0);
  });
});

it('EmisionFacturaService emite VENTA_MOSTRADOR sin tutor', async () => {
  const t = await armar();
  const [cargo] = t.sembrar(
    cargoDe({
      origen: 'VENTA_MOSTRADOR',
      tutorId: null,
      tutorNombre: null,
      tutorNumeroDocumento: null,
      tutorTipoDocumento: null,
      mascotaId: null,
      mascotaNombre: null,
    }),
  );
  const insertar = jest.spyOn(t.facturas, 'insertar');
  const r = await t.transaccion.ejecutar((tx) =>
    t.emision.emitir(
      {
        clinicaId: CLINICA_A,
        sedeId: SEDE_1,
        usuarioId: USUARIO_1,
        zonaHoraria: 'America/Bogota',
        origen: 'VENTA_MOSTRADOR',
        tutorId: null,
        adquiriente: CONSUMIDOR_FINAL,
        cargoIds: [cargo.cargoId],
      },
      tx,
    ),
  );
  expect(insertar.mock.calls[0][0]).toMatchObject({
    origen: 'VENTA_MOSTRADOR',
    adquiriente: { tutorId: null },
  });
  expect(t.almacen.cargo(cargo.cargoId)).toMatchObject({
    estado: 'FACTURADO',
    facturaId: r.facturaId,
  });
});
