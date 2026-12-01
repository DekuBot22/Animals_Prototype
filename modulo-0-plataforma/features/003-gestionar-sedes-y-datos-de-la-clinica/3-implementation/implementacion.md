# Implementación: Gestionar sedes y datos de la clínica (M0-003)

**Spec**: [gestionar_sedes_y_datos_de_la_clinica.md](../1-functional/gestionar_sedes_y_datos_de_la_clinica.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-003-gestionar-sedes-y-datos-de-la-clinica.md](../4-testing/TC-003-gestionar-sedes-y-datos-de-la-clinica.md)
**Depende de**: [M0-002 Registrar clínica y suscripción](../../002-registrar-clinica-y-suscripcion/3-implementation/implementacion.md)
**Rama**: `feature/M0-003-gestionar-sedes-y-datos-de-la-clinica` (la crea el usuario)

Este documento es el mapa de dónde está el código de M0-003. El código no vive en esta carpeta: sigue la arquitectura hexagonal de la base, repartido por capas en `src/` y `test/`, dentro de la carpeta `clinicas/` de cada capa (el contexto `clinicas` que creó M0-002).

> Para encontrar todos los archivos de la feature en VS Code: `Ctrl+Shift+F` y buscar `Feature M0-003`. Los archivos de M0-002 que esta feature tocó llevan `// Feature M0-003` debajo de sus marcas anteriores.

---

## 1. Recorrido de una petición

Así viaja `POST /admin/sedes` con el token de un administrador de clínica:

```text
HTTP ─► ContextoPeticionMiddleware        correlacionId (X-Correlacion-Id)
     ─► JwtAuthGuard                      token RS256 de M0 validado con su clave local
     ─► RolesGuard                        @Roles('ADMIN_CLINICA') en la clase: otro rol (también SUPERADMIN) → 403 PROHIBIDO
     ─► ValidationPipe                    CrearSedeDto: nombre obligatorio, sin campos de más → 400 DATOS_INVALIDOS
     ─► GestionarSedesYDatosDeLaClinicaController   solo traduce HTTP
     ─► GestionarSedesYDatosDeLaClinicaService      (caso de uso)
          ├─ clinicaIdDe(actor)   la clínica es la del token (NFR-001); un token sin clínica → 403
          ├─ Sede.crear           recorta, exige el nombre (≤ 100) y nace ACTIVA, versión 1
          └─ TransaccionPort.ejecutar ──► una transacción:
                ClinicaRepositoryPort.bloquearFicha   SELECT … FOR UPDATE de la fila de la clínica + sus sedes activas
                asegurarNombreLibre                   compara sin distinguir mayúsculas contra las sedes de la clínica → SEDE_DUPLICADA
                asegurarCupoDeSede                    sedes activas < límite del plan → LIMITE_PLAN_ALCANZADO
                SedeRepositoryPort.crear              INSERT con el autor; `creado_en` lo pone la base
     ─► vista de la sede (lectura nueva): fechas con el offset de la zona de la clínica
◄─── 201 { sedeId, nombre, direccion, ciudad, telefono, activa, version, actualizadoEn }
```

- **Bloqueo de la fila de la clínica.** Crear y reactivar sedes (y desactivarlas) bloquean la fila de la clínica con `SELECT … FOR UPDATE` antes de contar. Así dos altas simultáneas con un solo cupo se serializan y solo una gana: es la nota que dejó M0-002 para M0-003. El conteo es de sedes **activas**.
- **Nombre repetido.** La comprobación previa del caso de uso da el mensaje; el índice `sede_clinica_id_nombre_lower_key` (`UNIQUE (clinica_id, lower(nombre))`, ya en la migración base) es la red de seguridad contra una carrera: el adaptador traduce la violación (`P2002`) al mismo `SEDE_DUPLICADA`.
- **Desactivar** (`PATCH /admin/sedes/{id}/estado` con `activa: false`) bloquea la clínica, lee la sede, compara la `version` y luego aplica dos reglas antes de guardar: ningún usuario activo puede quedar sin sedes activas (`contarUsuariosQueQuedanSinSedes`, FR-003) y la clínica conserva al menos una sede activa (BR-001). La sede no se borra ni se tocan sus usuarios.
- **Editar y cambiar el estado** guardan con `UPDATE … WHERE id AND clinica_id AND version` y `actualizado_en = now()`: si otra persona se adelantó, `VERSION_EN_CONFLICTO`. Pedir el estado que la sede ya tiene responde 200 sin cambiar nada (ni la versión).
- **Datos de la clínica** (`PUT /admin/clinica`): `ZonaHoraria.desde` valida la zona (`ZONA_HORARIA_INVALIDA`), `Clinica.conDatos` reemplaza nombre comercial, contacto y zona, y `guardarDatos` hace un `UPDATE` que solo escribe esas columnas con la versión y `now()`. NIT, razón social, plan y estado no existen en el cuerpo: el validador global responde 400 si llegan.
- **La zona nueva rige desde la siguiente sesión.** El inicio de sesión (M0-001) lee la zona de la fila de la clínica al emitir el token; el token ya emitido conserva la anterior hasta vencer (60 min). No se publica ningún evento (el plan dice 0).
- **El cambio de zona no reescribe nada.** Todo se guarda como instante (`timestamptz`); la zona solo decide con qué offset se muestran las fechas. `guardarDatos` no toca `creado_en` ni ninguna fecha.

