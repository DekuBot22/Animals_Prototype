<!-- Feature M0-002 -->
# Implementación: Registrar clínica y suscripción (M0-002)

**Spec**: [registrar_clinica_y_suscripcion.md](../1-functional/registrar_clinica_y_suscripcion.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-002-registrar-clinica-y-suscripcion.md](../4-testing/TC-002-registrar-clinica-y-suscripcion.md)
**Depende de**: [M0-001 Iniciar sesión](../../001-iniciar-sesion/3-implementation/implementacion.md)
**Rama**: `feature/M0-002-registrar-clinica-y-suscripcion` (la crea el usuario)

Este documento es el mapa de dónde está el código de M0-002. El código no vive en esta carpeta: sigue la arquitectura hexagonal de la base, repartido por capas en `src/` y `test/`, dentro de la carpeta `clinicas/` de cada capa.

> Para encontrar todos los archivos de la feature en VS Code: `Ctrl+Shift+F` y buscar `Feature M0-002`. Los archivos de M0-001 o de la base que esta feature tocó llevan `// Feature M0-002` debajo de sus marcas anteriores.

---

## 1. Recorrido de una petición

Así viaja `POST /admin/clinicas` con el token del superadministrador:

```text
HTTP ─► ContextoPeticionMiddleware        correlacionId (X-Correlacion-Id)
     ─► JwtAuthGuard                      token RS256 de M0 validado con su clave local
     ─► RolesGuard                        @Roles('SUPERADMIN') en la clase: otro rol → 403 PROHIBIDO
     ─► ValidationPipe                    RegistrarClinicaDto: campos y objetos anidados → 400 DATOS_INVALIDOS (campo "primeraSede.nombre")
     ─► RegistrarClinicaYSuscripcionController   solo traduce HTTP
     ─► RegistrarClinicaYSuscripcionService      (caso de uso)
          ├─ Nit.desde        normaliza el NIT (sin puntos, espacios ni guion) o lanza DATOS_INVALIDOS
          ├─ ZonaHoraria.desde  sin zona → America/Bogota; zona que no existe → ZONA_HORARIA_INVALIDA
          ├─ normalizarEmail    (el de M0-001)
          ├─ Clinica.registrar  nace ACTIVA, versión 1
          ├─ genera la contraseña temporal (16 caracteres) y calcula su hash (bcrypt, fuera de la transacción)
          └─ TransaccionPort.ejecutar ──► una transacción:
                existeNit    → NIT_DUPLICADO
                existeEmail  → EMAIL_DUPLICADO
                registrar    clínica, primera sede y administrador (ADMIN_CLINICA, debe cambiar la contraseña) con su vínculo a la sede
     ─► ClinicaRegistrada { clinicaId, sedeId, administrador: { usuarioId, email, contrasenaTemporal } }
◄─── 201
```

Si algo falla dentro de la transacción (un duplicado, o la base que se cae a mitad), la transacción se deshace y no queda nada (NFR-001). Una carrera entre dos registros con el mismo NIT o correo la resuelve la base con su restricción única: el adaptador traduce la violación (`P2002`) al mismo `NIT_DUPLICADO` o `EMAIL_DUPLICADO`.

Suspender, reactivar y cambiar el plan (`PATCH …/estado` y `PATCH …/plan`) leen la clínica dentro de la transacción, comparan la `version` que envió el cliente y guardan con un `UPDATE … WHERE id = … AND version = …`: si otra persona se adelantó, `VERSION_EN_CONFLICTO`. Al cambiar de plan se cuentan las sedes activas y los usuarios activos en esa misma transacción y se rechaza con `LIMITE_PLAN_ALCANZADO` si superan los límites del plan nuevo.

**Suspender no invalida las sesiones vigentes.** El token de un usuario ya autenticado sigue valiendo hasta que vence (60 min); lo que cambia es que M0-001 deja de emitir sesiones nuevas, porque `Usuario.asegurarQuePuedeIngresar` lee el estado de la clínica. No hubo que tocar el inicio de sesión.

---

## 2. Archivos por capa

### Dominio: reglas de negocio puras (sin NestJS ni Prisma)

