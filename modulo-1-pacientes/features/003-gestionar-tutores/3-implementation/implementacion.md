# Implementación: Gestionar tutores (M1-003)

**Spec**: [gestionar_tutores.md](../1-functional/gestionar_tutores.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: [evento-TUTOR_ACTUALIZADO.md](../2-technical/contracts/evento-TUTOR_ACTUALIZADO.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-003-gestionar-tutores.md](../4-testing/TC-003-gestionar-tutores.md)
**Rama**: `feature/M1-003-gestionar-tutores` (la crea el usuario)

Mapa de dónde está el código de M1-003, repartido por capas hexagonales en `src/`, `test/`, `prisma/` y `frontend/`. La feature abre el contexto `registro` (el de `modulo.config.ts` ya lo declaraba) con su propio `registro.module.ts`; reutiliza de M1-001 el decorador `@UsuarioActual()`, `GeneradorIdCrypto`, el patrón de versión con `updateMany` y el estilo de dobles en memoria, y de la base el outbox, `FabricaSobres` y la transacción.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-003`. Los archivos de la base o de otras features que esta feature tocó (`src/app.module.ts`, `prisma/schema.prisma`, `test/architecture/marca-y-aislamiento.spec.ts`, `frontend/src/App.tsx`, `frontend/src/lib/roles.ts`) llevan `// Feature M1-003` debajo de su marca original.

---

## 1. Recorrido de una petición

`PUT /api/tutores/{tutorId}` con el token de una recepcionista que desmarca la autorización de recordatorios:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('RECEPCIONISTA','ADMIN_CLINICA'): el VETERINARIO recibe 403 PROHIBIDO (no usa la sede activa)
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 TUTOR_NO_ENCONTRADO; cuerpo → 400 DATOS_INVALIDOS
     ─► GestionarTutoresController   solo traduce HTTP
     ─► GestionarTutoresService      (caso de uso; la clínica sale del token)
          └─ TransaccionPort.ejecutar ──► una transacción:
                TutorRepositoryPort.buscar        404 si no existe o es de otra clínica
                versión leída ≠ versión enviada    409 VERSION_EN_CONFLICTO
                Tutor.conDatos                     valida FR-002/FR-003 (DATOS_INVALIDOS / DOCUMENTO_INVALIDO)
                TutorRepositoryPort.guardar        UPDATE … WHERE id AND clinica_id AND version; P2002 → 409 DOCUMENTO_DUPLICADO
                Tutor.cambioElContactoRespectoDe   ¿cambió nombre, documento, correo, teléfono o autorización? (FR-007)
                TutorEventosPort.tutorActualizado  solo si cambió ──► FabricaSobres.crear (clínica, zona y correlación de la petición)
                                                                       └─ OutboxPort.agregar ──► INSERT en outbox_evento (misma transacción)
     ─► se vuelve a leer el tutor y se responde
◄─── 200 { tutorId, tipoDocumento, numeroDocumento, nombres, apellidos, nombre, email, telefono, direccion, ciudad, aceptaRecordatorios, version, actualizadoEn }
```

El relevo del outbox de la base (cada segundo, con *publisher confirms*) publica la fila en `veterinaria.events` con la routing key `pacientes.tutor.actualizado`; M2-018 la consume en `agenda.tutor-actualizado`.

- **Atomicidad (T026).** El cambio del tutor y la fila del outbox van en una sola transacción: si el outbox falla, el tutor no cambia (prueba e2e, unitaria y de integración con rollback real).
- **Qué es un «cambio de contacto» (FR-007).** Nombres, apellidos, tipo o número de documento, correo, teléfono o autorización. La dirección y la ciudad no publican nada. Guardar sin cambiar nada tampoco.
- **Registrar no publica.** Crear un tutor no es un cambio (la spec y el plan solo publican al editar).
- **Concurrencia.** `updateMany` con `clinicaId`, `version` y `version: { increment: 1 }`; `count = 0` → `VERSION_EN_CONFLICTO` (409).
- **Documento único (SC-001).** Índice único `(clinica_id, tipo_documento, numero_documento)`; la violación (también en una carrera, en el alta o al corregir el documento) se traduce de `P2002` a `DOCUMENTO_DUPLICADO` (409). Otra clínica puede registrar el mismo documento (BR-002).
- **Autorización de recordatorios (FR-004, BR-003).** Nace en falso; solo cambia con `aceptaRecordatorios` explícito. En el PUT, si no se envía, se conserva la actual (no se retira en silencio).
- **Nada se borra.** No hay operación de borrado; una prueba de arquitectura lo verifica.
- **Fechas.** `actualizadoEn` se devuelve y viaja en el evento con el offset de la zona de la clínica; la pantalla lo formatea con `formatearFechaHora(…, sesion.zonaHoraria)`.
- **Privacidad (NFR-001).** Ningún archivo de la feature usa `Logger` ni `console`; los detalles de error no repiten el número de documento; el adaptador de Prisma reemplaza cualquier error inesperado por un mensaje sin los datos de la consulta (el de Prisma los incluye y el filtro global lo escribiría en el log).

### La búsqueda

`GET /api/tutores?q=…` (RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO): `q` recortada con menos de 2 caracteres, o ausente, es `BUSQUEDA_MUY_CORTA`. La comparación ignora tildes y mayúsculas:

```sql
WHERE clinica_id = $1::uuid
  AND lower(f_sin_tildes(nombres || ' ' || coalesce(apellidos, '') || ' ' || numero_documento))
      LIKE lower(f_sin_tildes('%' || escapado(q) || '%')) ESCAPE '!'
```

La expresión es **idéntica** a la del índice `idx_tutor_busqueda_trgm` (GIN con `gin_trgm_ops`) de la migración; una prueba de arquitectura compara ambas. `%`, `_` y `!` del texto buscado se escapan (son literales) y el texto va como parámetro enlazado. Es la única consulta con SQL crudo de la feature (el plan la pide: Prisma Client no puede expresar `lower(f_sin_tildes(...))` ni usar el índice trigram). El resto es Prisma tipado.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/registro/documento-identidad.ts` | VO `DocumentoIdentidad`: tipo (`CC`, `CE`, `NIT`, `PASAPORTE`, `PPT`) y número con su formato; CE, PASAPORTE y PPT se guardan en mayúsculas; `enmascarado()` | FR-002, NFR-001 |
| `src/domain/model/registro/tutor.ts` | `Tutor`: valida todo junto (`DATOS_INVALIDOS` con el campo) y después el formato del documento; razón social con NIT; correo y teléfono; autorización en falso por defecto; `crear`, `conDatos`, `cambioElContactoRespectoDe` | FR-002 a FR-004, FR-007, BR-001 a BR-003 |
| `src/domain/model/registro/tutor-actualizado.ts` | `TutorActualizadoDatos` y `datosDeTutorActualizado` (mapeador con los campos del contrato; `motivo = DATOS_DE_CONTACTO`, `mascotaId = null`) | FR-007, T009 |
| `src/domain/errors/{tutor-no-encontrado,documento-duplicado,documento-invalido,busqueda-muy-corta}.error.ts` | `TUTOR_NO_ENCONTRADO` 404, `DOCUMENTO_DUPLICADO` 409, `DOCUMENTO_INVALIDO` 400, `BUSQUEDA_MUY_CORTA` 400, con los mensajes del plan | T006 |
| `src/domain/ports/in/registro/gestionar-tutores.use-case.ts` | Puerto de entrada con vistas y comandos | todos |
| `src/domain/ports/out/registro/tutor.repository.port.ts`, `tutor-eventos.port.ts` | Puertos de salida: acceso a datos y publicación del evento | todos |

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/registro/gestionar-tutores.service.ts` | Caso de uso: buscar, registrar, editar (con el evento en la misma transacción) |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository.ts` | Prisma tipado, siempre filtra por `clinicaId`; búsqueda con SQL crudo parametrizado; `P2002` → `DOCUMENTO_DUPLICADO`; `guardar` con versión en el `where` |
| `src/infrastructure/adapters/out/messaging/tutor-eventos.outbox.ts` | Arma el sobre con `FabricaSobres` y lo escribe con `OutboxPort.agregar` en la transacción |
| `src/infrastructure/adapters/in/http/registro/tutores.dto.ts` | DTOs con `class-validator` y Swagger |
| `src/infrastructure/adapters/in/http/registro/gestionar-tutores.controller.ts` | 3 endpoints con roles y OpenAPI |
| `src/infrastructure/config/registro.module.ts` | Único lugar donde se cablean los puertos de esta feature; exporta `TUTOR_REPOSITORY_PORT` para M1-004 y M1-006 |
| `src/app.module.ts` | Importa `RegistroModule` |
| `prisma/schema.prisma`, `prisma/migrations/20261201000300_gestionar_tutores/migration.sql` | Modelo `Tutor`; extensiones `pg_trgm` y `unaccent`, función `f_sin_tildes`, índice único con `clinica_id`, índice GIN trigram, CHECK del formato de documento, apellidos, teléfono y correo |

### Frontend
| Archivo | Qué hace |
|---|---|
| `frontend/src/pages/registro/GestionarTutoresPage.tsx` | Pantalla «Tutores» (`/tutores`): búsqueda, tabla, paginación; «Nuevo tutor» y «Editar» solo para recepción y administración |
| `frontend/src/pages/registro/FormularioDeTutor.tsx` | Ventana de alta y edición: razón social con NIT, validación local, casilla de autorización (nunca marcada por defecto), «Abrir el tutor existente» ante `DOCUMENTO_DUPLICADO`, recarga ante `VERSION_EN_CONFLICTO` |
| `frontend/src/pages/registro/etiquetasDeTutores.ts`, `GestionarTutores.module.css` | Textos, reglas de formato y estilos |
| `frontend/src/api/tutores.ts` | Cliente de los 3 endpoints |
| `frontend/src/lib/roles.ts`, `frontend/src/App.tsx` | Ruta y menú para `RECEPCIONISTA`, `ADMIN_CLINICA` y `VETERINARIO` |

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/e2e/gestionar-tutores.e2e-spec.ts` (66) | Todos los escenarios, casos límite, roles, aislamiento entre clínicas, atomicidad, NFR-001, SC-001/002, OpenAPI |
| `test/unit/registro/tutor-dominio.spec.ts` (41), `gestionar-tutores.service.spec.ts` (13), `tutores-infraestructura.spec.ts` (11) | Dominio, caso de uso con puertos simulados, adaptador Prisma con cliente falso y DTOs |
| `test/contract/tutor-actualizado.publicacion.spec.ts` (10) | **Contrato del evento**: lee `docs/contratos-integracion.md` (routing key, tabla de campos y sobre de ejemplo) y lo compara con lo que el adaptador real escribe en el outbox, también el que sale de `PUT` por la API |
| `test/integration/registro/gestionar-tutores.repository.spec.ts` (13) | Índice único en carrera, CHECK, búsqueda con `f_sin_tildes`, índice trigram, aislamiento, atomicidad con rollback real, versión en carrera, 50.000 tutores; **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` (8 de M1-003) | Marcas, sin borrado, solo el modelo `tutor`, todo el SQL crudo con `clinica_id`, versión en el `where`, sin logs, expresión de búsqueda igual en el código y en el índice, migración |
| `test/support/tutores-memoria.ts`, `app-registro.ts` | Dobles en memoria (acceso a datos y outbox con la validación y routing key reales) y app de prueba |
| `frontend/src/pages/registro/GestionarTutoresPage.test.tsx` (30) | Pantalla con `fetch` simulado |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
cd frontend && npm test && npm run build
# Integración (necesita PostgreSQL con las migraciones aplicadas; incluye la prueba con 50.000 tutores):
TEST_DATABASE_URL=postgresql://… npm test -- integration/registro
```

## 4. Decisiones de implementación (por confirmar)

1. **Nombre del archivo de contrato.** El plan lo nombra `test/contract/tutor-actualizado.publicacion.contract-spec.ts`; Jest solo recoge `*.spec.ts`, así que se llama `tutor-actualizado.publicacion.spec.ts` (si no, nunca correría).
2. **El PUT conserva la autorización si no se envía `aceptaRecordatorios`** (en el POST ausente = falso). Así un cliente que omite el campo no retira la autorización en silencio (FR-004). Los demás campos opcionales sí se reemplazan: ausente = se borra el dato.
3. **Registrar no publica `TUTOR_ACTUALIZADO`.** La spec y el plan solo lo publican al editar (T026). Quien necesite un tutor recién creado lo consulta por `S-M1-01` (M1-006).
4. **Contrato de la búsqueda.** `GET /api/tutores` responde la página `{ items, pagina, tamanoPagina, total }`. Cada resultado trae, además de lo del plan (`tutorId`, `nombre`, `tipoDocumento`, `numeroDocumento`, `telefono`, `mascotasActivas`), `nombres`, `apellidos`, `email`, `direccion`, `ciudad`, `aceptaRecordatorios`, `version` y `actualizadoEn`: el plan solo tiene tres endpoints y la pantalla necesita estos datos y la versión para editar sin otra llamada. `q` ausente o en blanco es `BUSQUEDA_MUY_CORTA`.
5. **`mascotasActivas`** es real desde M1-004: `GestionarTutoresService` recibe `MascotaRepositoryPort` y usa `contarActivasPorTutor` (solo estado `ACTIVA`).
6. **Documento.** CC `^\d{5,10}$`, NIT `^\d{9,10}$` (solo dígitos, sin guion ni dígito de verificación), CE/PASAPORTE/PPT `^[A-Z0-9]{4,20}$` (se guardan en mayúsculas). El número se recorta. Un número ausente o que no es texto es `DATOS_INVALIDOS`; con formato malo, `DOCUMENTO_INVALIDO`. Si hay faltas de datos y el documento está mal formado a la vez, gana `DATOS_INVALIDOS`.
7. **Nombres.** Obligatorios, hasta 150 caracteres; con NIT son la razón social. `apellidos`: obligatorios salvo con NIT, donde enviarlos es `DATOS_INVALIDOS` («Un NIT lleva solo la razón social»). Dirección hasta 200, ciudad hasta 100.
8. **Correo y teléfono.** Correo con `^[^\s@]+@[^\s@]+\.[^\s@]+$`, hasta 254, se guarda en minúsculas. Teléfono solo dígitos, 7 a 15 (sin espacios, guiones ni `+`). Ambos opcionales; vacío = ausente. En el evento, ausentes viajan como `null` (el contrato los marca «No» obligatorios y el ejemplo usa `null` en `mascotaId`).
9. **«Cambiar el documento queda auditado».** Se resuelve con `actualizado_por` y `actualizado_en` de `tutor` (FR-006) y con el `TUTOR_ACTUALIZADO`, que lleva el documento nuevo. No se agregó una tabla de historial de documentos (el plan crea una sola tabla); por eso el documento anterior no se conserva. Si se necesita, es una tabla nueva.
10. **«Las facturas ya emitidas conservan el documento»** es de M3 (cada factura guarda su copia); aquí no hay nada que hacer.
11. **«Abrir el existente».** El 409 `DOCUMENTO_DUPLICADO` no trae el id del existente (el contrato HTTP del plan solo tiene código y mensaje, y los detalles no deben repetir el documento). La pantalla ofrece «Abrir el tutor existente», que busca por el número de documento (único en la clínica) y abre su edición.
12. **Búsqueda y plan.** El plan indexa `f_sin_tildes(nombres || ' ' || apellidos || ' ' || numero_documento)`; con un NIT `apellidos` es nulo y `||` daría nulo, así que la expresión usa `coalesce(apellidos, '')` y `lower(...)` por fuera de `f_sin_tildes` (la función queda como pura envoltura de `unaccent`). Con 2 caracteres el índice trigram no ayuda (necesita 3): recorre las filas de la clínica.
13. **`actualizado_en` lo escribe el caso de uso**, no `@updatedAt`: es el mismo instante del evento (`ocurridoEn` y `datos.actualizadoEn`). El formato del contrato es en segundos, así que dos cambios en el mismo segundo del mismo tutor no se pueden ordenar por `actualizadoEn` (lo que M2-018 usa para descartar eventos viejos); M2 también tiene el `eventoId`.
14. **Auditoría.** `tutor` agrega `creado_por`, `creado_en`, `actualizado_por` y `actualizado_en` (el plan solo dice «auditoría»), como M1-001 y M1-002. Guarda el id de usuario, no su nombre.
15. **Sede.** No se exige `X-Sede-Id` (el plan dice «Sede activa: No»). Un superadministrador sin clínica recibe 403.
16. **Veterinario.** Busca y ve (con la misma lista, que ya trae todos los datos) pero no tiene «Nuevo tutor» ni «Editar» en la pantalla; en la API, POST y PUT son 403 `PROHIBIDO`. No hay `GET` de un solo tutor (el plan no lo trae).
17. **Un id mal formado** en `PUT` es 404 `TUTOR_NO_ENCONTRADO`, como en M1-001 y M1-002.
18. **CHECK de correo en la base.** La migración repite la regla del correo y de apellidos/NIT como última defensa; el dominio es la regla de verdad.

## 5. Cambios a archivos de otras features

Solo los que el contexto compartido exige; sus pruebas siguen pasando:

- `src/app.module.ts`: importa `RegistroModule`.
- `prisma/schema.prisma`: un modelo nuevo al final.
- `test/architecture/marca-y-aislamiento.spec.ts`: un bloque nuevo `M1-003 · gestionar tutores` (las pruebas de M1-001 y M1-002 no cambian).
- `frontend/src/App.tsx` y `frontend/src/lib/roles.ts`: la ruta `/tutores` y su entrada de menú (al final de la lista, para que la pantalla de inicio de cada rol que ya existía no cambie).

## 6. Dependencias nuevas

Ninguna, ni en el backend ni en el frontend.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Un cambio de la autorización de recordatorios publica `TUTOR_ACTUALIZADO` (FR-007, T021) | Se quitó `aceptaRecordatorios` de `cambioElContactoRespectoDe` | Fallaron 2 unitarias («cambiar autorización cuenta como cambio de contacto» y «un cambio de autorización publica un evento…»), la de contrato del evento que sale de `PUT` y 2 e2e («Retirar autorización: se desmarca y se publica un TUTOR_ACTUALIZADO…» y «…marcarla de nuevo también publica el aviso») | Sí; 65 unitarias y 66 e2e verdes |
| Un tutor nace sin autorización de recordatorios (FR-004, SC-002) | `crear` usaba `?? true` en lugar de `?? false` | Fallaron 4 unitarias (dominio, caso de uso y adaptador) y 3 e2e («Registro: un documento nuevo queda guardado sin autorización…», «SC-002: el 100% de los tutores creados sin marcar…», «Retirar autorización: marcarla de nuevo…») | Sí |
| El evento publicado cumple el contrato (T016) | `motivo` pasó a `CAMBIO_DE_TUTOR` (de M1-004) | Fallaron 6 de 10 pruebas de contrato (igualdad con el ejemplo, tabla de campos, nulos, NIT, zona horaria y el evento que sale de `PUT`) | Sí |
| Ídem | `tutor.nombre` llevaba solo los nombres, sin apellidos | Fallaron 2 pruebas de contrato (igualdad con el ejemplo y el evento de `PUT`) | Sí; 10 de 10 verdes |

## 8. Pendiente

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Lo que solo se comprueba allí: que `f_sin_tildes` es inmutable y se puede indexar, que el planificador usa `idx_tutor_busqueda_trgm`, el índice único en carrera, los CHECK, la traducción real de `P2002`, el rollback de la transacción con el outbox y el p95 < 300 ms con 50.000 tutores (NFR-002).
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- Los efectos en M2 al recibir el aviso (M2-018: dejar sin enviar los recordatorios, enviar al correo nuevo) no se pueden probar sin M2: aquí se prueba que el aviso correcto queda en el outbox y que cumple el contrato.
- `mascotasActivas` quedó completo con M1-004. «Deja de aparecer en las búsquedas por mascota» (T028, ahora `[x]`) lo resuelve la búsqueda por mascota de M1-006 (`GET /api/pacientes`, solo busca al tutor actual de cada mascota); el SQL real queda pendiente de PostgreSQL.
