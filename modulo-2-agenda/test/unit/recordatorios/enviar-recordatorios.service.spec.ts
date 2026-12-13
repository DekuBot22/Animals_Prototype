// Feature M2-017
import { EnviarRecordatoriosService } from '../../../src/application/services/recordatorios/enviar-recordatorios.service';
import {
  decidirRecordatorio,
  type OrigenCita,
  type OrigenVacuna,
} from '../../../src/domain/model/recordatorios/elegibilidad-recordatorio';
import { EnvioRecordatorio } from '../../../src/domain/model/recordatorios/envio-recordatorio';
import { crearMensajeRecordatorio } from '../../../src/domain/model/recordatorios/mensaje-recordatorio';
import type { EnvioRecordatorioRepositoryPort } from '../../../src/domain/ports/out/recordatorios/envio-recordatorio.repository.port';

const ahora = new Date('2026-12-12T15:00:00Z');
const cita: OrigenCita = {
  clinicaId: 'clinica',
  referenciaId: 'cita',
  tipo: 'CITA',
  sedeId: 'sede',
  mascotaId: 'mascota',
  mascota: 'Luna',
  zonaHoraria: 'America/Bogota',
  estado: 'PROGRAMADA',
  aceptaRecordatorios: true,
  correo: 'tutor@example.test',
  programadoPara: new Date('2026-12-13T15:00:00Z'),
  agendadaEn: new Date('2026-12-13T12:00:00Z'),
  servicio: 'Consulta',
  veterinario: 'Paula',
};
const aviso: OrigenVacuna = {
  ...cita,
  referenciaId: 'aviso',
  tipo: 'VACUNA',
  estado: 'PROGRAMADO',
  fechaEnvio: '2026-11-12',
  fechaSugerida: '2026-12-14',
  programadoPara: new Date('2026-11-12T05:00:00Z'),
  vacuna: 'Rabia',
};
const datos = {
  clinica: 'Clínica Norte',
  sede: 'Sede Centro',
  direccion: 'Calle 10',
  telefono: '3001234567',
};

