# M0 · Plataforma (núcleo SaaS)

Es dueño de: Clínicas, sedes, usuarios, roles y el inicio de sesión (token único).

- Servicio `plataforma` en el puerto 3000 · frontend en 5170 · base `plataforma`.
- Diagrama de casos de uso: https://claude.ai/artifact/CfjfFFt4w7aV6uHshnMhE3
- Empiece por [`docs/plan-plataforma.md`](../docs/plan-plataforma.md) de la raíz, luego [`docs/plan-tecnico-base.md`](docs/plan-tecnico-base.md) (Phase 1 y 2) y después cada feature en el orden de ese plan.

## Features

| ID | Caso de uso | Tipo | Fase | Spec | Plan |
|---|---|---|---|---|---|
| `M0-001` | Iniciar sesión | PANTALLA | 0 | [spec](features/001-iniciar-sesion/1-functional/iniciar_sesion.md) | [plan](features/001-iniciar-sesion/2-technical/plan.md) |
| `M0-002` | Registrar clínica y suscripción | PANTALLA | 0 | [spec](features/002-registrar-clinica-y-suscripcion/1-functional/registrar_clinica_y_suscripcion.md) | [plan](features/002-registrar-clinica-y-suscripcion/2-technical/plan.md) |
| `M0-003` | Gestionar sedes y datos de la clínica | PANTALLA | 0 | [spec](features/003-gestionar-sedes-y-datos-de-la-clinica/1-functional/gestionar_sedes_y_datos_de_la_clinica.md) | [plan](features/003-gestionar-sedes-y-datos-de-la-clinica/2-technical/plan.md) |
| `M0-004` | Gestionar usuarios y roles | PANTALLA | 0 | [spec](features/004-gestionar-usuarios-y-roles/1-functional/gestionar_usuarios_y_roles.md) | [plan](features/004-gestionar-usuarios-y-roles/2-technical/plan.md) |
| `M0-005` | Consultar datos de plataforma | SERVICIO | 0 | [spec](features/005-consultar-datos-de-plataforma/1-functional/consultar_datos_de_plataforma.md) | [plan](features/005-consultar-datos-de-plataforma/2-technical/plan.md) |

## Cómo se implementa una feature

1. Rama `feature/MN-NNN-nombre` desde `develop`.
2. Leer la spec (`1-functional/`) y el plan (`2-technical/plan.md`); hacer las tareas `T001…` en orden y marcarlas `[x]`.
3. Escribir `3-implementation/implementacion.md` y `4-testing/TC-NNN-nombre.md` (plantillas en `docs/` de la raíz).
4. Pull request a `develop` con `npm test` y `npm run lint` en verde.

## Requisitos

- Node 22 LTS (`.nvmrc`), npm y Docker Desktop.

## Cómo ejecutarlo

Desde la raíz del repositorio, levanta PostgreSQL, RabbitMQ y Mailpit (los mismos para los cinco módulos; `--wait` espera a que estén saludables). Luego, dentro de esta carpeta:

```bash
docker compose up -d --wait     # en la raíz del repositorio
cd modulo-0-plataforma
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
npm install
npm run claves:dev          # genera .claves-dev/ y muestra JWT_PRIVATE_KEY_PEM: pégala en el .env
npm run prisma:generate
npm run prisma:migrate
npm run seed                # superadministrador inicial (SEED_SUPERADMIN_EMAIL / _PASSWORD del .env)
npm run start:dev
```

El servicio queda en `http://localhost:3000` y la documentación Swagger en `http://localhost:3000/docs`. M0 no arranca sin `JWT_PRIVATE_KEY_PEM` válida.

## Sesión única: claves y tokens de desarrollo (M0-001)

M0 firma el token con RS256 y publica su clave pública en `GET /.well-known/jwks.json`; los otros cuatro módulos la leen con `PLATAFORMA_JWKS_URL=http://localhost:3000/.well-known/jwks.json` (o `PLATAFORMA_PUBLIC_KEY_PEM` en local) y validan sin llamar a M0.

- `npm run claves:dev`: crea (o reutiliza) el par RSA en `.claves-dev/` (carpeta ignorada por git) y muestra las líneas del `.env`.
- `npm run seed`: crea el superadministrador con `SEED_SUPERADMIN_EMAIL` y `SEED_SUPERADMIN_PASSWORD` si no existe (contraseña temporal: se pide cambiarla al entrar).
- `npm run token:dev -- --roles ADMIN_CLINICA,CAJERO --sedes <uuid>,<uuid>`: firma un token de desarrollo con los mismos claims, para que M1 a M4 trabajen sin esperar a M0. Con `--claves <carpeta>` los cinco servicios comparten la misma clave.
- Rotación de claves: la pública anterior va en `JWT_PREVIOUS_PUBLIC_KEY_PEM` con su `JWT_PREVIOUS_KID`; se publica en el JWKS y sigue validando hasta que vencen sus tokens (60 min).
- Inicio de sesión único: `APPS_PERMITIDAS` lista las apps (M1 a M4) a las que M0 puede devolver al usuario.

