// Feature M2-017
import { Prisma } from '@prisma/client';
import type {
  ClaveEnvioRecordatorio,
  IdentidadOrigenRecordatorio,
  OrigenCita,
  OrigenRecordatorio,
  OrigenVacuna,
  TipoRecordatorio,
} from '../../../../../domain/model/recordatorios/elegibilidad-recordatorio';
import type { DatosCorreoRecordatorio } from '../../../../../domain/model/recordatorios/mensaje-recordatorio';
import type {
  CandidatoRecordatorio,
  EnvioRecordatorioRepositoryPort,
} from '../../../../../domain/ports/out/recordatorios/envio-recordatorio.repository.port';
import type { PrismaService } from '../prisma.service';

const DATOS_ORIGEN = Prisma.sql`
  o.clinica_id AS "clinicaId", o.id AS "referenciaId", o.sede_id AS "sedeId",
  o.mascota_id AS "mascotaId", o.mascota_nombre AS mascota, o.zona_horaria AS "zonaHoraria",
  o.estado, o.acepta_recordatorios AS "aceptaRecordatorios", o.tutor_email AS correo
`;
const DATOS_CITA = Prisma.sql`
  ${DATOS_ORIGEN}, 'CITA' AS tipo, o.inicio AS "programadoPara", o.agendada_en AS "agendadaEn",
  o.servicio_nombre AS servicio, o.veterinario_nombre AS veterinario
`;
const DATOS_VACUNA = Prisma.sql`
  ${DATOS_ORIGEN}, 'VACUNA' AS tipo,
  to_char(o.fecha_envio, 'YYYY-MM-DD') AS "fechaEnvio",
  to_char(o.proxima_dosis_fecha, 'YYYY-MM-DD') AS "fechaSugerida", o.vacuna_nombre AS vacuna
`;
const MEDIANOCHE_VACUNA = Prisma.sql`o.fecha_envio::timestamp AT TIME ZONE o.zona_horaria`;

