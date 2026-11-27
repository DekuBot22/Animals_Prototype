# M4 · Farmacia e Inventario

Es dueño de: Productos con precio base, proveedores, lotes, existencias, recetas por dispensar y órdenes de compra.

- Servicio `farmacia` en el puerto 3004 · frontend en 5174 · base `farmacia`.
- Diagrama de casos de uso: https://claude.ai/artifact/3oLirqVY4NwvYSt8L9adQY
- Empiece por [`docs/plan-plataforma.md`](../docs/plan-plataforma.md) de la raíz, luego [`docs/plan-tecnico-base.md`](docs/plan-tecnico-base.md) (Phase 1 y 2) y después cada feature en el orden de ese plan.

## Features

| ID | Caso de uso | Tipo | Fase | Spec | Plan |
|---|---|---|---|---|---|
| `M4-001` | Gestionar proveedores | PANTALLA | 1 | [spec](features/001-gestionar-proveedores/1-functional/gestionar_proveedores.md) | [plan](features/001-gestionar-proveedores/2-technical/plan.md) |
| `M4-002` | Gestionar productos | PANTALLA | 1 | [spec](features/002-gestionar-productos/1-functional/gestionar_productos.md) | [plan](features/002-gestionar-productos/2-technical/plan.md) |
| `M4-003` | Registrar entrada de mercancía | PANTALLA | 1 | [spec](features/003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) | [plan](features/003-registrar-entrada-de-mercancia/2-technical/plan.md) |
| `M4-004` | Consultar existencias y kardex | PANTALLA | 1 | [spec](features/004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md) | [plan](features/004-consultar-existencias-y-kardex/2-technical/plan.md) |
| `M4-005` | Registrar ajuste de inventario | EXTENSION | 1 | [spec](features/005-registrar-ajuste-de-inventario/1-functional/registrar_ajuste_de_inventario.md) | [plan](features/005-registrar-ajuste-de-inventario/2-technical/plan.md) |
| `M4-006` | Consultar productos y existencias | SERVICIO | 1 | [spec](features/006-consultar-productos-y-existencias/1-functional/consultar_productos_y_existencias.md) | [plan](features/006-consultar-productos-y-existencias/2-technical/plan.md) |
| `M4-007` | Descontar insumos aplicados | EVENTO | 2 | [spec](features/007-descontar-insumos-aplicados/1-functional/descontar_insumos_aplicados.md) | [plan](features/007-descontar-insumos-aplicados/2-technical/plan.md) |
| `M4-008` | Registrar receta por dispensar | EVENTO | 2 | [spec](features/008-registrar-receta-por-dispensar/1-functional/registrar_receta_por_dispensar.md) | [plan](features/008-registrar-receta-por-dispensar/2-technical/plan.md) |
| `M4-009` | Dispensar receta | PANTALLA | 2 | [spec](features/009-dispensar-receta/1-functional/dispensar_receta.md) | [plan](features/009-dispensar-receta/2-technical/plan.md) |
| `M4-010` | Descontar productos vendidos | EVENTO | 2 | [spec](features/010-descontar-productos-vendidos/1-functional/descontar_productos_vendidos.md) | [plan](features/010-descontar-productos-vendidos/2-technical/plan.md) |
| `M4-011` | Consultar alertas de stock y vencimiento | PANTALLA | 3 | [spec](features/011-consultar-alertas-de-stock-y-vencimiento/1-functional/consultar_alertas_de_stock_y_vencimiento.md) | [plan](features/011-consultar-alertas-de-stock-y-vencimiento/2-technical/plan.md) |
| `M4-012` | Generar orden de compra | PANTALLA | 3 | [spec](features/012-generar-orden-de-compra/1-functional/generar_orden_de_compra.md) | [plan](features/012-generar-orden-de-compra/2-technical/plan.md) |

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
cd modulo-4-farmacia
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

El servicio queda en `http://localhost:3004` y la documentación Swagger en `http://localhost:3004/docs`.

## Pruebas

```bash
npm run typecheck
npm run lint
npm test               # unitarias, arquitectura y contrato
npm run test:e2e       # la app completa con adaptadores en memoria
```

Las pruebas de integración contra PostgreSQL y RabbitMQ reales se omiten hasta que definas `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`.