---

## 2. Archivos por capa

### Dominio: reglas de negocio puras (sin NestJS ni Prisma)

| Archivo | Qué hace | Requisito |
|---|---|---|
| [sede.ts](../../../src/domain/model/clinicas/sede.ts) | `Sede` inmutable: nace activa, valida el nombre (obligatorio, ≤ 100), reemplaza datos, desactiva y reactiva; compara nombres sin distinguir mayúsculas | FR-001, BR-002, caso límite 2 |
| [clinica.ts](../../../src/domain/model/clinicas/clinica.ts) (de M0-002) | Agrega el contacto (teléfono, dirección, ciudad) y `conDatos`: nombre comercial, contacto y zona; no toca razón social, NIT, plan ni estado | FR-004 |
| [plan-suscripcion.ts](../../../src/domain/model/clinicas/plan-suscripcion.ts) (de M0-002) | Agrega `haySedeDisponible` y `asegurarCupoDeSede` (sedes activas < límite) | FR-002 |
| Errores en `src/domain/errors/`: [sede-no-encontrada](../../../src/domain/errors/sede-no-encontrada.error.ts), [sede-duplicada](../../../src/domain/errors/sede-duplicada.error.ts), [usuario-sin-sedes](../../../src/domain/errors/usuario-sin-sedes.error.ts) | Los tres códigos nuevos con el HTTP y el mensaje exactos del plan. `LIMITE_PLAN_ALCANZADO` y `ZONA_HORARIA_INVALIDA` son los de M0-002; `DATOS_INVALIDOS` y `VERSION_EN_CONFLICTO` los globales | FR-002, FR-003 |
| [gestionar-sedes-y-datos-de-la-clinica.use-case.ts](../../../src/domain/ports/in/clinicas/gestionar-sedes-y-datos-de-la-clinica.use-case.ts) | Puerto de entrada con sus comandos y vistas | FR-001 a FR-004 |
| [sede.repository.port.ts](../../../src/domain/ports/out/clinicas/sede.repository.port.ts) | Puerto de salida de las sedes (lista, busca, crea, guarda datos y estado, cuenta usuarios que quedarían sin sedes) | FR-001, FR-003, FR-005 |
| [clinica.repository.port.ts](../../../src/domain/ports/out/clinicas/clinica.repository.port.ts) (de M0-002) | Agrega `bloquearFicha` (FOR UPDATE) y `guardarDatos` | FR-002, FR-004, FR-005 |

### Aplicación: caso de uso

| Archivo | Qué hace | Requisito |
|---|---|---|
| [gestionar-sedes-y-datos-de-la-clinica.service.ts](../../../src/application/services/clinicas/gestionar-sedes-y-datos-de-la-clinica.service.ts) | Los seis métodos: obtener y actualizar la clínica; listar, crear, editar y cambiar el estado de sedes. Toma la clínica del token | FR-001 a FR-005, NFR-001 |

### Infraestructura: adaptadores