| Archivo | Qué hace | Requisito |
|---|---|---|
| [clinica.ts](../../../src/domain/model/clinicas/clinica.ts) | Clínica inmutable: nace `ACTIVA`, suspender (exige motivo), reactivar y cambiar de plan validando el uso | FR-004, FR-005, BR-001 |
| [plan-suscripcion.ts](../../../src/domain/model/clinicas/plan-suscripcion.ts) | `LIMITES_PLAN` (Básico 2 sedes y 10 usuarios; Pro 10 y 50) y `asegurarQueCabeEnPlan` | FR-005, BR-002 |
| [nit.ts](../../../src/domain/model/clinicas/nit.ts) | Objeto de valor `Nit`: normalización y validación (solo dígitos) | caso límite 1, FR-003 |
| [zona-horaria.ts](../../../src/domain/model/clinicas/zona-horaria.ts) | Objeto de valor `ZonaHoraria`: por defecto `America/Bogota`; valida con `Intl.supportedValuesOf('timeZone')` más `UTC` | FR-001, FR-006 |
| [ficha-clinica.ts](../../../src/domain/model/clinicas/ficha-clinica.ts) | Lo que se lee de una clínica: ella, su uso del plan y las fechas de auditoría | FR-007 |
| Errores en `src/domain/errors/`: [nit-duplicado](../../../src/domain/errors/nit-duplicado.error.ts), [email-duplicado](../../../src/domain/errors/email-duplicado.error.ts), [zona-horaria-invalida](../../../src/domain/errors/zona-horaria-invalida.error.ts), [clinica-no-encontrada](../../../src/domain/errors/clinica-no-encontrada.error.ts), [limite-plan-alcanzado](../../../src/domain/errors/limite-plan-alcanzado.error.ts) | Los cinco códigos de la feature con el HTTP y el mensaje exactos del plan (`DATOS_INVALIDOS` y `VERSION_EN_CONFLICTO` son los globales de la base) | FR-003, FR-005, FR-006 |
| Puertos de entrada en [ports/in/clinicas/](../../../src/domain/ports/in/clinicas/) | `RegistrarClinicaYSuscripcion`, `ConsultarClinicas` (lista y detalle) y `GestionarSuscripcion` (estado y plan) | FR-001 a FR-005 |
| Puertos de salida en [ports/out/clinicas/](../../../src/domain/ports/out/clinicas/) | `ClinicaRepositoryPort` y `GeneradorContrasenaTemporalPort` | FR-002, FR-007 |

### Aplicación: casos de uso

| Archivo | Qué hace | Requisito |
|---|---|---|
| [registrar-clinica-y-suscripcion.service.ts](../../../src/application/services/clinicas/registrar-clinica-y-suscripcion.service.ts) | El recorrido de la sección 1 | FR-001 a FR-003, NFR-001, NFR-002 |
| [consultar-clinicas.service.ts](../../../src/application/services/clinicas/consultar-clinicas.service.ts) | `GET /admin/clinicas` (filtros y paginación) y `GET /admin/clinicas/{id}` | US1 |
| [gestionar-suscripcion.service.ts](../../../src/application/services/clinicas/gestionar-suscripcion.service.ts) | `PATCH …/estado` y `PATCH …/plan` con control de versión | FR-004, FR-005 |
| [vista-clinica.ts](../../../src/application/services/clinicas/vista-clinica.ts) | Arma lo que responde la API; las fechas llevan el offset de la zona de la clínica | FR-007 |

### Infraestructura: adaptadores

| Archivo | Qué hace | Requisito |
|---|---|---|
| [registrar-clinica-y-suscripcion.controller.ts](../../../src/infrastructure/adapters/in/http/clinicas/registrar-clinica-y-suscripcion.controller.ts) | Los cinco endpoints, `@Roles('SUPERADMIN')` en toda la clase, Swagger con rol y errores | FR-001, T028 |
| [clinicas.dto.ts](../../../src/infrastructure/adapters/in/http/clinicas/clinicas.dto.ts) | Cuerpos, consulta y respuestas (validación y Swagger); recorta espacios | T012 |
| [prisma-clinica.repository.ts](../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository.ts) | Crea clínica, sede y administrador; busca, lista y cuenta (sedes y usuarios filtrados por `clinicaId`); guarda estado y plan | T006, FR-007 |
| [generador-contrasena-temporal-crypto.ts](../../../src/infrastructure/adapters/out/security/generador-contrasena-temporal-crypto.ts) | 16 caracteres con `crypto.randomInt`, sin los que se confunden, siempre con letra y número | T016 |
| [clinicas.module.ts](../../../src/infrastructure/config/clinicas.module.ts) | Cablea cada puerto con su adaptador y cada caso de uso (regla 4) | T002 |

