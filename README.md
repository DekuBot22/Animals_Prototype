# Animals Prototype — Veterinaria SaaS

Plataforma SaaS para clínicas veterinarias dividida en cinco módulos, con el método SDD de HOSPITUA (spec → plan → implementación → caso de prueba). Es **un solo repositorio** (`Animals_Prototype`) con los cinco módulos dentro; cada módulo es un servicio NestJS independiente con su propia base de datos.

## Estructura

```text
Animals_Prototype/
├── README.md                 # este archivo
├── docker-compose.yml        # PostgreSQL, RabbitMQ y Mailpit para los cinco módulos
├── docs/                     # común a los cinco módulos
│   ├── plan-plataforma.md        # decisiones comunes (stack, sesión, eventos, errores, datos, fases)
│   ├── contratos-integracion.md  # única fuente de verdad de REST y eventos entre módulos
│   ├── mapa-de-features.md       # fases, orden, dependencias y los 5 flujos de punta a punta
│   ├── diccionario.md            # lenguaje ubicuo
│   ├── verificacion-coherencia.md
│   ├── spec-template.md, plan-template.md, test-case-template.md, sdd-guide.MD
│   └── entorno-local/init-dbs.sql
├── modulo-0-plataforma/      # M0 (5 features)
├── modulo-1-pacientes/       # M1 (15 features)
├── modulo-2-agenda/          # M2 (18 features)
├── modulo-3-facturacion/     # M3 (14 features)
└── modulo-4-farmacia/        # M4 (12 features)
```

Cada módulo tiene la misma forma que `Hospitua-Module-3`:

```text
modulo-N-.../
├── README.md
├── .env.example, .gitignore, .nvmrc, package.json, tsconfig*.json, nest-cli.json
├── docs/plan-tecnico-base.md
├── features/NNN-slug/{1-functional,2-technical,3-implementation,4-testing}
├── prisma/, src/, test/, scripts/
└── frontend/                 # pantallas del módulo (por ahora solo M0)
```

## 1. Qué hay hoy (estado real)

| Módulo | Documentación (specs y planes) | Código |
|---|---|---|
| M0 Plataforma | 5 features completas | Base técnica común + frontend de M0 (4 pantallas, compila y pasa 57 pruebas). El backend de las 5 features de M0 NO está implementado todavía |
| M1 Pacientes | 15 features completas | Solo la base técnica común |
| M2 Agenda | 18 features completas | Solo la base técnica común |
| M3 Facturación | 14 features completas | Solo la base técnica común |
| M4 Farmacia | 12 features completas | Solo la base técnica común |

La base técnica común (verificada en este equipo con `npm run typecheck`, `npm run lint`, `npm test` y `npm run test:e2e`, sin base de datos ni RabbitMQ): autenticación con JWT y JWKS, roles y sedes, manejo de errores que nunca responde 5xx, mensajería con outbox e inbox, cliente HTTP entre módulos, consecutivos, paginación, salud y Swagger. Las pruebas de integración contra PostgreSQL y RabbitMQ reales están escritas pero se omiten hasta que definas `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`: no se pudieron correr aquí.

Reglas de diseño que decidió el orquestador y que el equipo debe confirmar están en las Notes de cada `plan.md` como "Decisión de diseño (por confirmar con el equipo)".

## 2. Requisitos en Windows

- Node 22 LTS (cada módulo trae `.nvmrc`).
- Docker Desktop (PostgreSQL 16, RabbitMQ 3.13 y Mailpit).
- Git.

## 3. Levantar la base de datos y RabbitMQ

Desde la raíz del repositorio, una sola vez para los cinco módulos:

```powershell
docker compose up -d --wait
```

Crea las cinco bases (plataforma, pacientes, agenda, facturacion, farmacia) y sus bases de prueba.

## 4. Probar un módulo (ejemplo M2)

```powershell
cd modulo-2-agenda
Copy-Item .env.example .env
npm install
npm run prisma:generate
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

Para arrancarlo: `npm run prisma:migrate` y `npm run start:dev`. Sin un M0 real, `npm run token:dev -- --roles ADMIN_CLINICA --sedes <sedeId>` firma tokens de desarrollo. Swagger queda en `http://localhost:3002/docs` (el puerto es el del `.env`).

Puertos: M0 3000, M1 3001, M2 3002, M3 3003, M4 3004; pantallas 5170 a 5174.

## 5. Frontend de M0

```powershell
cd modulo-0-plataforma/frontend
npm install
npm run dev      # http://localhost:5170
npm test
```

## 6. Subir a GitHub (lo haces tú)

Repositorio: https://github.com/DekuBot22/Animals_Prototype.git. Todo se sube desde la raíz (esta carpeta):

```powershell
git init -b main
git remote add origin https://github.com/DekuBot22/Animals_Prototype.git
git status                      # revisa que NO aparezcan CLAUDE.md, _to_delete, .idea, node_modules ni .env
git add .
git commit -m "Documentación SDD y base técnica de los cinco módulos"
git branch develop
git push -u origin main develop
```

Si el repositorio de GitHub ya tiene algún archivo (por ejemplo un README creado al hacerlo), antes del `push` trae esa historia con `git pull origin main --allow-unrelated-histories` y resuelve el conflicto si lo hay.

`CLAUDE.md` (guía para Claude Code), `_to_delete/` y `.idea/` están en el `.gitignore` de la raíz: se quedan solo en tu equipo. Cada módulo tiene además su propio `.gitignore` (`node_modules`, `dist`, `.env`).

Ramas: `main` y `develop` del repositorio; cada feature en `feature/MN-NNN-nombre` desde `develop`.

## 7. Por dónde seguir

1. Implementar M0 (features 001, 004, 003, 002, 005) siguiendo cada `plan.md` y su orden de dependencias. Es el primero porque los otros cuatro validan su sesión.
2. Fase 1 de los demás módulos según `docs/mapa-de-features.md`.
3. Por cada feature: marcar tareas `[x]` en su plan, escribir `3-implementation/implementacion.md` y `4-testing/TC-NNN-...md`.