| Archivo | Qué hace | Requisito |
|---|---|---|
| [gestionar-sedes-y-datos-de-la-clinica.controller.ts](../../../src/infrastructure/adapters/in/http/clinicas/gestionar-sedes-y-datos-de-la-clinica.controller.ts) | Los seis endpoints bajo `/admin`, `@Roles('ADMIN_CLINICA')` en toda la clase, Swagger con rol y errores; un `sedeId` que no es UUID responde `SEDE_NO_ENCONTRADA` | T013 a T016, T020, T021, T025 |
| [sedes-y-datos-clinica.dto.ts](../../../src/infrastructure/adapters/in/http/clinicas/sedes-y-datos-clinica.dto.ts) | Cuerpos y respuestas (validación y Swagger); recorta espacios; sin campos `nit` ni `razonSocial` | FR-004 |
| [prisma-sede.repository.ts](../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-sede.repository.ts) | Todo filtra por `clinicaId`; dos `UPDATE` crudos con versión y `now()`; traduce la unicidad del nombre; sin ningún borrado | T006, FR-005, BR-002 |
| [prisma-clinica.repository.ts](../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository.ts) (de M0-002) | Agrega `bloquearFicha`, `guardarDatos` y lee el contacto | FR-002, FR-004 |
| [clinicas.module.ts](../../../src/infrastructure/config/clinicas.module.ts) (de M0-002) | Cablea el puerto de sedes, el caso de uso y el controller (regla 4) | T002 |

### Base de datos

M0-003 **no cambia el esquema ni agrega migración**: usa `clinica` (con sus columnas `telefono`, `direccion` y `ciudad`, ya en la base), `sede` y `usuario_sede`. El índice único sobre `lower(nombre)` ya estaba en la migración base.

### Frontend

| Archivo | Qué hace |
|---|---|
| [GestionarSedesYDatosDeLaClinicaPage.tsx](../../../frontend/src/pages/clinicas/GestionarSedesYDatosDeLaClinicaPage.tsx) | Pantalla «Mi clínica y sedes» (`/clinica`, solo administrador): datos de la clínica sin NIT, sedes con alta, edición, desactivación con confirmación y reactivación |
| [api/clinica.ts](../../../frontend/src/api/clinica.ts) | Cliente de los seis endpoints |

---

## 3. Pruebas

| Archivo | Qué comprueba | Cómo correrla |
|---|---|---|
| [sedes-dominio.spec.ts](../../../test/unit/clinicas/sedes-dominio.spec.ts) | `Sede`, `Clinica.conDatos`, el cupo de sedes del plan y los tres errores | `npm test` |
| [gestionar-sedes-y-datos-de-la-clinica.service.spec.ts](../../../test/unit/clinicas/gestionar-sedes-y-datos-de-la-clinica.service.spec.ts) | El caso de uso con puertos en memoria: cada escenario de la spec, los tres casos límite, `USUARIO_SIN_SEDES`, BR-001, versión y aislamiento | `npm test` |
| [sedes-infraestructura.spec.ts](../../../test/unit/clinicas/sedes-infraestructura.spec.ts) | `PrismaSedeRepository` y lo nuevo de `PrismaClinicaRepository` con un cliente falso (filtro por clínica, `FOR UPDATE`, `now()`, versión, unicidad) y la validación de los cuerpos | `npm test` |
| [marca-y-aislamiento.spec.ts](../../../test/architecture/marca-y-aislamiento.spec.ts) | Cuatro pruebas nuevas: marca de M0-003, marca en lo tocado, ninguna sede se borra, los dos `UPDATE` de sede filtran por clínica y versión | `npm test` |
| [gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts](../../../test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts) | Todos los escenarios de la spec contra la app con los módulos reales de identidad y clínicas; el superadministrador registra las clínicas y sus administradores inician sesión de verdad | `npm run test:e2e` |
| [sedes.repository.spec.ts](../../../test/integration/clinicas/sedes.repository.spec.ts) | PostgreSQL real: hora de la base, índice único sobre `lower(nombre)`, altas simultáneas con un solo cupo (`FOR UPDATE`), versión concurrente, `USUARIO_SIN_SEDES` y aislamiento entre clínicas | `npm test` con `TEST_DATABASE_URL` |
| `frontend/src/pages/clinicas/GestionarSedesYDatosDeLaClinicaPage.test.tsx` | La pantalla: datos y cupo del plan, zona horaria, alta con errores del backend, desactivar con confirmación, `USUARIO_SIN_SEDES`, fechas en la zona de la clínica | `npm test` en `frontend/` |

Apoyos: `test/support/clinicas-memoria.ts` agrega `SedesMemoria` (sedes en memoria que comparten almacén y rollback con `ClinicasMemoria`, y usuarios con identidad) y `test/support/app-identidad.ts` la registra en la app completa.

Resultado de la última corrida (cifras de la salida de Jest y Vitest):

| Comando | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 510 pasan, 58 omitidas (integración sin `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`); frente a las 456 y 50 de M0-002, son 54 que pasan y 8 omitidas nuevas |
| `npm run test:e2e` | 168 pasan (28 de `gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`); eran 140 |
| `npm run build` | compila |
| `frontend`: `npm run build` y `npm test` | compila; 60 pruebas pasan (eran 59) |

