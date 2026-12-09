# M1 · Pacientes e Historia Clínica

Es dueño de: Tutores, mascotas, catálogo de servicios con precio base, atenciones, vacunas, recetas e historia clínica.

- Servicio `pacientes` en el puerto 3001 · frontend en 5171 · base `pacientes`.
- Diagrama de casos de uso: https://claude.ai/artifact/5F8TTpvt1nu8qs822bqPQ2
- Empiece por [`docs/plan-plataforma.md`](../docs/plan-plataforma.md) de la raíz, luego [`docs/plan-tecnico-base.md`](docs/plan-tecnico-base.md) (Phase 1 y 2) y después cada feature en el orden de ese plan.

## Features

| ID | Caso de uso | Tipo | Fase | Spec | Plan |
|---|---|---|---|---|---|
| `M1-001` | Configurar especies y esquemas de vacunas | PANTALLA | 1 | [spec](features/001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md) | [plan](features/001-configurar-especies-y-esquemas-de-vacunas/2-technical/plan.md) |
| `M1-002` | Gestionar servicios y precio base | PANTALLA | 1 | [spec](features/002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md) | [plan](features/002-gestionar-servicios-y-precio-base/2-technical/plan.md) |
| `M1-003` | Gestionar tutores | PANTALLA | 1 | [spec](features/003-gestionar-tutores/1-functional/gestionar_tutores.md) | [plan](features/003-gestionar-tutores/2-technical/plan.md) |
| `M1-004` | Gestionar mascotas | PANTALLA | 1 | [spec](features/004-gestionar-mascotas/1-functional/gestionar_mascotas.md) | [plan](features/004-gestionar-mascotas/2-technical/plan.md) |
| `M1-005` | Registrar fallecimiento | EXTENSION | 1 | [spec](features/005-registrar-fallecimiento/1-functional/registrar_fallecimiento.md) | [plan](features/005-registrar-fallecimiento/2-technical/plan.md) |
| `M1-006` | Consultar paciente y tutor | SERVICIO | 1 | [spec](features/006-consultar-paciente-y-tutor/1-functional/consultar_paciente_y_tutor.md) | [plan](features/006-consultar-paciente-y-tutor/2-technical/plan.md) |
| `M1-007` | Consultar catálogo de servicios | SERVICIO | 1 | [spec](features/007-consultar-catalogo-de-servicios/1-functional/consultar_catalogo_de_servicios.md) | [plan](features/007-consultar-catalogo-de-servicios/2-technical/plan.md) |
| `M1-008` | Consultar productos y existencias (M4) | CLIENTE | 1 | [spec](features/008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md) | [plan](features/008-consultar-productos-y-existencias-m4/2-technical/plan.md) |
| `M1-009` | Registrar atención clínica | PANTALLA | 2 | [spec](features/009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md) | [plan](features/009-registrar-atencion-clinica/2-technical/plan.md) |
| `M1-010` | Registrar servicios e insumos aplicados | INCLUSION | 2 | [spec](features/010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md) | [plan](features/010-registrar-servicios-e-insumos-aplicados/2-technical/plan.md) |
| `M1-011` | Emitir receta | EXTENSION | 2 | [spec](features/011-emitir-receta/1-functional/emitir_receta.md) | [plan](features/011-emitir-receta/2-technical/plan.md) |
| `M1-012` | Firmar consentimiento informado | EXTENSION | 2 | [spec](features/012-firmar-consentimiento-informado/1-functional/firmar_consentimiento_informado.md) | [plan](features/012-firmar-consentimiento-informado/2-technical/plan.md) |
| `M1-013` | Consultar historia clínica | PANTALLA | 3 | [spec](features/013-consultar-historia-clinica/1-functional/consultar_historia_clinica.md) | [plan](features/013-consultar-historia-clinica/2-technical/plan.md) |
| `M1-014` | Agregar adenda | EXTENSION | 3 | [spec](features/014-agregar-adenda/1-functional/agregar_adenda.md) | [plan](features/014-agregar-adenda/2-technical/plan.md) |
| `M1-015` | Consultar carnet de vacunación | PANTALLA | 3 | [spec](features/015-consultar-carnet-de-vacunacion/1-functional/consultar_carnet_de_vacunacion.md) | [plan](features/015-consultar-carnet-de-vacunacion/2-technical/plan.md) |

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
cd modulo-1-pacientes
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

El servicio queda en `http://localhost:3001` y la documentación Swagger en `http://localhost:3001/docs`.

## Pruebas

```bash
npm run typecheck
npm run lint
npm test               # unitarias, arquitectura y contrato
npm run test:e2e       # la app completa con adaptadores en memoria
```

Las pruebas de integración contra PostgreSQL y RabbitMQ reales se omiten hasta que definas `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`.

<!-- // Feature BASE -->
<!-- // Feature M1-009 -->

M1 publica eventos mediante el outbox. Su configuración declara cero colas en `colasConsumidas`, por lo que el módulo carece de inbox (`evento_procesado`) y su suite de persistencia omite los cuatro casos de inbox.
