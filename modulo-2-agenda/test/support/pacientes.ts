// Feature M2-003
// Feature M2-004
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaClientesHttp } from '../../src/infrastructure/adapters/out/http/fabrica-clientes-http';
import { PacientesHttpClient } from '../../src/infrastructure/adapters/out/http/pacientes-http.client';
import { parsearEntorno } from '../../src/infrastructure/config/entorno';

export const MASCOTA_ID = 'a2b3653d-8a12-4369-8127-d8b5229e7861';
export const OTRA_MASCOTA_ID = 'b88c63b2-8bb3-43ff-8daa-1725619387b8';
export const TUTOR_ID = '69f36280-ace6-4287-a115-4104d8a03712';
export const SERVICIO_ID = '9b0e7a68-f9ae-4783-9d03-0b7c19103ded';
export const CORRELACION = '22439792-4add-4c2d-a16a-936ba37d26fb';
export const AUTORIZACION = 'Bearer token-del-usuario';

const tutorResumen = {
  tutorId: TUTOR_ID,
  nombre: 'Ana Gómez',
  tipoDocumento: 'CC',
  numeroDocumento: '10823',
  telefono: '3001234567',
} as const;

const mascotaResumen = {
  mascotaId: MASCOTA_ID,
  nombre: 'Luna',
  numeroHistoria: 'HC-000001',
  especie: { codigo: 'CANINO', nombre: 'Canino' },
  raza: null,
  tamano: 'MEDIANO',
  estado: 'ACTIVA',
} as const;

export const PAGINA_PACIENTES = {
  items: [
    { ...mascotaResumen, tutor: tutorResumen },
    {
      ...mascotaResumen,
      mascotaId: OTRA_MASCOTA_ID,
      nombre: 'Lunita',
      numeroHistoria: 'HC-000002',
      estado: 'FALLECIDA' as const,
      tutor: tutorResumen,
    },
  ],
  pagina: 1,
  tamanoPagina: 20,
  total: 2,
};

export const FICHA_PACIENTE = {
  mascota: {
    ...mascotaResumen,
    sexo: 'HEMBRA' as const,
    fechaNacimiento: '2021-10-31',
    pesoKg: '12.00',
    esterilizado: true,
    alertas: [{ tipo: 'ALERGIA' as const, texto: 'Penicilina' }],
  },
  tutor: { ...tutorResumen, email: 'ana@example.test', aceptaRecordatorios: true },
};

export const TUTOR = { ...FICHA_PACIENTE.tutor, direccion: null, ciudad: 'Bogotá' };

export const SERVICIO_M1 = {
  servicioId: SERVICIO_ID,
  codigo: 'CONS-GEN',
  nombre: 'Consulta general',
  categoria: 'CONSULTA',
  duracionMin: 30,
  agendable: true,
  requiereConsentimiento: false,
  precioBase: '60000.00',
  preciosPorTamano: { MEDIANO: '65000.00' },
  categoriaImpuesto: 'GENERAL',
};

export const SERVICIO_AGENDA = { codigo: 'CONS-GEN', nombre: 'Consulta general', duracionMin: 30 };

export const SIN_PACIENTES = {
  http: 424,
  codigo: 'PACIENTES_NO_DISPONIBLE',
  message: 'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
};

export function responder(res: ServerResponse, estado: number, cuerpo: unknown) {
  res.writeHead(estado, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(cuerpo));
}

export function errorApi(codigoError: string, mensaje: string, ruta: string) {
  return {
    codigoError,
    mensaje,
    ruta,
    fecha: '2026-12-09T14:00:00-05:00',
    correlacionId: CORRELACION,
  };
}

export async function iniciarStubPacientes(resolver: (url: URL, res: ServerResponse) => void) {
  const contexto = new ContextoPeticionService();
  const peticiones: { url: URL; headers: IncomingHttpHeaders }[] = [];
  const servidor = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://pacientes.test');
    peticiones.push({ url, headers: req.headers });
    resolver(url, res);
  });
  await new Promise<void>((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', resolve);
  });
  const baseUrl = 'http://127.0.0.1:' + (servidor.address() as AddressInfo).port;
  const entorno = parsearEntorno({
    DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
    PLATAFORMA_BASE_URL: 'http://plataforma.test',
    PLATAFORMA_JWKS_URL: 'http://plataforma.test/.well-known/jwks.json',
    PACIENTES_BASE_URL: baseUrl,
  });
  const fabrica = new FabricaClientesHttp(
    new HttpService(axios.create({ proxy: false })),
    contexto,
    entorno,
  );
  const base = fabrica.para('PACIENTES');
  const cliente = new PacientesHttpClient(base);
  return {
    base,
    cliente,
    peticiones,
    enPeticion: <T>(accion: () => T) =>
      contexto.iniciar(
        {
          clinicaId: MASCOTA_ID,
          roles: ['RECEPCIONISTA'],
          sedes: [],
          zonaHoraria: 'America/Bogota',
          correlacionId: CORRELACION,
          authorization: AUTORIZACION,
        },
        accion,
      ),
    cerrar: () => {
      fabrica.onModuleDestroy();
      servidor.closeAllConnections();
      return new Promise<void>((resolve, reject) =>
        servidor.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