La prueba de integración está escrita y compila, pero se omite sin base de datos: **no se ejecutó contra PostgreSQL**. Para correrla, con la base de pruebas creada y las migraciones aplicadas:

```bash
DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npm test -- sedes.repository
```

La prueba borra los datos de la base que se le indique (`TRUNCATE`): usa una base solo para pruebas.

### Pruebas que detectan el fallo

Para dos reglas críticas se rompió la regla a propósito, se corrieron las pruebas del backend de la feature (unitarias de `test/unit/clinicas` y e2e de M0-003), se vio que fallaban y se restauró el código (comprobado con `diff` contra la copia):

| Regla | Cómo se rompió | Pruebas que fallaron | Resultado |
|---|---|---|---|
| Límite de sedes del plan (FR-002) | `haySedeDisponible`: `sedesActivas < límite` cambiado a `<=` en `plan-suscripcion.ts` | 3 unitarias («Límite del plan» en dominio, «Límite del plan» y «Reactivar sin cupo» del caso de uso) y 3 e2e («Límite del plan», «Reactivar sin cupo», «SC-001») | Detectada; código restaurado |
| Ningún usuario queda sin sedes activas (FR-003, SC-002) | Comentada la línea `if (sinSedes > 0) throw new UsuarioSinSedesError()` del caso de uso | 2 unitarias («un usuario activo cuya única sede activa…» y «un usuario con otra sede ACTIVA no bloquea…») y 1 e2e («Desactivar una sede no desactiva usuarios, pero…») | Detectada; código restaurado |

---

## 4. Trazabilidad: requisito, código y prueba

| Requisito | Dónde se cumple | Dónde se prueba |
|---|---|---|
| FR-001 Crear, editar, desactivar y reactivar sedes de su clínica | `Sede`, `GestionarSedesYDatosDeLaClinicaService`, `PrismaSedeRepository` | e2e «Crear sede», «Desactivar sede», «Reactivar sede», «FR-001: editar…», «SEDE_DUPLICADA», «SEDE_NO_ENCONTRADA», «VERSION_EN_CONFLICTO» |
| FR-002 Límite de sedes activas al crear o reactivar | `asegurarCupoDeSede` con la fila de la clínica bloqueada | e2e «Límite del plan», «Reactivar sin cupo», «SC-001…»; integración «dos altas simultáneas» |
| FR-003 No desactivar si un usuario quedaría sin sedes activas | `contarUsuariosQueQuedanSinSedes` + la regla del caso de uso | e2e «Desactivar una sede no desactiva usuarios, pero…»; unitarias «Casos límite · USUARIO_SIN_SEDES y BR-001» |
| FR-004 Nombre comercial, contacto y zona; razón social y NIT solo el superadministrador | `Clinica.conDatos`, `PUT /admin/clinica`, DTO sin `nit` | e2e «Cambio de zona horaria», «NIT no editable» |
| FR-005 Quién y cuándo (hora de la base) | `creado_por`/`actualizado_por`; `now()` en los `UPDATE`; `CURRENT_TIMESTAMP` al insertar | e2e «toda operación exitosa deja quién la hizo…»; unitaria del repositorio; integración |
| BR-001 Al menos una sede activa siempre | Regla del caso de uso (`ficha.sedesActivas <= 1`) | e2e «BR-001…»; unitaria «BR-001…» |
| BR-002 Una sede nunca se borra | Ni ruta ni código de borrado | e2e «Una sede nunca se borra…»; arquitectura «BR-002…» |
| NFR-001 Aislamiento | La clínica sale del token; todo filtra por `clinicaId` | e2e «lista, lee y edita solo lo suyo…», «solo ADMIN_CLINICA entra…»; integración «aislamiento» |
| SC-001 Toda sede creada aparece en la lista | `GET /admin/sedes` (la de M0-005, `GET /api/sedes`, es de esa feature) | e2e «SC-001…» (9 sedes) |
| SC-002 Ninguna operación deja la clínica sin sedes activas | FR-003 + BR-001 | e2e «SC-002…» (4 sedes, 2 vueltas); unitaria «SC-002…» |
| Casos límite: usuarios no se desactivan; nombres sin distinguir mayúsculas; el cambio de zona no reescribe datos | Ver FR-003, `Sede.tieneElMismoNombreQue`, `guardarDatos` | e2e «Casos límite» (tres pruebas) |

---