### Archivos de la base y de M0-001 que esta feature tocó

| Archivo | Cambio |
|---|---|
| [app.module.ts](../../../src/app.module.ts) | Importa `ClinicasModule` |
| [identidad.module.ts](../../../src/infrastructure/config/identidad.module.ts) | Exporta `HASHEADOR_CONTRASENA_PORT`, `GENERADOR_SECRETOS_PORT` y `RELOJ_PORT` para que `ClinicasModule` reutilice el hasheador bcrypt y el generador de ids en vez de duplicarlos |
| [schema.prisma](../../../prisma/schema.prisma) | `creadoEn` de `Clinica`, `Sede` y `Usuario` pasa de `@default(now())` a `@default(dbgenerated("CURRENT_TIMESTAMP"))` (la migración ya decía `CURRENT_TIMESTAMP`; no cambia el SQL) |
| [frontend/src/lib/validaciones.ts](../../../frontend/src/lib/validaciones.ts) | `esZonaHorariaValida` aplica la misma regla que el backend (lista IANA de `Intl` más `UTC`, escrita tal cual) y la lista de respaldo usa `America/Buenos_Aires` |
| [README.md](../../../README.md) | Sección «Clínicas suscritas (M0-002)» |
| `test/architecture/marca-y-aislamiento.spec.ts` | Tres pruebas nuevas: marca de M0-002, sin logs en clínicas y ningún borrado de `clinica` |
| `test/support/app-identidad.ts` | Opción `conClinicas` para armar la app con el módulo real de clínicas |

### Base de datos

| Archivo | Qué hace |
|---|---|
| [20261126000200_registrar_clinica/migration.sql](../../../prisma/migrations/20261126000200_registrar_clinica/migration.sql) | No crea tablas. Agrega `clinica_nit_normalizado_check`: el NIT guardado son solo dígitos |

### Frontend

| Archivo | Qué hace |
|---|---|
| [RegistrarClinicaYSuscripcionPage.tsx](../../../frontend/src/pages/clinicas/RegistrarClinicaYSuscripcionPage.tsx) | Pantalla «Clínicas suscritas» (`/admin/clinicas`, solo superadministrador): lista, registro, detalle, suspender, reactivar y cambiar plan |
| [api/clinicas.ts](../../../frontend/src/api/clinicas.ts) | Cliente de los cinco endpoints |

---

## 3. Pruebas

| Archivo | Qué comprueba | Cómo correrla |
|---|---|---|
| [dominio.spec.ts](../../../test/unit/clinicas/dominio.spec.ts) | `Nit`, `ZonaHoraria`, límites del plan y las transiciones de `Clinica` | `npm test` |
| [registrar-clinica-y-suscripcion.service.spec.ts](../../../test/unit/clinicas/registrar-clinica-y-suscripcion.service.spec.ts) | Los tres casos de uso con puertos en memoria, incluida la atomicidad y el control de versión | `npm test` |
| [infraestructura.spec.ts](../../../test/unit/clinicas/infraestructura.spec.ts) | `PrismaClinicaRepository` con un cliente falso (consultas, unicidad, `now()` y versión), generador de contraseña y validación de los cuerpos HTTP | `npm test` |
| [marca-y-aislamiento.spec.ts](../../../test/architecture/marca-y-aislamiento.spec.ts) | Marca `Feature M0-002`, sin logs, sin borrado de clínicas | `npm test` |
| [registrar-clinica-y-suscripcion.e2e-spec.ts](../../../test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts) | Todos los escenarios de la spec contra la app con los módulos reales de identidad y clínicas; el superadministrador y los administradores inician sesión de verdad | `npm run test:e2e` |
| [clinicas.repository.spec.ts](../../../test/integration/clinicas/clinicas.repository.spec.ts) | PostgreSQL real: registro atómico, carrera por el NIT, versión concurrente, hora de la base, aislamiento entre clínicas y el CHECK del NIT | `npm test` con `TEST_DATABASE_URL` |
| `frontend/src/pages/clinicas/RegistrarClinicaYSuscripcionPage.test.tsx` | La pantalla: lista, vacío, error, registro con contraseña temporal una sola vez, errores del backend, versión en conflicto y fechas en la zona de la clínica | `npm test` en `frontend/` |