export class PrismaEnvioRecordatorioRepository implements EnvioRecordatorioRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  listar(
    tipo: TipoRecordatorio,
    ahora: Date,
    limite: number,
    desde?: IdentidadOrigenRecordatorio,
  ): Promise<CandidatoRecordatorio[]> {
    const posteriores = desde
      ? Prisma.sql`AND (o.clinica_id, o.id) > (${desde.clinicaId}::uuid, ${desde.referenciaId}::uuid)`
      : Prisma.empty;
    const orden = Prisma.sql`${posteriores} ORDER BY o.clinica_id, o.id LIMIT ${limite}`;
    // El proceso recorre todas las clínicas. El cursor y la comprobación de envíos incluyen la clínica.
    if (tipo === 'CITA') {
      return this.prisma.$queryRaw<OrigenCita[]>`
        SELECT ${DATOS_CITA} FROM cita o
        WHERE o.estado = 'PROGRAMADA' AND o.acepta_recordatorios
          AND o.inicio > ${ahora}::timestamptz
          AND o.inicio <= ${ahora}::timestamptz + INTERVAL '24 hours'
          AND NOT EXISTS (
            SELECT 1 FROM envio_recordatorio e
            WHERE e.clinica_id = o.clinica_id AND e.tipo = 'CITA'
              AND e.referencia_id = o.id AND e.programado_para = o.inicio
              AND e.estado <> 'PENDIENTE'
          )
        ${orden}
      `;
    }
    // Una zona inválida se devuelve como candidato sin clave para contar su fallo sin perder el lote.
    return this.prisma.$queryRaw<CandidatoRecordatorio[]>`
      SELECT ${DATOS_VACUNA},
        CASE WHEN z.nombre IS NOT NULL THEN ${MEDIANOCHE_VACUNA} END AS "programadoPara"
      FROM aviso_vacuna o
      LEFT JOIN (SELECT DISTINCT lower(name) AS nombre FROM pg_timezone_names) z
        ON z.nombre = lower(o.zona_horaria)
      WHERE o.estado = 'PROGRAMADO'
        AND CASE WHEN z.nombre IS NULL THEN TRUE
          ELSE o.fecha_envio <= (${ahora}::timestamptz AT TIME ZONE o.zona_horaria)::date END
      ${orden}
    `;
  }

  async vencerAviso(
    clave: IdentidadOrigenRecordatorio,
    decidir: (origen: OrigenVacuna) => Date | undefined,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const aviso = await this.bloquearVacuna(tx, clave);
      if (!aviso) return;
      const actualizadoEn = decidir(aviso);
      if (actualizadoEn) {
        await tx.avisoVacuna.update({
          where: { clinicaId_id: { clinicaId: clave.clinicaId, id: clave.referenciaId } },
          data: { estado: 'NO_ENVIADO', actualizadoEn },
        });
      }
    });
  }

  async conEnvio(
    clave: ClaveEnvioRecordatorio,
    procesar: Parameters<EnvioRecordatorioRepositoryPort['conEnvio']>[1],
  ) {
    await this.prisma.$transaction(
      async (tx) => {
        const { clinicaId, tipo, referenciaId, programadoPara } = clave;
        const creada = await tx.$executeRaw`
        INSERT INTO envio_recordatorio (clinica_id, tipo, referencia_id, programado_para)
        VALUES (${clinicaId}::uuid, ${tipo}, ${referenciaId}::uuid, ${programadoPara}::timestamptz)
        ON CONFLICT (clinica_id, tipo, referencia_id, programado_para) DO NOTHING
      `;
        const [fila] = await tx.$queryRaw<{ id: string; estado: string; intentos: number }[]>`
        SELECT id, estado, intentos FROM envio_recordatorio
        WHERE clinica_id = ${clinicaId}::uuid AND tipo = ${tipo}
          AND referencia_id = ${referenciaId}::uuid AND programado_para = ${programadoPara}::timestamptz
        FOR UPDATE SKIP LOCKED
      `;
        if (!fila || fila.estado !== 'PENDIENTE') return;

        const where = { clinicaId_id: { clinicaId, id: fila.id } };
        const origen =
          tipo === 'CITA'
            ? await this.bloquearCita(tx, clave)
            : await this.bloquearVacuna(tx, clave);
        const resultado =
          origen && !(await this.mascotaInactivada(tx, origen))
            ? await procesar(origen, await this.datosCorreo(tx, origen), fila.intentos)
            : undefined;
        if (!resultado) {
          if (creada) await tx.envioRecordatorio.delete({ where });
          return;
        }

        await tx.envioRecordatorio.update({ where, data: resultado });
        if (tipo === 'VACUNA' && resultado.estado !== 'PENDIENTE') {
          await tx.avisoVacuna.update({
            where: { clinicaId_id: { clinicaId, id: referenciaId } },
            data: { estado: resultado.estado === 'ENVIADO' ? 'ENVIADO' : 'NO_ENVIADO' },
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 45_000 },
    );
  }

  private async bloquearCita(
    tx: Prisma.TransactionClient,
    { clinicaId, referenciaId }: IdentidadOrigenRecordatorio,
  ) {
    const [origen] = await tx.$queryRaw<OrigenCita[]>`
      SELECT ${DATOS_CITA} FROM cita o
      WHERE o.clinica_id = ${clinicaId}::uuid AND o.id = ${referenciaId}::uuid
      FOR SHARE
    `;
    return origen;
  }

  private async bloquearVacuna(
    tx: Prisma.TransactionClient,
    { clinicaId, referenciaId }: IdentidadOrigenRecordatorio,
  ) {
    const [origen] = await tx.$queryRaw<OrigenVacuna[]>`
      SELECT ${DATOS_VACUNA}, ${MEDIANOCHE_VACUNA} AS "programadoPara" FROM aviso_vacuna o
      WHERE o.clinica_id = ${clinicaId}::uuid AND o.id = ${referenciaId}::uuid
      FOR UPDATE
    `;
    return origen;
  }

  private async mascotaInactivada(
    tx: Prisma.TransactionClient,
    { clinicaId, mascotaId }: OrigenRecordatorio,
  ) {
    const constancia = await tx.mascotaInactivada.findFirst({
      where: { clinicaId, mascotaId },
      select: { mascotaId: true },
    });
    return constancia !== null;
  }

  private async datosCorreo(
    tx: Prisma.TransactionClient,
    { clinicaId, sedeId }: OrigenRecordatorio,
  ): Promise<DatosCorreoRecordatorio> {
    const clinica = await tx.datosClinica.findUnique({
      where: { clinicaId },
      select: { nombreComercial: true },
    });
    const sede = await tx.datosSede.findUnique({
      where: { clinicaId_sedeId: { clinicaId, sedeId } },
      select: { nombre: true, direccion: true, telefono: true },
    });
    return {
      clinica: clinica?.nombreComercial ?? null,
      sede: sede?.nombre ?? null,
      direccion: sede?.direccion ?? null,
      telefono: sede?.telefono ?? null,
    };
  }
}