## 5. Estado de las tareas del plan

27 de 29 tareas del [plan](../2-technical/plan.md) están marcadas `[x]`. Quedan sin marcar:

| Tarea | Motivo |
|---|---|
| T001 | Crear la rama la ejecuta el usuario |
| T006 | `PrismaSedeRepository` está hecho y probado con un cliente falso; su prueba de integración de aislamiento está escrita pero se omite sin `TEST_DATABASE_URL` (no se ejecutó contra PostgreSQL) |

Del [plan base](../../../docs/plan-tecnico-base.md) no se marcó ninguna tarea nueva: M0-003 no completa ninguna de las pendientes (T013 de la barra de sede con `GET /api/sedes` llega con M0-005).

---

## 6. Cómo mostrarlo funcionando

Pasos completos en el [README](../../../README.md). En resumen, con PostgreSQL arriba y las migraciones aplicadas (no hay migración nueva):

1. `npm run seed` y `npm run start:dev`.
2. En <http://localhost:3000/docs>: iniciar sesión como superadministrador y registrar una clínica con `POST /admin/clinicas` (copiar la contraseña temporal).
3. `POST /auth/login` con el administrador de esa clínica → **Authorize** con su token.
4. `GET /admin/sedes` (una sede), `POST /admin/sedes` con un nombre nuevo (201); con plan Básico, una tercera responde `409 LIMITE_PLAN_ALCANZADO`.
5. `PATCH /admin/sedes/{id}/estado` con `activa: false` y la `version`: se rechaza con `USUARIO_SIN_SEDES` mientras el administrador dependa de esa sede.
6. `PUT /admin/clinica` con otra `zonaHoraria` y la `version` de `GET /admin/clinica`; un nuevo `POST /auth/login` trae la zona nueva en el token.
7. El frontend: `npm run dev` en `frontend/`, iniciar sesión como administrador y abrir `/clinica`.

---

## 7. Frontend: pantalla «Mi clínica y sedes»

La pantalla ya existía de un trabajo anterior. Se revisó contra los endpoints implementados: coinciden las rutas (`/admin/clinica`, `/admin/sedes`, `/admin/sedes/{id}`, `/admin/sedes/{id}/estado`), los cuerpos (`nombreComercial`, `telefono`, `direccion`, `ciudad`, `zonaHoraria`, `version`; `nombre`, contacto y `version`; `activa` y `version`), la forma de la lista (`{ items }`), el envío de lo opcional vacío como campo ausente (el backend lo guarda en blanco), la ausencia del NIT, la validación de zona horaria (misma regla que el backend) y la recarga ante `VERSION_EN_CONFLICTO`.

Cambios (pocos):

- **Cupo del plan sin depender de M0-005.** La pantalla leía el plan de `GET /api/clinica`, que es de M0-005 y todavía no existe: el cupo («Plan Básico: 1 de 2 sedes activas») nunca se habría mostrado. Ahora lo toma del propio `GET /admin/clinica`, que devuelve `plan` como campo de solo lectura. Se quitó la llamada a `consultarClinicaActual` de esta pantalla.
- **Fechas en la zona de la clínica (T017).** La pantalla muestra «Última modificación» de la clínica y de cada sede con `formatearFechaHora(fecha, zonaHoraria)`; el backend las envía con el offset de la zona. Con su prueba (una clínica en `Asia/Tokyo`).
- `DatosEditablesClinica` y `Sede` (en `api/clinica.ts`) declaran `plan` y `actualizadoEn`.

Observaciones que no requirieron cambios:

- Las respuestas de `PUT` y `PATCH` son la sede o la clínica ya actualizada; la pantalla las ignora y recarga todo (así recoge las `version` nuevas).
- `SEDE_DUPLICADA` y `LIMITE_PLAN_ALCANZADO` no traen `detalles`: se muestran con el mensaje del backend tal cual, en el aviso del formulario.

---

## 8. Dependencias

Ninguna dependencia nueva. `package.json` y `package-lock.json` no cambiaron.

---

## 9. Decisiones de implementación (por confirmar)

La spec y el plan no dicen lo siguiente; se tomó la opción más simple:

1. **La última sede activa no se desactiva (BR-001) con el código `USUARIO_SIN_SEDES`.** El plan solo define ese código para el estado (no hay uno propio para BR-001). Si algún usuario activo depende de la sede responde el mensaje del plan; si ningún usuario depende de ella (una clínica cuyo administrador no está asignado a esa sede) responde el mismo código con el mensaje «La clínica debe conservar al menos una sede activa.». Alternativa si se prefiere: un código nuevo en el contrato.
2. **Solo cuentan los usuarios activos** para `USUARIO_SIN_SEDES`: un usuario inactivo no inicia sesión, así que no «queda sin sedes». Un usuario sin ninguna sede asignada desde antes no se ve afectado por desactivar una sede que no tiene.
3. **`PUT` reemplaza** (en la clínica y en la sede): el contacto que no llega queda en blanco (nulo). `nombreComercial` y `zonaHoraria` (clínica) y `nombre` (sede) son obligatorios; el plan marca como obligatorio solo `zonaHoraria` y `version`, y el nombre de la sede va como obligatorio al crear.
4. **`GET /admin/clinica` devuelve también `plan`** (solo lectura) y `clinicaId` y `actualizadoEn`; el contrato dice solo «200 con `version`». No incluye NIT ni razón social (el campo «no existe en su pantalla»); si el cuerpo del `PUT` los trae, 400 `DATOS_INVALIDOS` con el nombre del campo, igual que cualquier campo desconocido.
5. **Todas las respuestas de sede** llevan `sedeId`, `nombre`, `direccion`, `ciudad`, `telefono`, `activa`, `version` y `actualizadoEn`; el plan no fija los campos. `GET /admin/sedes` las ordena por nombre.
6. **Pedir el estado que la sede ya tiene** responde 200 sin cambios y sin subir la versión (como M0-002 con la clínica). Se comprueba antes la `version` y que la sede exista. Por eso reactivar una sede ya activa no consume cupo.
7. **Orden de revisión:** al crear, datos válidos, clínica, nombre repetido y luego cupo; al cambiar el estado, clínica, sede, versión y luego la regla de cupo o de usuarios. Si se cumplen a la vez nombre repetido y falta de cupo, responde `SEDE_DUPLICADA`.
8. **Un `sedeId` que no es UUID responde `SEDE_NO_ENCONTRADA`** (404), como M0-002 con `clinicaId`.
9. **Un token sin clínica** (superadministrador) que llegara al caso de uso responde `PROHIBIDO`; el rol ya lo impide en el controller, es solo una defensa.
10. **`actualizado_en` lo escribe la base (`now()`) con SQL crudo** en los `UPDATE` de sede y de datos de la clínica, igual que M0-002 (FR-005 pide la hora de la base). La sede nueva toma `creado_en` del `DEFAULT CURRENT_TIMESTAMP`, pero su `actualizado_en` inicial lo pone Prisma (`@updatedAt`) y puede diferir milisegundos (misma salvedad de M0-002).
11. **`SELECT … FOR UPDATE` de la clínica** (SQL crudo, el único bloqueo de fila) en crear, desactivar y reactivar sedes. Editar una sede y editar los datos de la clínica no bloquean: se protegen con la versión.
12. **No se publican eventos** al cambiar la zona horaria: el plan dice 0 eventos publicados y «los avisos» toman la zona de la clínica cuando los módulos la leen del token o de M0-005. La prueba «Cambio de zona horaria» comprueba el siguiente token.
13. **Límites de largo** de los campos (nombre de sede ≤ 100, dirección ≤ 200, ciudad ≤ 100, teléfono ≤ 30, nombre comercial ≤ 200) iguales a los de M0-002; el plan no los fija.
14. **Las sedes desactivadas siguen en `GET /admin/sedes`** (así lo dice el plan: «activas e inactivas»); «dejan de aparecer en las listas operativas» se cumple en la lista de M0-005 (`GET /api/sedes`, solo activas), que no es de esta feature, y en el inicio de sesión (M0-001 solo incluye sedes activas en el token).

## 10. Lo que no se pudo verificar

- Todo el acceso a datos Prisma de sedes contra un PostgreSQL real. No se verificó en la práctica el `SELECT … FOR UPDATE` ni las altas simultáneas, los `UPDATE … ::uuid`, la traducción real de `P2002` del índice sobre `lower(nombre)` (se asume que `meta.target` trae el nombre del índice o sus columnas; el adaptador acepta ambas formas) ni el verificador de aislamiento sobre el `findMany` de usuarios. La prueba de integración los cubre y está sin ejecutar. No hubo cambios de esquema, así que no se corrió `prisma validate`.
- La pantalla en un navegador contra el backend vivo: se probó con pruebas del frontend con `fetch` simulado.
- La lista operativa de sedes que consultan los demás módulos (`GET /api/sedes`) y la barra de sede: son de M0-005.