Los apoyos de las pruebas están en [clinicas-memoria.ts](../../../test/support/clinicas-memoria.ts) (acceso a datos en memoria que comparte los usuarios con el de identidad, como la base real) y [app-identidad.ts](../../../test/support/app-identidad.ts).

Resultado de la última corrida (cifras de la salida de Jest y Vitest):

| Comando | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 456 pasan, 50 omitidas (integración sin `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`); frente a las 372 y 41 de M0-001, son 84 que pasan y 9 omitidas nuevas de M0-002 |
| `npm run test:e2e` | 140 pasan (35 de `registrar-clinica-y-suscripcion.e2e-spec.ts`) |
| `npm run build` | compila |
| `frontend`: `npm run build` y `npm test` | compila; 59 pruebas pasan |

La prueba de integración está escrita y compila, pero se omite sin base de datos: **no se ejecutó contra PostgreSQL**. Para correrla, con la base `plataforma_test` creada y las migraciones aplicadas:

```bash
DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npm test -- clinicas
```

La prueba borra los datos de la base que se le indique (`TRUNCATE`): usa una base solo para pruebas.

### Pruebas que detectan el fallo

Para dos reglas críticas se rompió la regla a propósito, se corrió la prueba, se vio que fallaba y se restauró el código:

| Regla | Cómo se rompió | Pruebas que fallaron | Resultado |
|---|---|---|---|
| Límite de sedes del plan Básico | `BASICO: { sedes: 5, … }` en `plan-suscripcion.ts` (en vez de 2) | 4 unitarias de dominio, 1 unitaria del caso de uso («Bajar de plan con exceso de sedes») y 1 e2e con el mismo nombre | Detectada; código restaurado |
| Solo el superadministrador administra clínicas | Comentado `@Roles('SUPERADMIN')` en el controller | 2 e2e: «solo el superadministrador registra…» y «las demás rutas de /admin/clinicas…» | Detectada; código restaurado |

### Ruptura de NFR-002 pendiente de PostgreSQL

En `clinicas.repository.spec.ts` el servicio de registro usa `HasheadorBcrypt`. El caso «registrar crea clínica, sede y administrador vinculado a la sede, con el autor y la hora de la base» lee el hash guardado, comprueba que no contiene la contraseña temporal y exige que `comparar(contrasenaTemporal, usuario.contrasenaHash)` devuelva `true`.

Con `TEST_DATABASE_URL` de pruebas y las migraciones aplicadas, ejecutar `npx jest test/integration/clinicas/clinicas.repository.spec.ts --runInBand -t "registrar crea clínica"`. En `registrar-clinica-y-suscripcion.service.ts`, sustituir temporalmente `contrasenaHash: await this.hasheador.hashear(contrasenaTemporal)` por `contrasenaHash: contrasenaTemporal`. Al repetir el caso debe fallar `not.toContain`. Restaurar el archivo, verificar su SHA-256 y repetir el caso en verde.

Hecha por el orquestador el 16-dic-2026 con PostgreSQL (`plataforma_test`): con la contraseña en claro falla `not.toContain` (1 fallida); restaurado, el caso pasa (1 de 1). SHA-256 original `c57432e207a40167c797f7f88901c5c9393343d16fb670cf661f5c0ee48c017c`, alterado `58cd74d1005775f5b799fd17054d829e58f6ce3d401735cf9628e89bab668c08` y restaurado `c57432e207a40167c797f7f88901c5c9393343d16fb670cf661f5c0ee48c017c`. Pruebas reales de M0: 63 pasan y 9 se omiten (outbox e inbox, que M0 no usa), de 72.