describe('M2-017: dominio y caso de uso', () => {
  it('Agendada sobre la hora y bordes exactos de 3 y 24 horas', () => {
    expect(decidirRecordatorio(cita, ahora)).toBe('ENVIAR');
    expect(decidirRecordatorio(cita, new Date(ahora.getTime() - 1))).toBe('OMITIR');
    expect(
      decidirRecordatorio({ ...cita, agendadaEn: new Date(cita.agendadaEn.getTime() + 1) }, ahora),
    ).toBe('OMITIR');
    expect(decidirRecordatorio(cita, cita.programadoPara)).toBe('OMITIR');
  });

  it.each([
    ['2026-12-12T12:59:59Z', 'OMITIR'],
    ['2026-12-12T13:00:00Z', 'ENVIAR'],
    ['2026-12-13T00:59:59Z', 'ENVIAR'],
    ['2026-12-13T01:00:00Z', 'OMITIR'],
  ])('Horario permitido en Bogotá a %s UTC', (instante, esperado) => {
    const origen = { ...cita, programadoPara: new Date('2026-12-13T06:00:00Z'), agendadaEn: ahora };
    expect(decidirRecordatorio(origen, new Date(instante))).toBe(esperado);
  });

  it('admite el día 30, vence el 31 de noche y omite una fecha futura', () => {
    expect(decidirRecordatorio(aviso, ahora)).toBe('ENVIAR');
    expect(decidirRecordatorio(aviso, new Date('2026-12-13T03:00:00Z'))).toBe('OMITIR');
    expect(decidirRecordatorio(aviso, new Date('2026-12-13T05:01:00Z'))).toBe('VENCER');
    expect(decidirRecordatorio({ ...aviso, fechaEnvio: '2026-12-13' }, ahora)).toBe('OMITIR');
  });

  it('Falla cuatro veces y guarda un diagnóstico sin credenciales', () => {
    const error = Object.assign(new Error('smtp://usuario:CLAVE@example.test'), {
      code: 'EAUTH',
      responseCode: 535,
    });
    for (let intentos = 0; intentos < 4; intentos++) {
      expect(new EnvioRecordatorio(intentos).fallar('tutor@example.test', error)).toEqual({
        estado: intentos === 3 ? 'FALLIDO' : 'PENDIENTE',
        intentos: intentos + 1,
        destino: 'tutor@example.test',
        ultimoError: 'Falló el envío de correo (EAUTH, SMTP 535).',
        enviadoEn: null,
      });
    }
  });

  it('construye ambos correos en es-CO y excluye los centinelas clínicos', () => {
    const centinelas = { motivo: 'MOTIVO_CLINICO', notas: 'NOTA_CLINICA', alertas: 'DIAGNOSTICO' };
    const deCita = crearMensajeRecordatorio({ ...cita, ...centinelas }, datos, cita.correo!);
    const deVacuna = crearMensajeRecordatorio({ ...aviso, ...centinelas }, datos, aviso.correo!);
    expect(deCita).toMatchObject({ asunto: 'Recordatorio de la cita de Luna' });
    expect(deCita.texto).toMatch(/13 de diciembre de 2026.*10:00/);
    expect(deCita.texto).toContain('Servicio: Consulta\nVeterinario: Paula');
    expect(deVacuna).toMatchObject({ asunto: 'Próxima vacuna de Luna' });
    expect(deVacuna.texto).toContain('Fecha sugerida: 14 de diciembre de 2026');
    expect(deVacuna.texto).toContain('Teléfono de la sede: 3001234567');
    for (const mensaje of [deCita, deVacuna]) {
      expect(mensaje.texto).toContain('Sede: Sede Centro\nDirección: Calle 10');
      expect(mensaje.texto).toContain('Clínica Norte');
      expect(mensaje.texto).not.toMatch(/MOTIVO_CLINICO|NOTA_CLINICA|DIAGNOSTICO/);
    }
    const sinDatos = crearMensajeRecordatorio(
      { ...cita, servicio: null, veterinario: null },
      { clinica: null, sede: null, direccion: null, telefono: null },
      cita.correo!,
    );
    expect(sinDatos.texto).toContain('su clínica veterinaria');
    expect(sinDatos.texto).not.toMatch(/Servicio|Veterinario|Sede|Dirección/);
  });

  it('usa el origen bloqueado, el contacto actual y el reloj inyectado', async () => {
    const enviar = jest.fn().mockResolvedValue(undefined);
    const resultado = jest.fn();
    const acceso: EnvioRecordatorioRepositoryPort = {
      listar: jest.fn().mockImplementation((tipo) => (tipo === 'CITA' ? [cita] : [])),
      vencerAviso: jest.fn(),
      conEnvio: async (_clave, procesar) => {
        resultado(await procesar({ ...cita, correo: 'nuevo@example.test' }, datos, 2));
      },
    };
    await new EnviarRecordatoriosService(acceso, { enviar }, () => ahora).ejecutar();
    expect(enviar).toHaveBeenCalledWith(expect.objectContaining({ destino: 'nuevo@example.test' }));
    expect(resultado).toHaveBeenCalledWith({
      estado: 'ENVIADO',
      intentos: 2,
      destino: 'nuevo@example.test',
      enviadoEn: ahora,
      ultimoError: null,
    });
  });

  it('cuenta los fallos por mensaje y conserva solo el código técnico del primero', async () => {
    const enviar = jest.fn();
    const conEnvio = jest
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('correo-privado@example.test'), { code: 'P2010' }),
      )
      .mockRejectedValueOnce(new RangeError('origen-privado'));
    const acceso: EnvioRecordatorioRepositoryPort = {
      listar: jest.fn().mockImplementation((tipo) => (tipo === 'CITA' ? [cita] : [aviso])),
      vencerAviso: jest.fn(),
      conEnvio,
    };
    const servicio = new EnviarRecordatoriosService(acceso, { enviar }, () => ahora);

    await expect(servicio.ejecutar()).resolves.toEqual({
      mensajesFallidos: 2,
      primerError: 'P2010',
    });
    expect(conEnvio).toHaveBeenCalledTimes(2);
    expect(enviar).not.toHaveBeenCalled();
  });
});
