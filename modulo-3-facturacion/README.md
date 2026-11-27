# M3 · Facturación y Caja

Es dueño de: Impuestos, recargos, festivos, cargos, facturas, pagos, caja y ventas de mostrador.

- Servicio `facturacion` en el puerto 3003 · frontend en 5173 · base `facturacion`.
- Diagrama de casos de uso: https://claude.ai/artifact/Y9NjAR2sggzUGCCxMayzzY
- Empiece por [`docs/plan-plataforma.md`](../docs/plan-plataforma.md) de la raíz, luego [`docs/plan-tecnico-base.md`](docs/plan-tecnico-base.md) (Phase 1 y 2) y después cada feature en el orden de ese plan.

## Features

| ID | Caso de uso | Tipo | Fase | Spec | Plan |
|---|---|---|---|---|---|
| `M3-001` | Configurar impuestos y facturación | PANTALLA | 1 | [spec](features/001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) | [plan](features/001-configurar-impuestos-y-facturacion/2-technical/plan.md) |
| `M3-002` | Configurar recargos | PANTALLA | 1 | [spec](features/002-configurar-recargos/1-functional/configurar_recargos.md) | [plan](features/002-configurar-recargos/2-technical/plan.md) |
| `M3-003` | Gestionar calendario de festivos | PANTALLA | 1 | [spec](features/003-gestionar-calendario-de-festivos/1-functional/gestionar_calendario_de_festivos.md) | [plan](features/003-gestionar-calendario-de-festivos/2-technical/plan.md) |
| `M3-004` | Registrar cargos de la atención | EVENTO | 2 | [spec](features/004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md) | [plan](features/004-registrar-cargos-de-la-atencion/2-technical/plan.md) |
| `M3-005` | Liquidar estancia hospitalaria | EVENTO | 3 | [spec](features/005-liquidar-estancia-hospitalaria/1-functional/liquidar_estancia_hospitalaria.md) | [plan](features/005-liquidar-estancia-hospitalaria/2-technical/plan.md) |
| `M3-006` | Registrar cargos de dispensación | EVENTO | 2 | [spec](features/006-registrar-cargos-de-dispensacion/1-functional/registrar_cargos_de_dispensacion.md) | [plan](features/006-registrar-cargos-de-dispensacion/2-technical/plan.md) |
| `M3-007` | Consultar productos y existencias (M4) | CLIENTE | 2 | [spec](features/007-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md) | [plan](features/007-consultar-productos-y-existencias-m4/2-technical/plan.md) |
| `M3-008` | Registrar venta de mostrador | PANTALLA | 2 | [spec](features/008-registrar-venta-de-mostrador/1-functional/registrar_venta_de_mostrador.md) | [plan](features/008-registrar-venta-de-mostrador/2-technical/plan.md) |
| `M3-009` | Consultar paciente y tutor (M1) | CLIENTE | 2 | [spec](features/009-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md) | [plan](features/009-consultar-paciente-y-tutor-m1/2-technical/plan.md) |
| `M3-010` | Facturar cuenta | PANTALLA | 2 | [spec](features/010-facturar-cuenta/1-functional/facturar_cuenta.md) | [plan](features/010-facturar-cuenta/2-technical/plan.md) |
| `M3-011` | Abrir y cerrar caja | PANTALLA | 2 | [spec](features/011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md) | [plan](features/011-abrir-y-cerrar-caja/2-technical/plan.md) |
| `M3-012` | Registrar pago | PANTALLA | 2 | [spec](features/012-registrar-pago/1-functional/registrar_pago.md) | [plan](features/012-registrar-pago/2-technical/plan.md) |
| `M3-013` | Transmitir factura electrónica | EXTENSION | 3 | [spec](features/013-transmitir-factura-electronica/1-functional/transmitir_factura_electronica.md) | [plan](features/013-transmitir-factura-electronica/2-technical/plan.md) |
| `M3-014` | Anular factura | PANTALLA | 3 | [spec](features/014-anular-factura/1-functional/anular_factura.md) | [plan](features/014-anular-factura/2-technical/plan.md) |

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
cd modulo-3-facturacion
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

El servicio queda en `http://localhost:3003` y la documentación Swagger en `http://localhost:3003/docs`.

## Pruebas

```bash
npm run typecheck
npm run lint
npm test               # unitarias, arquitectura y contrato
npm run test:e2e       # la app completa con adaptadores en memoria
```

Las pruebas de integración contra PostgreSQL y RabbitMQ reales se omiten hasta que definas `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`.