---

## 4. Trazabilidad: requisito, código y prueba

| Requisito | Dónde se cumple | Dónde se prueba |
|---|---|---|
| FR-001 Solo el superadministrador registra clínicas, con zona horaria opcional | `@Roles('SUPERADMIN')`, `RegistrarClinicaDto`, `ZonaHoraria` | e2e «Registro completo», «Registro sin zona horaria», «solo el superadministrador registra…» |
| FR-002 Todo o nada y contraseña temporal una sola vez | `RegistrarClinicaYSuscripcionService`, `PrismaClinicaRepository.registrar` dentro de `TransaccionPort` | e2e «Registro completo», «NFR-001…»; unitaria «NFR-001…» |
| FR-003 NIT o correo repetidos | `existeNit`, `existeEmail` y la traducción de `P2002` | e2e «NIT repetido», «Correo del administrador repetido», «caso límite: el NIT se normaliza…» |
| FR-004 Suspender (con motivo) y reactivar | `Clinica.suspender/reactivar`, `GestionarSuscripcionService.cambiarEstado` | e2e «Suspensión», «Reactivación», «suspender sin motivo…» |
| FR-005 Cambiar de plan sin superar los límites | `LIMITES_PLAN`, `Clinica.conPlan`, `cambiarPlan` | e2e «Bajar de plan con exceso de sedes», «…de usuarios», «en el límite exacto…» |
| FR-006 Zona horaria que exista | `ZonaHoraria.desde` | e2e «FR-006…»; unitaria `ZonaHoraria` |
| FR-007 Quién y cuándo (hora de la base) | `creadoPor`/`actualizadoPor`; `creado_en` con `CURRENT_TIMESTAMP` y `actualizado_en = now()` en el `UPDATE` | e2e «solo el superadministrador registra… deja quién lo hizo», «Suspensión»; unitaria del repositorio («…con la hora de la base (now())»); integración |
| BR-001 Nace activa, con sede y administrador | `Clinica.registrar` y el registro atómico | e2e «Registro completo» (`estado: ACTIVA`, 1 sede, 1 usuario) |
| BR-002 Límites al crear sedes o usuarios | Los límites viven en `LIMITES_PLAN` y `asegurarQueCabeEnPlan`; los usarán M0-003 y M0-004 | (esas features) |
| NFR-001 Atomicidad | Una sola transacción | e2e «NFR-001…»; unitaria «NFR-001…»; integración |
| NFR-002 Contraseña temporal no en claro ni se vuelve a mostrar | Solo el hash va a la base; la respuesta del registro es la única que la lleva; sin logs | e2e «NFR-002…», arquitectura «NFR-002: sin logs» e integración «registrar crea clínica…» con bcrypt |
| SC-001 Administrador inicia sesión | Registro + inicio de sesión de M0-001 | e2e «SC-001…» (1 y 5 registros) |
| SC-002 Duplicados sin datos a medias | Transacción | e2e «SC-002…» (10 intentos) |
| SC-003 Clínica suspendida rechazada al iniciar sesión | `Usuario.asegurarQuePuedeIngresar` (M0-001) | e2e «SC-003…» (6 usuarios) |
| Casos límite: NIT normalizado; suspender no invalida sesiones vigentes; la clínica nunca se borra | `Nit`; sin cambios en la validación del token; sin ruta ni código de borrado | e2e «caso límite: el NIT…», «caso límite: suspender no invalida…», «caso límite: una clínica nunca se borra»; arquitectura «ningún código de src/ borra de la tabla clinica» |

---

## 5. Estado de las tareas del plan

31 de 33 tareas del [plan](../2-technical/plan.md) están marcadas `[x]`. Quedan sin marcar:

| Tarea | Motivo |
|---|---|
| T001 | Crear la rama la ejecuta el usuario |
| T006 | `PrismaClinicaRepository` está hecho y probado con un cliente falso; su prueba de integración de aislamiento está escrita pero se omite sin `TEST_DATABASE_URL` |

Del [plan base](../../../docs/plan-tecnico-base.md) no se marcó ninguna tarea nueva: M0-002 no completa ninguna de las pendientes (T015 de la base solo cambió su nota).

