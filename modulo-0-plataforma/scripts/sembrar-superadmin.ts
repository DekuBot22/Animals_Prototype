// Feature M0-001
// Siembra el SUPERADMIN inicial (no pertenece a ninguna clínica) con `SEED_SUPERADMIN_EMAIL` y
// `SEED_SUPERADMIN_PASSWORD`. Es idempotente: si el correo ya existe no toca nada. La contraseña
// sembrada es temporal: el superadministrador debe cambiarla en su primer ingreso.
//
//   npm run seed        (lee el .env de esta carpeta)
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { ContrasenaPolicy } from '../src/domain/model/identidad/contrasena-policy';
import { normalizarEmail } from '../src/domain/model/identidad/email';
import { COSTO_BCRYPT } from '../src/infrastructure/adapters/out/security/hasheador-bcrypt';

/** Variables que lee la semilla: SEED_SUPERADMIN_EMAIL, SEED_SUPERADMIN_PASSWORD y SEED_SUPERADMIN_NOMBRE. */
export type EntornoSemilla = Record<string, string | undefined>;

export type ResultadoSemilla = 'CREADO' | 'YA_EXISTIA';

export async function sembrarSuperadmin(
  prisma: Pick<PrismaClient, 'usuario'>,
  env: EntornoSemilla,
): Promise<ResultadoSemilla> {
  const email = normalizarEmail(env.SEED_SUPERADMIN_EMAIL ?? '');
  const contrasena = env.SEED_SUPERADMIN_PASSWORD ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('SEED_SUPERADMIN_EMAIL es obligatoria y debe ser un correo válido');
  }
  if (!ContrasenaPolicy.cumple(contrasena)) {
    throw new Error(
      'SEED_SUPERADMIN_PASSWORD es obligatoria: al menos 10 caracteres, una letra y un número',
    );
  }

  const existente = await prisma.usuario.findUnique({ where: { email }, select: { id: true } });
  if (existente) return 'YA_EXISTIA';

  await prisma.usuario.create({
    data: {
      id: randomUUID(),
      clinicaId: null,
      email,
      nombre: env.SEED_SUPERADMIN_NOMBRE?.trim() || 'Superadministrador',
      contrasenaHash: await hash(contrasena, COSTO_BCRYPT),
      roles: ['SUPERADMIN'],
      activo: true,
      debeCambiarContrasena: true,
    },
  });
  return 'CREADO';
}

async function principal(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const resultado = await sembrarSuperadmin(prisma, process.env);
    console.log(
      resultado === 'CREADO'
        ? 'Superadministrador creado (debe cambiar la contraseña en su primer ingreso).'
        : 'El superadministrador ya existe: no se cambió nada.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  principal().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
