# Implementación: Configurar especies y esquemas de vacunas (M1-001)

**Spec**: [configurar_especies_y_esquemas_de_vacunas.md](../1-functional/configurar_especies_y_esquemas_de_vacunas.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-001-configurar-especies-y-esquemas-de-vacunas.md](../4-testing/TC-001-configurar-especies-y-esquemas-de-vacunas.md)
**Rama**: `feature/M1-001-configurar-especies-y-esquemas-de-vacunas` (la crea el usuario)

Mapa de dónde está el código de M1-001, repartido por capas hexagonales en `src/`, `test/`, `prisma/` y `frontend/`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-001`. Los archivos de la base que esta feature tocó (`src/app.module.ts`, `prisma/schema.prisma`, `frontend/src/lib/roles.ts`, `frontend/src/App.tsx`, `test/architecture/marca-y-aislamiento.spec.ts`) llevan `// Feature M1-001` debajo de su marca `// Feature BASE`.

---

## 1. Recorrido de una petición

`PUT /admin/esquemas-vacunacion/{especieId}` con el token de un administrador:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('ADMIN_CLINICA'): otro rol → 403 PROHIBIDO
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 ESPECIE_NO_ENCONTRADA; cuerpo → 400 DATOS_INVALIDOS
     ─► ConfigurarEspeciesYEsquemasDeVacunasController   solo traduce HTTP
     ─► ConfigurarEspeciesYEsquemasDeVacunasService      (caso de uso)
          ├─ clinicaListaDe(actor)    la clínica es la del token; siembra las especies por defecto una vez
          └─ TransaccionPort.ejecutar ──► una transacción:
                EspecieRepositoryPort.buscarPorId     404 si no existe o es de otra clínica
                EsquemaVacunacion.reemplazarCon       valida dosis (código, orden, edad, intervalo), conserva el id por código,
                                                      marca inactivas las que ya no vienen
                EsquemaVacunacionRepositoryPort       crea la cabecera, o la guarda con UPDATE … WHERE id AND clinica_id AND version
                EsquemaDosisRepositoryPort            crea/actualiza dosis; nada se borra
◄─── 200 { especieId, nombre, version, actualizadoEn, dosis[] }
```

- **Atomicidad (NFR-001).** Cabecera y dosis se guardan en una sola transacción; si algo falla el esquema anterior queda intacto.
- **Concurrencia.** `updateMany` con `clinicaId`, `version` y `version: { increment: 1 }`; `count = 0` → `VERSION_EN_CONFLICTO` (409).
- **Siembra.** `createMany({ skipDuplicates: true })` (equivale a `ON CONFLICT DO NOTHING`) en el primer acceso de la clínica; el servicio recuerda en memoria las clínicas ya sembradas.
- **Nada se borra (BR-002).** Desactivar es `activa = false`; una prueba de arquitectura verifica que la persistencia no hace `delete`.
- **Fechas.** `actualizadoEn` se devuelve con el offset de la zona de la clínica; la pantalla lo formatea con `formatearFechaHora(…, sesion.zonaHoraria)`.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/catalogos/nombre-catalogo.ts` | Nombre de catálogo: recorta, obligatorio, ≤ 100 | FR-001 |
| `src/domain/model/catalogos/especie.ts` | `Especie`, código `^[A-Z_]{3,20}$`, `ESPECIES_POR_DEFECTO` | FR-001, FR-007 |
| `src/domain/model/catalogos/raza.ts` | `Raza`; `claveDeNombreDeRaza` compara sin mayúsculas | FR-002, FR-004 |
| `src/domain/model/catalogos/esquema-vacunacion.ts` | `EsquemaVacunacion`, `DosisEsquema`; `reemplazarCon`, `proximaDosisDesde`; códigos únicos, máx. 50 dosis | FR-003, FR-005, BR-001 |
| `src/domain/errors/` | `especie-no-encontrada`, `raza-no-encontrada`, `especie-duplicada`, `raza-duplicada`, `dosis-duplicada` | FR-002, FR-003 |
| `src/domain/ports/in/catalogos/configurar-especies-y-esquemas-de-vacunas.use-case.ts` | Puerto de entrada con vistas y comandos | todos |
| `src/domain/ports/out/catalogos/*.repository.port.ts`, `out/generador-id.port.ts` | Puertos de salida | todos |

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/catalogos/configurar-especies-y-esquemas-de-vacunas.service.ts` | Caso de uso: listar, crear/editar especie y raza, leer y reemplazar esquema, siembra |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/persistence/catalogos/prisma-{especie,raza,esquema-vacunacion,esquema-dosis}.repository.ts` | Prisma tipado; siempre filtra por `clinicaId` |
| `src/infrastructure/adapters/out/sistema/generador-id-crypto.ts` | `randomUUID` |
| `src/infrastructure/adapters/in/http/catalogos/catalogos.dto.ts` | DTOs con `class-validator` y Swagger |
| `src/infrastructure/adapters/in/http/catalogos/configurar-especies-y-esquemas-de-vacunas.controller.ts` | 7 endpoints con roles y OpenAPI |
| `src/infrastructure/adapters/in/http/contexto/usuario-actual.decorator.ts` | Actor desde el token |
| `src/infrastructure/config/catalogos.module.ts` | Único lugar donde se cablean los puertos |
| `prisma/schema.prisma`, `prisma/migrations/20261201000100_configurar_especies_y_esquemas_de_vacunas/migration.sql` | Modelos, índices, CHECK y el índice único `(clinica_id, especie_id, lower(nombre))` |

