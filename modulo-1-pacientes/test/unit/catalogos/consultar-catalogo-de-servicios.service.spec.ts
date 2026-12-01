// Feature M1-007
// Dominio (`vistaDeConsulta`) y caso de uso «Consultar catálogo de servicios» con puertos en
// memoria. Cada escenario de la spec lleva su nombre.
import { ConsultarCatalogoDeServiciosService } from '../../../src/application/services/catalogos/consultar-catalogo-de-servicios.service';
import { ProhibidoError } from '../../../src/domain/errors/error-dominio';
import { ServicioNoEncontradoError } from '../../../src/domain/errors/servicio-no-encontrado.error';
import { ServicioClinico } from '../../../src/domain/model/catalogos/servicio-clinico';
import { vistaDeConsulta } from '../../../src/domain/model/catalogos/servicio-vista-consulta';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { AlmacenServicios, ServiciosMemoria } from '../../support/servicios-memoria';

const CLINICA_A = 'a0a0a0a0-0000-4000-8000-000000000001';
const CLINICA_B = 'b0b0b0b0-0000-4000-8000-000000000002';

const actorDe = (clinicaId: string | null = CLINICA_A): UsuarioAutenticado => ({
  usuarioId: 'u-1',
  clinicaId,
  nombre: 'Rita',
  roles: ['RECEPCIONISTA'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
});

let contador = 0;
function nuevo(cambios: Record<string, unknown> = {}, clinicaId = CLINICA_A): ServicioClinico {
  contador += 1;
  return ServicioClinico.crear({
    id: `00000000-0000-4000-8000-${String(contador).padStart(12, '0')}`,
    clinicaId,
    codigo: `SRV-${contador}`,
    nombre: `Servicio ${contador}`,
    categoria: 'CONSULTA',
    duracionMin: 30,
    agendable: true,
    precioBase: '60000',
    categoriaImpuesto: 'GENERAL',
    ...cambios,
  });
}

function armar(...servicios: ServicioClinico[]) {
  const almacen = new AlmacenServicios();
  for (const s of servicios) almacen.servicios.set(s.id, s);
  return { almacen, caso: new ConsultarCatalogoDeServiciosService(new ServiciosMemoria(almacen)) };
}

describe('vistaDeConsulta (dominio)', () => {
  it('entrega solo los campos del contrato, con los importes como texto de 2 decimales', () => {
    const s = nuevo({ preciosPorTamano: { GRANDE: '70000', PEQUENO: '45000.5' } });
    expect(vistaDeConsulta(s)).toEqual({
      servicioId: s.id,
      codigo: s.codigo,
      nombre: s.nombre,
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '60000.00',
      preciosPorTamano: { PEQUENO: '45000.50', GRANDE: '70000.00' },
      categoriaImpuesto: 'GENERAL',
    });
  });

  it('un servicio archivado no se convierte en vista: SERVICIO_NO_ENCONTRADO (FR-001)', () => {
    const archivado = nuevo().archivar(new Date('2026-12-01T12:00:00Z'));
    expect(() => vistaDeConsulta(archivado)).toThrow(ServicioNoEncontradoError);
  });
});

describe('Consultar catálogo de servicios (caso de uso)', () => {
  it('Agendables: de 10 servicios (6 agendables activos, 1 archivado agendable, 3 no agendables) devuelve los 6', async () => {
    const agendables = Array.from({ length: 6 }, () => nuevo());
    const internos = Array.from({ length: 3 }, () => nuevo({ agendable: false }));
    const archivado = nuevo().archivar(new Date('2026-12-01T12:00:00Z'));
    const { caso } = armar(...agendables, ...internos, archivado);
    const r = await caso.listar(actorDe(), { agendable: true });
    expect(r.items.map((i) => i.servicioId).sort()).toEqual(agendables.map((s) => s.id).sort());
    expect((await caso.listar(actorDe(), {})).items).toHaveLength(9);
    expect((await caso.listar(actorDe(), { agendable: false })).items).toHaveLength(3);
  });

  it('Servicio archivado: consultado por id es SERVICIO_NO_ENCONTRADO, igual que uno inexistente', async () => {
    const archivado = nuevo().archivar(new Date('2026-12-01T12:00:00Z'));
    const { caso } = armar(archivado);
    await expect(caso.obtener(actorDe(), archivado.id)).rejects.toThrow(ServicioNoEncontradoError);
    await expect(caso.obtener(actorDe(), 'no-existe')).rejects.toThrow(ServicioNoEncontradoError);
  });

  it('filtra por categoría y por texto (código o nombre, sin distinguir mayúsculas) y ordena por nombre', async () => {
    const { caso } = armar(
      nuevo({ codigo: 'VAC-RAB', nombre: 'Vacuna rabia', categoria: 'VACUNACION' }),
      nuevo({ codigo: 'CONS-GEN', nombre: 'Consulta general' }),
      nuevo({ codigo: 'CIR-ESTE', nombre: 'Esterilización', categoria: 'CIRUGIA' }),
    );
    expect((await caso.listar(actorDe(), {})).items.map((i) => i.nombre)).toEqual([
      'Consulta general',
      'Esterilización',
      'Vacuna rabia',
    ]);
    expect(
      (await caso.listar(actorDe(), { categoria: 'CIRUGIA' })).items.map((i) => i.codigo),
    ).toEqual(['CIR-ESTE']);
    expect((await caso.listar(actorDe(), { q: ' RABIA ' })).items.map((i) => i.codigo)).toEqual([
      'VAC-RAB',
    ]);
    expect((await caso.listar(actorDe(), { q: 'cons-g' })).items).toHaveLength(1);
    expect((await caso.listar(actorDe(), { q: '   ' })).items).toHaveLength(3);
    expect((await caso.listar(actorDe(), { q: 'rabia', categoria: 'CIRUGIA' })).items).toHaveLength(
      0,
    );
  });

  it('solo ve la clínica del usuario: lo de otra clínica no aparece ni se consulta por id', async () => {
    const mio = nuevo();
    const ajeno = nuevo({}, CLINICA_B);
    const { caso } = armar(mio, ajeno);
    expect((await caso.listar(actorDe(), {})).items.map((i) => i.servicioId)).toEqual([mio.id]);
    await expect(caso.obtener(actorDe(), ajeno.id)).rejects.toThrow(ServicioNoEncontradoError);
    expect((await caso.obtener(actorDe(CLINICA_B), ajeno.id)).servicioId).toBe(ajeno.id);
  });

  it('un token sin clínica no consulta nada: PROHIBIDO', async () => {
    const { caso } = armar(nuevo());
    await expect(caso.listar(actorDe(null), {})).rejects.toThrow(ProhibidoError);
    await expect(caso.obtener(actorDe(null), 'x')).rejects.toThrow(ProhibidoError);
  });

  it('el catálogo vacío es una lista vacía, no un error', async () => {
    const { caso } = armar();
    expect(await caso.listar(actorDe(), {})).toEqual({ items: [] });
  });
});