---

## 6. Cómo mostrarlo funcionando

Pasos completos en el [README](../../../README.md). En resumen, con PostgreSQL arriba y las migraciones aplicadas (la `20261126000200` es nueva):

1. `npm run prisma:migrate`, `npm run seed` y `npm run start:dev`.
2. En <http://localhost:3000/docs>: `POST /auth/login` con el superadministrador sembrado → copiar `tokenAcceso` → **Authorize**.
3. `POST /admin/clinicas` con una clínica de prueba → copiar la `contrasenaTemporal` (no se puede volver a ver).
4. `POST /auth/login` con el correo del administrador y esa contraseña → `200` con `debeCambiarContrasena: true`.
5. `PATCH /admin/clinicas/{id}/estado` con `SUSPENDIDA`, el motivo y la `version` del detalle → el mismo login responde `403 CLINICA_SUSPENDIDA`; con `ACTIVA` vuelve a entrar.
6. El frontend: `npm run dev` en `frontend/`, iniciar sesión como superadministrador y abrir `/admin/clinicas`.

---

## 7. Frontend: pantalla «Clínicas suscritas»

La pantalla de `frontend/src/pages/clinicas/RegistrarClinicaYSuscripcionPage.tsx` se revisó contra los endpoints implementados. Coinciden las rutas (`/admin/clinicas`, `/admin/clinicas/{id}`, `…/estado`, `…/plan`), los cuerpos (`razonSocial`, `nombreComercial`, `nit`, `zonaHoraria` opcional, `plan`, `primeraSede`, `administrador`; `estado`, `motivo`, `version`; `plan`, `version`), los parámetros de la lista (`q`, `estado`, `pagina`, `tamanoPagina`), la forma de la página (`items`, `pagina`, `tamanoPagina`, `total`), los campos del resumen y del detalle, el uso de `detalles[].campo` (`primeraSede.nombre`, `administrador.email`) para marcar cada campo y la recarga ante `VERSION_EN_CONFLICTO`.

Cambios (pocos):

- **Fechas en la zona de la clínica (T017).** El detalle ahora muestra «Registrada» y «Última modificación» con `formatearFechaHora(fecha, zonaHoraria)`; el backend las envía con el offset de esa zona. Antes la pantalla no mostraba fechas. Con su prueba.
- **Zona horaria.** El navegador aceptaba escrituras de una zona que el backend rechaza (`america/bogota`) y su lista de respaldo traía `America/Argentina/Buenos_Aires`, que `Intl.supportedValuesOf` no lista. `esZonaHorariaValida` ahora usa la misma regla que el backend. Con su prueba. Esta función también la usa la pantalla de sedes (M0-003), cuyas pruebas siguen pasando; esa pantalla no se tocó.
- `DetalleClinica` (en `api/clinicas.ts`) declara `creadoEn` y `actualizadoEn`.

Observaciones que no requirieron cambios:

- El NIT se muestra tal como lo guarda el backend (solo dígitos), no como lo escribió la persona.
- La respuesta de los `PATCH` es la clínica completa; la pantalla la ignora y vuelve a pedir el detalle (así también recoge la `version` nueva).
- La contraseña temporal vive solo en el estado del componente; la pantalla no la guarda en el navegador.

---

## 8. Dependencias

Ninguna dependencia nueva. `package.json` y `package-lock.json` no cambiaron.

---

## 9. Decisiones de implementación (por confirmar)

La spec y el plan no dicen lo siguiente; se tomó la opción más simple:

1. **«Guion del dígito de verificación»**: la normalización quita puntos, espacios y guiones y deja el dígito (`900.123.456-7` queda `9001234567`). No se interpreta como quitar el dígito.
2. **El NIT normalizado debe tener solo dígitos y hasta 20** (de otro modo, `DATOS_INVALIDOS` en el campo `nit`). La spec no fija el formato; un NIT con letras nunca sería comparable.
3. **Zonas horarias válidas**: las de `Intl.supportedValuesOf('timeZone')` más `UTC`, escritas tal cual (`America/Bogota`; no `america/bogota` ni `America/Argentina/Buenos_Aires`). Así lo que se guarda es lo que el claim `zonaHoraria` del token acepta.
4. **`zonaHoraria` vacía (`""`) se rechaza** con `ZONA_HORARIA_INVALIDA`; solo omitirla deja la hora de Colombia.
5. **De la primera sede solo `nombre` es obligatorio**; `direccion`, `ciudad` y `telefono` son opcionales y, en blanco, se guardan como nulos (el frontend ya los trata como opcionales y las columnas admiten nulos).
6. **Límites del plan sobre sedes activas y usuarios activos.** La spec de M0-002 dice «sedes» y «usuarios activos»; se toman las sedes activas, como dice M0-003 («límite de sedes activas»). La lista y el detalle devuelven `sedes` = sedes activas.
7. **Repetir el estado o el plan actual no hace nada** (responde 200 con la clínica sin cambios y sin subir la versión) en vez de un error. Se comprueba antes la `version` y que la clínica exista.
8. **Reactivar borra el motivo de suspensión** y suspender de nuevo exige uno nuevo; el motivo recibido al reactivar se ignora.
9. **`motivo` se recorta y no puede quedar en blanco al suspender** (`DATOS_INVALIDOS`, campo `motivo`); máximo 500 caracteres.
10. **Un `clinicaId` que no es un UUID responde `CLINICA_NO_ENCONTRADA`** (404) en vez de un error de validación: ningún UUID inválido puede ser el de una clínica.
11. **Contraseña temporal**: 16 caracteres de un alfabeto sin los que se confunden al leerlos (0 O 1 l I), siempre con una letra y un número, de modo que cumple la política de contraseñas de M0-001.
12. **`actualizado_en` de la clínica lo escribe la base (`now()`), con SQL crudo** en los dos `UPDATE` de estado y plan; es el único SQL crudo de la feature (FR-007 pide la hora de la base de datos, que Prisma Client no puede escribir en una actualización, y el `WHERE … AND version = …` hace el cambio y la comprobación en una sola sentencia). `creado_en` sale del `DEFAULT CURRENT_TIMESTAMP` de la base. En cambio, `actualizado_en` de la sede y del usuario recién creados lo fija Prisma (`@updatedAt`) y puede diferir milisegundos de `creado_en`.
13. **M0-003 y M0-004 deben actualizar `actualizado_en` de la clínica de la misma forma** si modifican la clínica, y tomar sus límites de `LIMITES_PLAN`. Para que el conteo de sedes y usuarios del cambio de plan no compita con un alta simultánea, deberían bloquear la fila de la clínica (`SELECT … FOR UPDATE`) al crear sedes y usuarios; M0-002 no lo hace porque aún no existen esas operaciones.
14. **Registrar con el correo de cualquier usuario existente** (incluido el superadministrador) responde `EMAIL_DUPLICADO`; el correo se compara normalizado (`normalizarEmail`).
15. **Migración `20261126000200_registrar_clinica`** con un CHECK del NIT (solo dígitos), aunque el plan dice que M0-002 no crea tablas. Se evitó a propósito un CHECK de «suspendida con motivo» porque la prueba de integración de M0-001 siembra una clínica suspendida sin motivo.
16. **Orden de revisión al registrar**: validación de datos, NIT duplicado y después correo duplicado; si ambos están repetidos, responde `NIT_DUPLICADO`.
17. **Los mensajes llevan punto final** (`Ya existe una clínica con ese NIT.`), como en la tabla de errores del plan; la spec los cita sin punto.

## 10. Lo que no se pudo verificar

- La migración `20261126000200` y todo el acceso a datos Prisma contra un PostgreSQL real: `prisma validate` y `prisma generate` se corrieron con motores simulados, que no ejecutan SQL. En particular no se comprobó el `UPDATE … ::uuid`, el `groupBy`, el `mode: 'insensitive'` ni el `dbgenerated("CURRENT_TIMESTAMP")` en la práctica. La prueba de integración los cubre y está sin ejecutar.
- La carrera real entre dos registros con el mismo NIT y entre dos cambios con la misma versión (solo existen en la prueba de integración).
- La pantalla en un navegador contra el backend vivo: se probó con pruebas del frontend con `fetch` simulado.