### Frontend
| Archivo | Qué hace |
|---|---|
| `frontend/src/pages/catalogos/ConfigurarEspeciesYEsquemasDeVacunasPage.tsx` | Pantalla «Especies y vacunas» (`/configuracion/especies`): especies, razas y esquema |
| `frontend/src/pages/catalogos/FormulariosDeEspeciesYRazas.tsx` | Ventanas de especie y raza |
| `frontend/src/pages/catalogos/EsquemaDeVacunacionEditor.tsx` | Editor de dosis, dosis retiradas con «Reincorporar», conflicto de versión |
| `frontend/src/api/catalogos.ts` | Cliente de los 7 endpoints |
| `frontend/src/lib/roles.ts`, `frontend/src/App.tsx` | Ruta y menú para `ADMIN_CLINICA` |

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts` (40) | Todos los escenarios, casos límite, roles, NFR-001, SC-001/002, OpenAPI |
| `test/unit/catalogos/*.spec.ts` (58) | Dominio, servicio con puertos simulados, DTOs y adaptadores |
| `test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` (13) | Persistencia y aislamiento entre clínicas; **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` | Marcas, sin `delete`, solo cuatro modelos, `updateMany` con `clinicaId` y versión |
| `test/support/catalogos-memoria.ts`, `app-catalogos.ts`, `esquema-ejemplo.ts` | Dobles en memoria y app de prueba |
| `frontend/src/pages/catalogos/*.test.tsx` (17) | Pantalla con `fetch` simulado |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
cd frontend && npm test && npm run build
# Integración (necesita PostgreSQL con la migración aplicada):
TEST_DATABASE_URL=postgresql://… npm test -- integration/catalogos
```

## 4. Decisiones por confirmar

1. Formato del código de dosis: `^[A-Z0-9_]{2,30}$` (la spec no lo fija).
2. Error nuevo `RAZA_NO_ENCONTRADA` (404) para el `razaId` inexistente o de otra clínica.
3. Máximo 50 dosis por esquema; un arreglo vacío es válido (retira todas); `orden` ≥ 1.
4. `incluirInactivas` solo para `ADMIN_CLINICA`; otros roles reciben 403.
5. Campos extra de respuesta: `version` en especies y razas, y `actualizadoEn` (nulo sin esquema) en el esquema.
6. `GET` de un esquema inexistente devuelve versión 0, `nombre` nulo y sin dosis; `PUT` sin esquema guardado acepta `version` ausente o 0 y, si el esquema existe, la exige (400 sin ella).
7. Se añade `clinica_id` a `esquema_dosis` para que todo acceso filtre por clínica.
8. `actualizado_en` se mantiene con `@updatedAt` de Prisma, no con `now()` de la base.
9. La siembra corre en el primer acceso de la clínica en cada proceso (idempotente).
10. El canje del código de M0 usa `POST /auth/token` (el brief decía `/auth/canjear`; el código real de M0 es `/auth/token`).
11. El plan base dice `contador_consecutivo.ultimo` bigint, pero la migración base usa `ultimo_valor INTEGER`; no se tocó.

## 5. Dependencias nuevas

Ninguna en el backend. El frontend usa las mismas versiones exactas que M0.

## 6. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Raza duplicada sin distinguir mayúsculas (FR-004) | `claveDeNombreDeRaza` sin `toLowerCase()` | Fallaron 3 e2e («Raza duplicada» ×2 y «Desactivar raza») y 2 unitarias | Sí; 58 unitarias y 40 e2e verdes |
| Quitar una dosis la marca inactiva, no la borra ni la deja activa (BR-001) | `retirada()` devolvía `activa: true` | Falló 1 e2e («El esquema se reemplaza completo…») y 2 unitarias | Sí |

## 7. Pendiente en la implementación inicial

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos).
- Las partes «las mascotas conservan la raza» y «vacunas ya aplicadas» de la spec dependen de M1-004 y M1-010; aquí se prueban con el cálculo de la próxima dosis.

## 8. Cierre 2 (17-dic-2026): SC-002 con la fecha guardada

SC-002 pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas).

No se cambió código de `src/`. En `test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` se agregó «SC-002 (T032)»: se inserta una `vacuna_aplicada` (y su línea de insumo) con `proxima_dosis_fecha = 2027-12-01` y se reemplaza el esquema de la especie cuatro veces con otros intervalos (21, 30, 60 y 90 días), luego sacando la dosis del esquema (queda inactiva) y por último directo con `PrismaEsquemaVacunacionRepository.guardar` y `PrismaEsquemaDosisRepository.guardar`. Después de cada reemplazo comprueba que el esquema sí cambió y que la fecha de la vacuna aplicada, la de la línea y la que lee `PrismaVacunaAplicadaRepository.listarPorMascota` son idénticas a las de antes. La e2e anterior calculaba la fecha dentro de la propia prueba y no demostraba nada.

### Ruptura comprobada

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| Un cambio de esquema no altera próximas dosis ya calculadas (SC-002, BR-002) | `PrismaEsquemaDosisRepository.guardar` actualiza `proxima_dosis_fecha` de las vacunas aplicadas de la clínica | falló la prueba «SC-002 (T032)» | Sí, SHA-256 igual antes y después |
