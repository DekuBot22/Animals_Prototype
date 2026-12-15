<!-- Feature M3-002 -->
# Implementation Plan: Configurar recargos

**Date**: 2026-11-26  
**Spec**: [configurar_recargos.md](../1-functional/configurar_recargos.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `configuracion` · **Feature**: `M3-002` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md)  

## Summary

El administrador define el recargo nocturno (porcentaje y horario) y el recargo festivo (porcentaje y si incluye domingos), y a qué categorías de servicio aplican. Se calculan sobre el precio base de los servicios clínicos según la hora local de inicio de la atención; si aplican los dos, se toma el mayor.

- Expone 3 endpoint(s) REST propios con guard de rol.
- Crea las tablas `regla_recargo`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `regla_recargo`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Los recargos no se suman: se aplica el mayor. El recargo se fija al registrar el cargo y no cambia después.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/002-configurar-recargos/
├── 1-functional/configurar_recargos.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-002-configurar-recargos.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── configuracion/
│   │       └── regla-recargo.ts
│   ├── errors/
│   │   └── recargo-invalido.error.ts
│   └── ports/
│       ├── in/
│       │   └── configuracion/
│       │       └── configurar-recargos.use-case.ts
│       └── out/
│           └── configuracion/
│               └── regla-recargo.repository.port.ts
├── application/
│   └── services/
│       └── configuracion/
│           └── configurar-recargos.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── configuracion/
    │   │           └── configurar-recargos.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── configuracion/
    │               └── prisma-regla-recargo.repository.ts
    └── config/
        └── configuracion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_configurar_recargos/
        └── migration.sql

test/
├── unit/
│   └── configuracion/
│       └── configurar-recargos.service.spec.ts
├── e2e/
│   └── configurar-recargos.e2e-spec.ts
└── integration/
    └── configuracion/
        └── configurar-recargos.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── configuracion/
            └── ConfigurarRecargosPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-002`.

## Modelo de datos

### `regla_recargo` — Recargos nocturno y festivo

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| tipo | text | `NOCTURNO` \| `FESTIVO`; UNIQUE(clinica_id, tipo) |
| porcentaje | numeric(5,2) | 0 a 100 |
| hora_inicio, hora_fin | time | Solo `NOCTURNO`; puede cruzar la medianoche |
| incluye_domingos | bool | Solo `FESTIVO` |
| categorias_servicio | text[] | Al menos una categoría de servicio de M1 |
| activa | bool |  |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/recargos` | ADMIN_CLINICA | No |
| `PUT /admin/recargos/{tipo}` | ADMIN_CLINICA | No |
| `GET /admin/recargos/simulacion` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/recargos` — Reglas configuradas

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ items }` con `version`