## Clínicas suscritas (M0-002)

Solo el superadministrador (`/admin/clinicas`): registra una clínica con su plan, su primera sede y su primer administrador, y la suspende, la reactiva o le cambia el plan.

- `POST /admin/clinicas` entrega la contraseña temporal del administrador **una sola vez**; solo se guarda su hash.
- Para probarlo a mano: `npm run seed`, iniciar sesión como superadministrador en `/docs` y usar el token en `POST /admin/clinicas`.
- Los límites del plan (Básico: 2 sedes y 10 usuarios activos; Pro: 10 y 50) se validan al cambiar de plan; M0-003 y M0-004 los validan al crear sedes y usuarios.
- Pantalla «Clínicas suscritas»: `npm run dev` en `frontend/` y <http://localhost:5170/admin/clinicas>.

## Mi clínica y sedes (M0-003)

El administrador de la clínica (`ADMIN_CLINICA`) actualiza los datos de SU clínica y gestiona sus sedes: `GET`/`PUT /admin/clinica` y `GET`/`POST`/`PUT /admin/sedes`, `PATCH /admin/sedes/{sedeId}/estado`.

- La clínica sale siempre del token: no hay forma de nombrar otra. Razón social y NIT no existen en estos cuerpos (si se envían, 400); solo el superadministrador los corrige.
- Una sede nunca se borra: se desactiva. Crear o reactivar una sede cuenta contra el límite de sedes activas del plan (`LIMITE_PLAN_ALCANZADO`).
- No se desactiva una sede si algún usuario activo quedaría sin sedes activas ni la última sede activa de la clínica (`USUARIO_SIN_SEDES`).
- La zona horaria nueva rige desde la siguiente sesión: el token ya emitido conserva la anterior hasta vencer.
- Pantalla «Mi clínica y sedes»: `npm run dev` en `frontend/` y <http://localhost:5170/clinica>.

## Usuarios y roles (M0-004)

El administrador de la clínica (`ADMIN_CLINICA`) crea los usuarios de SU clínica, les asigna roles y sedes, los desactiva o reactiva y restablece su contraseña: `GET`/`POST /admin/usuarios`, `PUT /admin/usuarios/{usuarioId}`, `PATCH /admin/usuarios/{usuarioId}/estado` y `POST /admin/usuarios/{usuarioId}/restablecer-contrasena`.

- La clínica sale siempre del token. El correo es único en toda la plataforma y se guarda en minúsculas; un usuario necesita al menos un rol (nunca `SUPERADMIN`) y una sede activa, y un veterinario, tarjeta profesional.
- La contraseña temporal (al crear y al restablecer) se entrega **una sola vez**; solo se guarda su hash y ninguna respuesta lo incluye.
- Un usuario nunca se borra: se desactiva y su siguiente inicio de sesión se rechaza. Crear y reactivar cuentan contra el límite de usuarios activos del plan (`LIMITE_PLAN_ALCANZADO`); no se desactiva ni se quita el rol al último administrador activo (`ULTIMO_ADMINISTRADOR`).
- Los cambios de roles y sedes aplican desde la siguiente sesión (máximo 60 minutos).
- Pantalla «Usuarios y roles»: `npm run dev` en `frontend/` y <http://localhost:5170/usuarios>.

## Consultar datos de plataforma (M0-005, servicio S-M0-01)

Servicio de solo lectura que usan los demás módulos, siempre con el token del usuario (`Authorization: Bearer`; `X-Modulo-Cliente` y `X-Correlacion-Id` opcionales). Los campos son los de `docs/contratos-integracion.md` de la raíz:

- `GET /api/usuarios?rol=VETERINARIO&sedeId=...&activo=true`: solo `ADMIN_CLINICA` (M2 reenvía el token del administrador que usa su pantalla). `rol` es obligatorio (sin él, `400 DATOS_INVALIDOS`); los inactivos solo salen con `activo=false`.
- `GET /api/sedes?activa=true`: cualquier usuario de la clínica; `telefono` es texto o `null`.
- `GET /api/clinica`: cualquier usuario de la clínica (nombre comercial, razón social, NIT, zona horaria y plan).
- La clínica sale del token (nunca de un parámetro) y ninguna respuesta lleva contraseñas, intentos fallidos ni datos de bloqueo. La prueba de contrato está en `test/contract/s-m0-01.e2e-spec.ts` (`npm run test:e2e`).
- El frontend muestra la sede activa en la barra lateral (`GET /api/sedes`) y la recuerda en la sesión del navegador.

## Pruebas

```bash
npm run typecheck
npm run lint
npm test               # unitarias, arquitectura y contrato
npm run test:e2e       # la app completa con adaptadores en memoria
```

Las pruebas de integración contra PostgreSQL y RabbitMQ reales se omiten hasta que definas `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`.
