# Implementación: Gestionar mascotas (M1-004)

**Spec**: [gestionar_mascotas.md](../1-functional/gestionar_mascotas.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: [evento-TUTOR_ACTUALIZADO.md](../2-technical/contracts/evento-TUTOR_ACTUALIZADO.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-004-gestionar-mascotas.md](../4-testing/TC-004-gestionar-mascotas.md)
**Rama**: `feature/M1-004-gestionar-mascotas` (la crea el usuario)

Mapa de dónde está el código de M1-004 por capas hexagonales. Reutiliza el contexto `registro` de M1-003 (`registro.module.ts`), el catálogo de especies y razas de M1-001 (`CatalogosModule`), el contador transaccional `ConsecutivoPort` de la base, el outbox con `FabricaSobres` y el patrón de versión con `updateMany`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-004`. Los archivos de otras features que esta tocó llevan `// Feature M1-004` debajo de la marca original.

---

## 1. Recorrido de una petición

`PATCH /api/mascotas/{mascotaId}/tutor` con el token de una recepcionista que pasa a Luna de Ana a Carlos:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('RECEPCIONISTA','ADMIN_CLINICA'): el VETERINARIO recibe 403 PROHIBIDO
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 MASCOTA_NO_ENCONTRADA; cuerpo → 400 DATOS_INVALIDOS
     ─► GestionarMascotasController  solo traduce HTTP
     ─► GestionarMascotasService     (la clínica sale del token)
          └─ TransaccionPort.ejecutar ──► una transacción:
                MascotaRepositoryPort.buscar          404 MASCOTA_NO_ENCONTRADA si no existe o es de otra clínica
                versión leída ≠ versión enviada        409 VERSION_EN_CONFLICTO
                Mascota.exigirActiva                   409 MASCOTA_FALLECIDA
                TutorRepositoryPort.buscar (nuevo)     404 TUTOR_NO_ENCONTRADO; igual al actual → 400 DATOS_INVALIDOS
                MascotaRepositoryPort.guardar          UPDATE … WHERE id AND clinica_id AND version
                MascotaTutorHistorialRepositoryPort.agregar   INSERT del cambio (anterior, nuevo, quién, cuándo)
                TutorEventosPort.tutorActualizado      TUTOR_ACTUALIZADO motivo CAMBIO_DE_TUTOR con la mascota y los datos del tutor nuevo
                                                       └─ OutboxPort.agregar ──► INSERT en outbox_evento (misma transacción)
     ─► se responde la mascota con su historial de tutores (del más reciente al más antiguo)
```

`POST /api/mascotas` valida con `Mascota.validar` **antes** de abrir la transacción; dentro revisa tutor, especie y raza, pide el número al contador (`siguiente(clinicaId, 'HISTORIA', tx)`, `FOR UPDATE`) y lo formatea como `HC-000124`. Si algo falla, la transacción se revierte y el número no se gasta (SC-001).

- **Atomicidad.** Mascota, historial y aviso van en una sola transacción; si el historial o el outbox fallan, la mascota conserva a su tutor.
- **Concurrencia.** `updateMany` con `clinicaId`, `version` e `increment`; `count = 0` es `VERSION_EN_CONFLICTO`.
- **Nada se borra.** No hay operación de borrado; las llaves foráneas son `ON DELETE RESTRICT`. El número de historia no se reutiliza porque el contador solo avanza.
- **Alertas.** La proyección `alertas[]` (ALERGIA, CONDICION_CRONICA, COMPORTAMIENTO) sale de los tres textos de la ficha; un texto vacío quita la alerta. M1-006 la reutiliza.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/registro/mascota.ts` | `Mascota` inmutable: `crear`, `validar` (junta todos los problemas en un `DATOS_INVALIDOS`), `conDatos`, `conTutor`, `exigirActiva`, `alertas`, `edad(hoy)` | FR-001, FR-003 a FR-006 |
| `src/domain/model/registro/historial-tutor.ts` | `HistorialTutor.registrar` (tutor anterior distinto del nuevo) | FR-006 |
| `src/domain/model/registro/tutor-actualizado.ts` (modificado) | `datosDeTutorActualizado(..., cambioDeTutor?)` con motivo `CAMBIO_DE_TUTOR` y `mascotaId` | FR-006, T009 |
| `src/domain/errors/{mascota-no-encontrada,microchip-duplicado,mascota-fallecida,raza-no-corresponde}.error.ts` | `MASCOTA_NO_ENCONTRADA` 404, `MICROCHIP_DUPLICADO` 409, `MASCOTA_FALLECIDA` 409, `RAZA_NO_CORRESPONDE` 400 | T006 |
| `src/domain/ports/in/registro/gestionar-mascotas.use-case.ts` | Puerto de entrada: registrar, editar, listar de un tutor, cambiar tutor | T007 |
| `src/domain/ports/out/registro/mascota.repository.port.ts`, `mascota-tutor-historial.repository.port.ts` | Puertos de salida (acceso a datos) | T007 |

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/registro/gestionar-mascotas.service.ts` | Caso de uso (9 dependencias): registrar con el contador dentro de la transacción, editar, listar, cambiar tutor con historial y aviso |
| `src/application/services/registro/gestionar-tutores.service.ts` (modificado) | Recibe `MascotaRepositoryPort`; `mascotasActivas` real (T017 de M1-003) |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository.ts` | Prisma tipado, `clinicaId` en cada consulta; `contarActivasPorTutor` con `groupBy` y `estado: 'ACTIVA'`; `P2002` del microchip → `MICROCHIP_DUPLICADO`; cualquier otro fallo, error sin datos |
| `src/infrastructure/adapters/out/persistence/registro/prisma-mascota-tutor-historial.repository.ts` | Solo `create` y `findMany` (el historial no se edita ni se borra) |
| `src/infrastructure/adapters/in/http/registro/mascotas.dto.ts`, `gestionar-mascotas.controller.ts` | DTOs con `class-validator` y OpenAPI; 4 endpoints con roles |
| `src/infrastructure/config/registro.module.ts` (modificado) | Importa `CatalogosModule`, cablea los puertos y exporta `MASCOTA_REPOSITORY_PORT` |
| `prisma/schema.prisma` (modificado), `prisma/migrations/20261201000400_gestionar_mascotas/migration.sql` | Modelos `Mascota` y `MascotaTutorHistorial`; índices únicos `(clinica_id, numero_historia)` y `(clinica_id, microchip)`; CHECK de sexo, tamaño, estado, microchip, peso, fallecimiento, versión y tutor anterior ≠ nuevo |

### Frontend
| Archivo | Qué hace |
|---|---|
| `frontend/src/pages/registro/GestionarMascotasPage.tsx` | Pantalla «Ficha de la mascota» (`/mascotas`): busca al tutor, lista sus mascotas con historia, edad («aprox.»), peso, alertas y estado; «Nueva mascota», «Editar» (3 roles) y «Cambiar tutor» (recepción y administración); las fallecidas son solo de consulta |
| `frontend/src/pages/registro/FormularioDeMascota.tsx` | Alta y edición: raza según la especie, fecha no futura, microchip de 15 dígitos, peso como texto, alertas; recarga ante `VERSION_EN_CONFLICTO` o `MASCOTA_FALLECIDA` |
| `frontend/src/pages/registro/CambiarTutorDeMascota.tsx` | Ventana que busca al tutor nuevo, lo elige y confirma |
| `frontend/src/pages/registro/etiquetasDeMascotas.ts`, `GestionarMascotas.module.css` | Textos, `formatearEdad`, `formatearPeso`, `hoyEnLaClinica` (zona de la clínica) y estilos |
| `frontend/src/api/mascotas.ts` | Cliente de los 4 endpoints y del catálogo de especies |
| `frontend/src/lib/roles.ts`, `frontend/src/App.tsx`, `frontend/src/pages/registro/GestionarTutoresPage.tsx`, `frontend/src/api/tutores.ts` (modificados) | Ruta y menú; enlace «Mascotas» en cada fila de tutores; comentario de `mascotasActivas` |

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/e2e/gestionar-mascotas.e2e-spec.ts` (61) | Los 7 escenarios, casos límite, roles, aislamiento entre clínicas, atomicidad, SC-001/002, privacidad y OpenAPI |
| `test/unit/registro/mascota-dominio.spec.ts` (20), `gestionar-mascotas.service.spec.ts` (26), `mascotas-infraestructura.spec.ts` (13) | Dominio, caso de uso con puertos simulados, adaptadores con cliente falso y DTOs |
| `test/contract/tutor-actualizado.cambio-de-tutor.spec.ts` (10) | **Contrato** del evento con motivo `CAMBIO_DE_TUTOR` contra `docs/contratos-integracion.md` de la raíz |
| `test/integration/registro/gestionar-mascotas.repository.spec.ts` (17) | Contador sin huecos, índices únicos en carrera, CHECK, aislamiento, rollback real; **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` (11 de M1-004) | Marcas, sin borrado, contador (no secuencia nativa), contador dentro de la transacción, `clinica_id` y versión en el `where`, sin logs, migración |
| `test/support/mascotas-memoria.ts`, `mascota-ejemplo.ts`, `contrato-cambio-de-tutor.ts`, `app-registro.ts` | Dobles en memoria, ejemplos y lector del contrato |
| `frontend/src/pages/registro/GestionarMascotasPage.test.tsx` (18) | Pantalla con `fetch` simulado |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
cd frontend && npm test && npm run build
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://… npm test -- integration/registro
```

## 4. Decisiones de implementación (por confirmar)

1. **Formato del número de historia.** `HC-` más 6 dígitos (`HC-000124`) con `formatearConsecutivo('HC', n)`; el tipo del contador es `HISTORIA`. El prefijo no estaba en la spec.
2. **El PUT reemplaza los datos** (un opcional ausente se borra) y no acepta `tutorId` ni `numeroHistoria`; el tutor solo cambia por `PATCH`. Sexo, tamaño y especie son obligatorios.
3. **Especie y raza «activas» solo si cambian.** Una mascota con una raza desactivada después la conserva al editar; para mascotas nuevas no se ofrece.
4. **Contrato HTTP de la ficha.** `MascotaVista` trae, además de lo del plan, `edad {anios, meses, aproximada}`, `alertas[]`, `version` y `actualizadoEn` con offset de la clínica. El peso es texto con 2 decimales.
5. **`PATCH` responde la mascota con `historialDeTutor`**, del cambio más reciente al más antiguo.
6. **Transferir a su mismo tutor** es `DATOS_INVALIDOS` (no deja historial ni aviso). Transferir una mascota fallecida es `MASCOTA_FALLECIDA`.
7. **Una mascota fallecida** no se edita ni se transfiere. Cómo pasa a «Fallecida» no está en M1-004 (lo hará la atención clínica); el estado existe y se prueba con datos sembrados. (Actualización: M1-005 «Registrar fallecimiento» ya hace ese paso con `POST /api/mascotas/{mascotaId}/fallecimiento`; ver `features/005-registrar-fallecimiento/3-implementation/implementacion.md`.)
8. **Microchip duplicado en carrera.** Además de la revisión previa, el índice único responde `P2002` y se traduce a `MICROCHIP_DUPLICADO`; solo se reconoce si la meta del error nombra el microchip.
9. **Peso.** Se valida y viaja como texto decimal (`decimal.js`), nunca como número flotante.
10. **Un id mal formado** es 404 del recurso, como en M1-001 a M1-003. `GET /api/tutores/{tutorId}/mascotas` responde `{ items }` sin paginar (un tutor tiene pocas mascotas) con las activas y las fallecidas.
11. **Sede.** No se exige `X-Sede-Id`.
12. **Pantalla.** Se busca primero al tutor (con `buscarTutores` de M1-003) porque el plan solo ofrece listar por tutor; la búsqueda por mascota es de M1-006.
13. **Auditoría.** `mascota` guarda `creado_por`, `creado_en`, `actualizado_por`, `actualizado_en` (id de usuario).

## 5. Cambios a archivos de otras features

Los pide la integración; todos llevan `// Feature M1-004` y las pruebas anteriores siguen pasando:

- `prisma/schema.prisma`: dos modelos nuevos y las relaciones inversas en `Tutor`, `Especie` y `Raza` (`prisma format` realineó el archivo).
- `src/domain/model/registro/tutor-actualizado.ts`: el mapeador admite el motivo `CAMBIO_DE_TUTOR`.
- `src/application/services/registro/gestionar-tutores.service.ts` y su puerto de entrada: `mascotasActivas` real (T017 de M1-003, ahora `[x]`). `test/unit/registro/gestionar-tutores.service.spec.ts` y `test/integration/registro/gestionar-tutores.repository.spec.ts` se adaptaron al constructor nuevo.
- `src/infrastructure/config/registro.module.ts`: importa `CatalogosModule`.
- `test/architecture/marca-y-aislamiento.spec.ts`: bloque nuevo `M1-004 · gestionar mascotas`; el de M1-003 excluye los archivos de M1-004.
- `frontend/src/App.tsx`, `frontend/src/lib/roles.ts`, `frontend/src/pages/registro/GestionarTutoresPage.tsx`, `frontend/src/api/tutores.ts`.
- Notas de M1-003: `plan.md` (T017 `[x]`; T028 sigue `[ ]` con nota), `implementacion.md` y `TC-003`.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| El número de historia se pide dentro de la transacción: un registro que falla no lo gasta (SC-001, NFR-001) | Se movió `ConsecutivoPort.siguiente` fuera de la transacción | Fallaron 5 unitarias y de arquitectura («SC-001: un registro que falla NO gasta el número…», «tampoco gasta el contador si el tutor, la especie o la raza no cuadran», «Raza de otra especie…» y 2 de arquitectura NFR-001) y 2 e2e («SC-001: un registro rechazado no gasta número…», «FR-003: el tutor y la especie deben existir…») | Sí |
| El aviso `TUTOR_ACTUALIZADO` va en la misma transacción del cambio (FR-006) | Se publicó después de la transacción | Fallaron 1 unitaria («atomicidad: si el outbox falla…») y 1 e2e («atomicidad: si el aviso no se puede escribir en el outbox…») | Sí |
| `mascotasActivas` cuenta solo las activas (T017 de M1-003) | El doble y luego el adaptador Prisma contaron también las fallecidas | Fallaron 1 unitaria y 1 e2e («T017…») y 1 de infraestructura («buscar, listar y contar siempre filtran…») | Sí |

## 8. Pendiente

- La migración y la prueba de integración no se ejecutaron contra un PostgreSQL real (solo `prisma validate` con motores falsos): índices únicos en carrera, CHECK, `FOR UPDATE` del contador, `P2002` real, rollback con el outbox y aislamiento entre clínicas (T002, T008 y T014 siguen `[ ]`).
- T027 (el peso se actualiza al finalizar una atención) se completó en M1-009: `Mascota.conPeso` lo aplica `FinalizarAtencionService` dentro de la transacción de la finalización (ver `009-registrar-atencion-clinica/3-implementation/implementacion.md`).
- T028 de M1-003 («deja de aparecer en las búsquedas por mascota») espera la búsqueda por mascota de M1-006.
- No se probó RabbitMQ ni el efecto en M2-018 (avisar a Carlos y no a Ana): aquí se prueba que el aviso correcto queda en el outbox y cumple el contrato.
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- T001 (la rama) la crea el usuario.