### `PUT /admin/recargos/{tipo}` — Crea o actualiza la regla `NOCTURNO` o `FESTIVO`

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| porcentaje | decimal | Sí |  |
| activa | bool | Sí |  |
| horaInicio, horaFin | string HH:MM | Si es NOCTURNO |  |
| incluyeDomingos | bool | Si es FESTIVO |  |
| categoriasServicio | enum[] | Sí | Categorías de M1 |
| version | int | Si ya existe |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `RECARGO_INVALIDO` | La regla de recargo no es válida (horas, porcentaje o categorías). |
| 400 | `PORCENTAJE_INVALIDO` | El porcentaje debe estar entre 0 y 100 con máximo 2 decimales. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /admin/recargos/simulacion` — Qué recargo aplicaría

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| fechaHora | query datetime | Sí | Con offset |
| categoriaServicio | query | Sí |  |

**Respuesta**: 200 `{ tipo: NOCTURNO | FESTIVO | null, porcentaje }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `PORCENTAJE_INVALIDO` | 400 | El porcentaje debe estar entre 0 y 100 con máximo 2 decimales. |
| `RECARGO_INVALIDO` | 400 | La regla de recargo no es válida (horas, porcentaje o categorías). |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-002-configurar-recargos` desde `develop` — La rama corresponde a Jorge y queda fuera del encargo.
- [x] T002 Migración Prisma `<fecha>_configurar_recargos` con `regla_recargo` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — El orquestador aplicó las tres migraciones de M3 en una base nueva de PostgreSQL 16 el 14-dic-2026, con `pruebas-reales.ps1`. La integración de M3 dio 35 de 35.
- [x] T003 Registrar en `src/infrastructure/config/configuracion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/configuracion/`: `ReglaRecargo` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `RECARGO_INVALIDO` → 400. Reutiliza `PORCENTAJE_INVALIDO` (M3-001)
- [x] T006 Puerto de entrada `ConfigurarRecargosUseCase` y puertos de salida (acceso a datos de `regla_recargo`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — El orquestador verificó el aislamiento con PostgreSQL 16 el 14-dic-2026.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador configura los recargos (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero cobrar un recargo por atender de noche o en festivo, para reflejar el costo de esos turnos.

**Independent Test**: Se puede configurar el recargo nocturno y verificar el cargo de una urgencia de las 23:00.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Nocturno»: dado recargo nocturno de 30 % de 19:00 a 07:00 para `CONSULTA` y `URGENCIA`, cuando se registra una urgencia iniciada a las 22:55, entonces el cargo del servicio lleva 30 % de recargo (`test/e2e/configurar-recargos.e2e-spec.ts`) — Verificado con FR-003 y simulación hasta M3-004.
- [x] T009 [P] [US1] Prueba «Ambos»: dado nocturno 30 % y festivo 25 %, cuando llega una urgencia de las 23:00 de un festivo, entonces se aplica 30 % (el mayor), no 55 % (`test/e2e/configurar-recargos.e2e-spec.ts`) — Verificado con FR-003 y simulación hasta M3-004.
- [x] T010 [P] [US1] Prueba «Categoría excluida»: dado recargo solo para `URGENCIA`, cuando llega una vacunación de noche, entonces no lleva recargo (`test/e2e/configurar-recargos.e2e-spec.ts`) — Verificado con FR-003 y simulación hasta M3-004.
- [x] T011 [P] [US1] Prueba «Horas inválidas»: dado un horario de 19:00 a 19:00, cuando se guarda, entonces se rechaza con `RECARGO_INVALIDO` (`test/e2e/configurar-recargos.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Desactivar»: dado un recargo nocturno activo, cuando el administrador lo desactiva, entonces deja de aplicarse a los cargos nuevos y los ya registrados no cambian (`test/e2e/configurar-recargos.e2e-spec.ts`) — Verificado con FR-003 y simulación. T024 cubre la persistencia pendiente.
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/configuracion/configurar-recargos.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/configuracion/configurar-recargos.repository.spec.ts`) — El orquestador la corrió con PostgreSQL 16 el 14-dic-2026: 5 de 5. Si se quita la `version` del `where` al editar, falla «Dos PUT simultáneos al editar».

### Implementation for User Story 1

- [x] T015 [US1] `GET /admin/recargos` (Reglas configuradas): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T016 [US1] `PUT /admin/recargos/{tipo}` (Crea o actualiza la regla `NOCTURNO` o `FESTIVO`): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `RECARGO_INVALIDO`, `PORCENTAJE_INVALIDO`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] Servicio de dominio puro `CalculadoraRecargo` (fecha y hora local, festivos, domingo, horario que cruza medianoche, regla del mayor) con pruebas de borde a las 06:59, 07:00, 18:59 y 19:00
- [x] T018 [US1] Puerto `CalendarioFestivosPort` con adaptador que responde "no festivo"; M3-003 lo reemplaza por el adaptador sobre `festivo`
- [x] T019 [US1] Pantalla «Recargos nocturno y festivo» (`/configuracion/recargos`) en `frontend/src/pages/configuracion/ConfigurarRecargosPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — El orquestador la verificó el 14-dic-2026: build de Vite y Vitest 54 de 54. La ruptura de la recarga por conflicto falla en Vitest.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador simula un recargo (Prioridad: P3)

**Goal**: Como administrador, quiero probar qué recargo aplicaría a una fecha y hora, para verificar la configuración antes de usarla.

**Independent Test**: Se puede simular una fecha y hora y ver el recargo que aplicaría.

### Tests for User Story 2

- [x] T020 [P] [US2] Prueba «Simulación»: dado nocturno de 19:00 a 07:00, cuando se simula el martes a las 06:30 para `CONSULTA`, entonces responde `NOCTURNO` 30 % (`test/e2e/configurar-recargos.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T021 [US2] `GET /admin/recargos/simulacion` (Qué recargo aplicaría): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T022 Cubrir con prueba y código: Los recargos no aplican a productos ni a estancias. — Verificados el contrato de entrada y el rechazo previo al cálculo. M3-004 deberá omitir la llamada.
- [x] T023 Cubrir con prueba y código: Un horario nocturno puede cruzar la medianoche (19:00 a 07:00).
- [x] T024 Cubrir con prueba y código: Cambiar o desactivar una regla no altera cargos ya registrados. — El orquestador lo verificó con PostgreSQL 16 el 15-dic-2026: el cargo nocturno almacenado no cambia al editar ni al desactivar la regla (prueba de M3-004).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T025 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T026 Verificar NFR-001 — Exactitud: el cálculo usa la zona horaria de la clínica que trae el aviso, nunca la del servidor. — *técnico*: `zonaHoraria` del sobre del evento — Verificadas la zona explícita de FR-003 y la del token. M3-004 aportará el sobre.
- [x] T027 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature — SC-001 y SC-002 medidos sobre cargos almacenados con PostgreSQL 16 el 15-dic-2026: los cargos nocturno y festivo llevan su recargo, y la urgencia nocturna de un festivo guarda uno solo, el mayor (prueba de M3-004).
- [x] T028 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-002-configurar-recargos.md` con `docs/test-case-template.md`
- [x] T029 Revisar la marca `// Feature M3-002` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P3)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

