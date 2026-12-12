// Feature M2-012
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { JaulaFueraDeServicioError } from '../../errors/jaula-fuera-de-servicio.error';
import { JaulaOcupadaError } from '../../errors/jaulas.error';
import { RequiereAislamientoError } from '../../errors/requiere-aislamiento.error';
import { TamanoNoCompatibleError } from '../../errors/tamano-no-compatible.error';
import type { FichaPaciente } from '../citas/ficha-paciente';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { Jaula } from './jaula';

export interface DatosIngreso {
  mascotaId: string;
  jaulaId: string;
  motivo: string;
  diagnosticoIngreso: string | null;
  infeccioso: boolean;
  atencionId: string | null;
}

export interface Hospitalizacion {
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly mascotaId: string;
  readonly mascotaNombre: string;
  readonly especieNombre: string;
  readonly alertas: ReadonlyArray<Readonly<FichaPaciente['mascota']['alertas'][number]>>;
  readonly tutorId: string;
  readonly tutorNombre: string;
  readonly tutorTipoDocumento: FichaPaciente['tutor']['tipoDocumento'];
  readonly tutorNumeroDocumento: string;
  readonly veterinarioId: string;
  readonly veterinarioNombre: string;
  readonly motivo: string;
  readonly diagnosticoIngreso: string | null;
  readonly infeccioso: boolean;
  readonly atencionOrigenId: string | null;
  readonly estado: 'ACTIVA';
  readonly ingresoEn: Date;
  readonly version: 1;
}

export function validarDatosIngreso(solicitud: Record<string, unknown>): DatosIngreso {
  const detalles: DetalleError[] = [];
  for (const campo of Object.keys(solicitud)) {
    if (
      ![
        'mascotaId',
        'jaulaId',
        'motivo',
        'diagnosticoIngreso',
        'infeccioso',
        'atencionId',
      ].includes(campo)
    ) {
      detalles.push({ campo, problema: 'Este campo no está permitido.' });
    }
  }
  const { mascotaId, jaulaId, motivo, diagnosticoIngreso, infeccioso, atencionId } = solicitud;
  for (const [campo, valor] of Object.entries({ mascotaId, jaulaId, atencionId })) {
    if (campo === 'atencionId' && valor === undefined) continue;
    if (typeof valor !== 'string' || !PATRON_UUID.test(valor)) {
      detalles.push({ campo, problema: 'Indique un identificador válido.' });
    }
  }
  const motivoLimpio = typeof motivo === 'string' ? motivo.trim() : '';
  if (!motivoLimpio || !textoValido(motivoLimpio)) {
    detalles.push({
      campo: 'motivo',
      problema: 'Escriba un motivo de 1 a 1000 caracteres válidos.',
    });
  }
  const diagnostico = typeof diagnosticoIngreso === 'string' ? diagnosticoIngreso.trim() : '';
  if (
    diagnosticoIngreso !== undefined &&
    (typeof diagnosticoIngreso !== 'string' || !textoValido(diagnostico))
  ) {
    detalles.push({
      campo: 'diagnosticoIngreso',
      problema: 'Escriba un diagnóstico de hasta 1000 caracteres válidos.',
    });
  }
  if (typeof infeccioso !== 'boolean') {
    detalles.push({ campo: 'infeccioso', problema: 'Indique si el caso es infeccioso.' });
  }
  if (detalles.length) throw new DatosInvalidosError(detalles);
  return {
    mascotaId: (mascotaId as string).toLowerCase(),
    jaulaId: (jaulaId as string).toLowerCase(),
    motivo: motivoLimpio,
    diagnosticoIngreso: diagnostico || null,
    infeccioso: infeccioso as boolean,
    atencionId: (atencionId as string | undefined)?.toLowerCase() ?? null,
  };
}

function textoValido(texto: string): boolean {
  return [...texto].length <= 1000 && !texto.includes('\u0000');
}

export function exigirJaulaActiva(jaula: Jaula): void {
  if (jaula.datos.estado === 'FUERA_DE_SERVICIO') throw new JaulaFueraDeServicioError();
}

export function verificarCompatibilidadDeIngreso(
  jaula: Jaula,
  ocupada: boolean,
  tamano: FichaPaciente['mascota']['tamano'],
  infeccioso: boolean,
): void {
  if (ocupada) throw new JaulaOcupadaError();
  if (!jaula.admiteTamano(tamano)) throw new TamanoNoCompatibleError();
  if (infeccioso && jaula.datos.area !== 'AISLAMIENTO') throw new RequiereAislamientoError();
}

export function abrirHospitalizacion(
  contexto: Pick<Hospitalizacion, 'clinicaId' | 'sedeId' | 'veterinarioId' | 'veterinarioNombre'>,
  ficha: FichaPaciente,
  ingreso: DatosIngreso,
  ingresoEn: Date,
): Hospitalizacion {
  const { mascota, tutor } = ficha;
  return {
    ...contexto,
    mascotaId: ingreso.mascotaId,
    mascotaNombre: mascota.nombre,
    especieNombre: mascota.especie.nombre,
    alertas: mascota.alertas.map(({ tipo, texto }) => ({ tipo, texto })),
    tutorId: tutor.tutorId,
    tutorNombre: tutor.nombre,
    tutorTipoDocumento: tutor.tipoDocumento,
    tutorNumeroDocumento: tutor.numeroDocumento,
    motivo: ingreso.motivo,
    diagnosticoIngreso: ingreso.diagnosticoIngreso,
    infeccioso: ingreso.infeccioso,
    atencionOrigenId: ingreso.atencionId,
    estado: 'ACTIVA',
    ingresoEn,
    version: 1,
  };
}
