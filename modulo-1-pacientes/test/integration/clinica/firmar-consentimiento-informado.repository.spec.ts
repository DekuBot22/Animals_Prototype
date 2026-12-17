// Feature M1-012
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo que
// los dobles en memoria no pueden comprobar de la migración 20261201001200: el índice por atención, los
// CHECK (tipo, tipo de firmante, relación solo de autorizados, textos, firma PNG de hasta 200 KB), la
// cascada desde la atención y que la línea de servicio no tenga llave foránea.
// Se omite sin TEST_DATABASE_URL.
// El segundo bloque (T007 y T012) siembra consentimientos de dos clínicas y comprueba
// que `crear`, `buscar`, `listarPorAtencion`
// y `contarPorAtencion` solo leen y escriben lo de su clínica (la ajena usa los ids de la primera).
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsentimientoInformado } from '../../../src/domain/model/clinica/consentimiento-informado';
import { PrismaConsentimientoRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-consentimiento.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  sembrarAtencion,
  sembrarClinica,
  VETERINARIO,
  type ClinicaSembrada,
} from '../../support/sembrar-clinica';

describeConBaseDeDatos('PostgreSQL: consentimiento (M1-012)', () => {
  let admin: PrismaClient;
  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await admin.$disconnect();
  });

  it('tiene su índice por clínica y atención y los CHECK de la migración', async () => {
    const indices = await admin.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'consentimiento'`,
    );
    expect(indices.map((i) => i.indexname)).toContain('idx_consentimiento_atencion');
    const checks = await admin.$queryRawUnsafe<Array<{ conname: string }>>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'consentimiento'::regclass AND contype = 'c'`,
    );
    expect(checks.map((c) => c.conname)).toEqual(
      expect.arrayContaining([
        'consentimiento_tipo_chk',
        'consentimiento_firmante_tipo_chk',
        'consentimiento_relacion_chk',
        'consentimiento_textos_chk',
        'consentimiento_firma_chk',
      ]),
    );
  });

  it('se borra en cascada con la atención y la línea de servicio no es llave foránea', async () => {
    const llaves = await admin.$queryRawUnsafe<Array<{ conname: string; confdeltype: string }>>(
      `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'consentimiento'::regclass AND contype = 'f'`,
    );
    expect(llaves).toEqual([{ conname: 'consentimiento_atencion_id_fkey', confdeltype: 'c' }]);
  });
});

describeConBaseDeDatos(
  'PostgreSQL: aislamiento entre clínicas del consentimiento (M1-012 T007, T012)',
  () => {
    let admin: PrismaClient;
    let app: PrismaClient;
    let transaccion: TransaccionPrisma;
    let consentimientos: PrismaConsentimientoRepository;

    // PNG mínimo: la cabecera de 8 bytes que exige el CHECK `consentimiento_firma_chk`.
    const FIRMA = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03,
    ]);

    beforeAll(() => {
      admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      transaccion = new TransaccionPrisma(app);
      consentimientos = new PrismaConsentimientoRepository(app);
    });
    afterAll(async () => {
      await admin.$disconnect();
      await app.$disconnect();
    });

    const consentimientoDe = (
      clinicaId: string,
      atencionId: string,
      texto = 'Autorizo la cirugía',
    ) =>
      new ConsentimientoInformado({
        id: randomUUID(),
        clinicaId,
        atencionId,
        servicioLineaId: null,
        tipo: 'CIRUGIA',
        texto,
        firmante: {
          tipo: 'TUTOR',
          nombre: 'Ana Pérez',
          tipoDocumento: 'CC',
          numeroDocumento: '1020304050',
          relacionConTutor: null,
        },
        firmaPng: FIRMA,
        firmadoEn: new Date('2026-12-02T04:10:00Z'),
        registradoPor: VETERINARIO,
      });
    /** Una clínica con una atención en borrador y un consentimiento firmado en ella. */
    const clinicaConConsentimiento = async (texto?: string) => {
      const c: ClinicaSembrada = await sembrarClinica(admin);
      const atencionId = await sembrarAtencion(admin, c);
      const consentimiento = consentimientoDe(c.clinicaId, atencionId, texto);
      await transaccion.ejecutar((tx) => consentimientos.crear(consentimiento, tx));
      return { c, atencionId, consentimiento };
    };

    it('crear guarda el consentimiento con su firma en su clínica y no aparece en la otra', async () => {
      const a = await clinicaConConsentimiento();
      const b = await sembrarClinica(admin);
      const guardado = await consentimientos.buscar(a.c.clinicaId, a.consentimiento.id);
      expect(guardado).toMatchObject({ id: a.consentimiento.id, clinicaId: a.c.clinicaId });
      expect(Array.from(guardado!.firmaPng)).toEqual(Array.from(FIRMA));
      expect(await admin.consentimiento.count({ where: { clinicaId: a.c.clinicaId } })).toBe(1);
      expect(await admin.consentimiento.count({ where: { clinicaId: b.clinicaId } })).toBe(0);
    });

    it('buscar, listar y contar con la clínica ajena (y los ids de la otra) no devuelven nada', async () => {
      const a = await clinicaConConsentimiento('Texto de A');
      const b = await clinicaConConsentimiento('Texto de B');

      expect(await consentimientos.buscar(b.c.clinicaId, a.consentimiento.id)).toBeNull();
      expect(await consentimientos.listarPorAtencion(b.c.clinicaId, a.atencionId)).toEqual([]);
      expect(await consentimientos.contarPorAtencion(b.c.clinicaId, a.atencionId)).toBe(0);
      expect(await consentimientos.buscar(a.c.clinicaId, b.consentimiento.id)).toBeNull();

      // Cada clínica ve solo lo suyo (y la lista no trae la imagen de la firma).
      const deA = await consentimientos.listarPorAtencion(a.c.clinicaId, a.atencionId);
      expect(deA.map((x) => [x.id, x.texto])).toEqual([[a.consentimiento.id, 'Texto de A']]);
      expect(deA[0]).not.toHaveProperty('firmaPng');
      expect(await consentimientos.contarPorAtencion(a.c.clinicaId, a.atencionId)).toBe(1);
      expect(await consentimientos.contarPorAtencion(b.c.clinicaId, b.atencionId)).toBe(1);
    });

    it('varios consentimientos de una atención se cuentan y se listan en orden, solo para su clínica', async () => {
      const a = await clinicaConConsentimiento('Primero');
      const b = await sembrarClinica(admin);
      const segundo = new ConsentimientoInformado({
        ...consentimientoDe(a.c.clinicaId, a.atencionId, 'Segundo'),
        firmadoEn: new Date('2026-12-02T04:20:00Z'),
      });
      await transaccion.ejecutar((tx) => consentimientos.crear(segundo, tx));
      expect(await consentimientos.contarPorAtencion(a.c.clinicaId, a.atencionId)).toBe(2);
      expect(
        (await consentimientos.listarPorAtencion(a.c.clinicaId, a.atencionId)).map((x) => x.texto),
      ).toEqual(['Primero', 'Segundo']);
      expect(await consentimientos.contarPorAtencion(b.clinicaId, a.atencionId)).toBe(0);
    });
  },
);