### Decisión de diseño (por confirmar con el equipo)

1. Las horas locales tienen formato `HH:MM`, de 00:00 a 23:59. El inicio se incluye y el fin se excluye. Si la franja cruza medianoche se acepta desde el inicio o antes del fin. De 19:00 a 07:00 aplican 06:59 y 19:00. Quedan fuera 07:00 y 18:59.
2. El festivo cubre todo el día local si lo indica `CalendarioFestivosPort` o si es domingo local con `incluyeDomingos`. El adaptador provisional devolvía falso hasta M3-003, que lo reemplazó por la consulta de `festivo`. Las pruebas usan un doble.
3. Gana el mayor porcentaje sin sumar. En empate se informa `NOCTURNO`. Una regla activa del 0 % conserva su tipo.
4. El PUT devuelve 400 `DATOS_INVALIDOS` por tipo desconocido, campos ausentes o ajenos, formato de hora incorrecto o categoría ajena a las nueve de M1 ([contrato](../../../../docs/contratos-integracion.md), línea 72). Horas iguales y categorías vacías o repetidas producen `RECARGO_INVALIDO`. Porcentaje fuera de 0 a 100 o con más de dos decimales produce `PORCENTAJE_INVALIDO`.
5. La creación omite `version`. La edición requiere la versión vigente. Un desacuerdo o una creación concurrente perdida devuelve 409 `VERSION_EN_CONFLICTO`. La auditoría usa la hora de PostgreSQL.
6. GET lista solo las reglas existentes, de cero a dos, con versión y porcentaje en texto de dos decimales. No hay siembra.
7. La simulación exige fecha y hora con desplazamiento y categoría válida de M1. Usa la zona del token, sin escrituras. Devuelve tipo y porcentaje o `{ "tipo": null, "porcentaje": "0.00" }`. Una entrada inválida devuelve 400 `DATOS_INVALIDOS`.
8. `RecargosService.recargo(clinicaId, categoriaServicio, instante, zonaHoraria, tx?)` recibe la zona del sobre de M3-004 y devuelve tipo y porcentaje Decimal o `null`. Reutiliza la transacción del llamador para reglas y calendario. La simulación llama al mismo servicio.
9. Hasta M3-004 se verifican T008 a T010, T012 y T024 con el servicio y la simulación. Solo se admiten categorías de servicios de M1. Productos y estancias quedan fuera del cálculo.
10. La pantalla «Recargos nocturno y festivo» en `/configuracion/recargos` es exclusiva de `ADMIN_CLINICA`. Tiene un formulario por regla y un bloque de simulación.
11. El `PUT` responde 200 con la regla guardada, incluidos `tipo` y `version`. Solo se exponen los campos propios de cada tipo.
12. El `GET` presenta primero la regla `NOCTURNO` y después la `FESTIVO`.
13. El simulador de la pantalla convierte la fecha y hora local elegida a un instante en la zona de la clínica:
    - una hora que no existe por cambio de hora se marca como error del campo;
    - una hora repetida usa la primera ocurrencia, lo que no cambia el recargo, porque depende solo de la fecha y la hora locales;
    - si el desfase histórico de la zona tiene segundos, envía el mismo instante en UTC (`Z`).
14. Una `version` 0, negativa o mayor o igual a 2147483647 responde 409 `VERSION_EN_CONFLICTO`, no 400, igual que el emisor de M3-001.
15. Un porcentaje que no es texto decimal simple (`"1e1"`, `"30."`, un número JSON) responde 400 `DATOS_INVALIDOS`. Un porcentaje bien escrito pero fuera de 0 a 100 o con más de 2 decimales responde 400 `PORCENTAJE_INVALIDO`. Es el criterio de las tarifas de M3-001.
