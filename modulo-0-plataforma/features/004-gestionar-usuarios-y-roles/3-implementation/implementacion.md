# Implementación: Gestionar usuarios y roles (M0-004)

**Spec**: [gestionar_usuarios_y_roles.md](../1-functional/gestionar_usuarios_y_roles.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-004-gestionar-usuarios-y-roles.md](../4-testing/TC-004-gestionar-usuarios-y-roles.md)
**Depende de**: [M0-003 Gestionar sedes y datos de la clínica](../../003-gestionar-sedes-y-datos-de-la-clinica/3-implementation/implementacion.md)
**Rama**: `feature/M0-004-gestionar-usuarios-y-roles` (la crea el usuario)

Este documento es el mapa de dónde está el código de M0-004. El código no vive en esta carpeta: sigue la arquitectura hexagonal de la base, repartido por capas en `src/` y `test/`, dentro de la carpeta `usuarios/` de cada capa (el contexto `usuarios` del plan).

> Para encontrar todos los archivos de la feature en VS Code: `Ctrl+Shift+F` y buscar `Feature M0-004`. Los archivos de la base o de features anteriores que esta feature tocó llevan `// Feature M0-004` debajo de sus marcas anteriores.

---

## 1. Recorrido de una petición

Así viaja `POST /admin/usuarios` con el token de un administrador de clínica:

```text
HTTP ─► ContextoPeticionMiddleware        correlacionId (X-Correlacion-Id)
     ─► JwtAuthGuard                      token RS256 de M0 validado con su clave local
     ─► RolesGuard                        @Roles('ADMIN_CLINICA') en la clase: otro rol (también SUPERADMIN) → 403 PROHIBIDO
     ─► ValidationPipe                    CrearUsuarioDto: nombre, correo válido, roles (sin SUPERADMIN), sedes uuid; sin campos de más → 400 DATOS_INVALIDOS
     ─► GestionarUsuariosYRolesController   solo traduce HTTP
     ─► GestionarUsuariosYRolesService      (caso de uso)
          ├─ clinicaIdDe(actor)    la clínica es la del token (NFR-001); un token sin clínica → 403
          ├─ normalizarEmail       el correo se guarda en minúsculas y sin espacios (nota de M0-001)
          ├─ Usuario.crear         recorta, exige nombre, al menos un rol y una sede, y tarjeta si es veterinario → DATOS_INVALIDOS / TARJETA_PROFESIONAL_REQUERIDA
          ├─ genera la contraseña temporal (16 caracteres) y calcula su hash (bcrypt, fuera de la transacción)
          └─ TransaccionPort.ejecutar ──► una transacción:
                ClinicaRepositoryPort.bloquearFicha   SELECT … FOR UPDATE de la fila de la clínica + sus conteos (nota de M0-002)
                existeEmail                           el de M0-002: único en toda la plataforma → EMAIL_DUPLICADO
                asegurarSedesAsignables               existen en la clínica y están activas → DATOS_INVALIDOS / SEDE_INACTIVA
                asegurarCupoDeUsuario                 usuarios ACTIVOS < límite del plan → LIMITE_PLAN_ALCANZADO
                UsuarioRepositoryPort.crear           INSERT con el hash, `debe_cambiar_contrasena = true`, sus sedes y el autor
     ─► { usuarioId, contrasenaTemporal }
◄─── 201
```

- **Bloqueo de la fila de la clínica.** Crear, editar y cambiar el estado de un usuario bloquean la fila de la clínica con `SELECT … FOR UPDATE` antes de contar. Es la nota de M0-002: dos altas simultáneas con un solo cupo se serializan y solo una gana, y dos desactivaciones simultáneas de los dos únicos administradores también (solo una pasa). Restablecer la contraseña no cambia ningún conteo y no bloquea.
- **Los límites cuentan usuarios activos** (nota de M0-002): `usuariosActivos < LIMITES_PLAN[plan].usuariosActivos`. Reactivar cuenta igual que crear. Un usuario desactivado no ocupa cupo.
- **Último administrador (FR-004).** Si el usuario es administrador activo y la operación lo deja de ser (se desactiva o pierde el rol `ADMIN_CLINICA`), `contarAdministradoresActivos` cuenta a los demás con la clínica bloqueada; si no hay otro, `ULTIMO_ADMINISTRADOR`. Un administrador inactivo no cuenta como reserva.
- **Editar y cambiar el estado** guardan con `UPDATE … WHERE id AND clinica_id AND version` y `actualizado_en = now()` (hora de la base, FR-007): si otra persona se adelantó, `VERSION_EN_CONFLICTO`. Al editar, las sedes se reemplazan en `usuario_sede` solo si el `UPDATE` coincidió. Pedir el estado que el usuario ya tiene responde 200 sin cambiar nada (ni la versión).
- **Restablecer contraseña (FR-006).** `POST …/restablecer-contrasena` genera otra temporal, guarda su hash, marca `debe_cambiar_contrasena`, limpia el bloqueo por intentos fallidos y sube la versión. La temporal viaja solo en esa respuesta.
- **Cambios de roles y sedes (BR-001).** No tocan ninguna sesión: el token ya emitido conserva lo anterior (máximo 60 minutos) y el siguiente inicio de sesión de M0-001 lee los roles, las sedes activas y la tarjeta de la base. Desactivar tampoco invalida el token vigente; lo que cambia es que M0-001 rechaza el siguiente inicio de sesión (`USUARIO_INACTIVO`).
- **Un usuario nunca se borra (BR-002):** no hay ruta ni código de borrado; solo se desactiva.
- **Ninguna respuesta lleva el hash (NFR-001):** el acceso a datos no lo selecciona de la base y las vistas no tienen ese campo.

---

## 2. Archivos por capa

### Dominio: reglas de negocio puras (sin NestJS ni Prisma)

| Archivo | Qué hace | Requisito |
|---|---|---|
| [usuario.ts](../../../src/domain/model/usuarios/usuario.ts) | `Usuario` inmutable del contexto `usuarios`: nace activo; valida nombre, al menos un rol (de los cinco, nunca `SUPERADMIN`), al menos una sede y tarjeta si es veterinario; desactiva y reactiva; `esAdministradorActivo` | FR-002, FR-003, FR-004, BR-002 |
| [plan-suscripcion.ts](../../../src/domain/model/clinicas/plan-suscripcion.ts) (de M0-002) | Agrega `hayUsuarioDisponible` y `asegurarCupoDeUsuario` (usuarios activos < límite) | FR-005 |
| Errores en `src/domain/errors/`: [tarjeta-profesional-requerida](../../../src/domain/errors/tarjeta-profesional-requerida.error.ts), [sede-inactiva](../../../src/domain/errors/sede-inactiva.error.ts), [usuario-no-encontrado](../../../src/domain/errors/usuario-no-encontrado.error.ts), [ultimo-administrador](../../../src/domain/errors/ultimo-administrador.error.ts) | Los cuatro códigos nuevos con el HTTP y el mensaje exactos del plan. `EMAIL_DUPLICADO` y `LIMITE_PLAN_ALCANZADO` son los de M0-002, `USUARIO_SIN_SEDES` el de M0-003; `DATOS_INVALIDOS` y `VERSION_EN_CONFLICTO` los globales. Como son `ErrorDominio`, el `FiltroExcepciones` global ya los traduce (T004) | FR-002 a FR-005 |
| [gestionar-usuarios-y-roles.use-case.ts](../../../src/domain/ports/in/usuarios/gestionar-usuarios-y-roles.use-case.ts) | Puerto de entrada con sus comandos y vistas | FR-001 a FR-007 |
| [usuario.repository.port.ts](../../../src/domain/ports/out/usuarios/usuario.repository.port.ts) | Puerto de salida: lista, busca, crea, guarda datos, estado y contraseña, cuenta administradores activos | FR-001, FR-004, FR-006, FR-007 |

### Aplicación: caso de uso

| Archivo | Qué hace | Requisito |
|---|---|---|
| [gestionar-usuarios-y-roles.service.ts](../../../src/application/services/usuarios/gestionar-usuarios-y-roles.service.ts) | Los cinco métodos: listar, crear, editar, cambiar el estado y restablecer la contraseña. Toma la clínica del token; reutiliza `normalizarEmail`, el hasheador, el generador de ids y el de contraseña temporal, y el acceso a datos de clínicas (`bloquearFicha`, `existeEmail`) y de sedes | FR-001 a FR-007, NFR-001 |

### Infraestructura: adaptadores

| Archivo | Qué hace | Requisito |
|---|---|---|
| [gestionar-usuarios-y-roles.controller.ts](../../../src/infrastructure/adapters/in/http/usuarios/gestionar-usuarios-y-roles.controller.ts) | Los cinco endpoints bajo `/admin/usuarios`, `@Roles('ADMIN_CLINICA')` en toda la clase, Swagger con rol y errores; un `usuarioId` que no es UUID responde `USUARIO_NO_ENCONTRADO` | T012 a T014, T019, T020, T024 |
| [usuarios.dto.ts](../../../src/infrastructure/adapters/in/http/usuarios/usuarios.dto.ts) | Cuerpos, consulta y respuestas (validación y Swagger); recorta espacios; sin `activo`, `clinicaId` ni contraseña en los cuerpos, y sin correo al editar | FR-002 |
| [prisma-usuario.repository.ts](../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository.ts) | Todo filtra por `clinicaId`; nunca selecciona `contrasena_hash`; tres `UPDATE` crudos con `now()` (datos y estado con versión, contraseña sin ella); sin ningún borrado de `usuario`; traduce la unicidad del correo con la función de M0-002 | T006, FR-007, BR-002 |
| [usuarios.module.ts](../../../src/infrastructure/config/usuarios.module.ts) | Cablea el puerto de usuarios y el caso de uso (regla 4); importa `IdentidadModule` y `ClinicasModule` | T002 |

### Archivos de la base y de features anteriores que esta feature tocó

| Archivo | Cambio |
|---|---|
| [app.module.ts](../../../src/app.module.ts) | Importa `UsuariosModule` |
| [clinicas.module.ts](../../../src/infrastructure/config/clinicas.module.ts) | Exporta `CLINICA_REPOSITORY_PORT`, `SEDE_REPOSITORY_PORT` y `GENERADOR_CONTRASENA_TEMPORAL_PORT` para que `UsuariosModule` los reutilice en vez de duplicarlos |
| [plan-suscripcion.ts](../../../src/domain/model/clinicas/plan-suscripcion.ts) | `hayUsuarioDisponible` y `asegurarCupoDeUsuario` |
| [README.md](../../../README.md) | Sección «Usuarios y roles (M0-004)» |
| `test/support/app-identidad.ts` | Opción `conUsuarios` para armar la app con el módulo real de usuarios (el de clínicas va con ella) |
| `test/architecture/marca-y-aislamiento.spec.ts` | Cinco pruebas nuevas: marca de M0-004 y de lo tocado, ningún borrado de `usuario`, sin lectura de la contraseña y `UPDATE` con clínica, sin logs |

### Base de datos

M0-004 **no cambia el esquema ni agrega migración**: usa `usuario` (con sus CHECK de roles, tarjeta del veterinario y correo normalizado, ya en la migración base), `usuario_sede`, `sede` y `clinica`.

### Frontend

| Archivo | Qué hace |
|---|---|
| [GestionarUsuariosYRolesPage.tsx](../../../frontend/src/pages/usuarios/GestionarUsuariosYRolesPage.tsx) | Pantalla «Usuarios y roles» (`/usuarios`, solo administrador): lista con filtros, alta, edición, desactivación con confirmación, reactivación y restablecimiento de contraseña |
| [api/usuarios.ts](../../../frontend/src/api/usuarios.ts) | Cliente de los cinco endpoints |

---

## 3. Pruebas

| Archivo | Qué comprueba | Cómo correrla |
|---|---|---|
| [dominio.spec.ts](../../../test/unit/usuarios/dominio.spec.ts) | `Usuario`, los cuatro errores y el cupo de usuarios del plan | `npm test` |
| [gestionar-usuarios-y-roles.service.spec.ts](../../../test/unit/usuarios/gestionar-usuarios-y-roles.service.spec.ts) | El caso de uso con puertos en memoria: cada escenario de la spec, los tres casos límite, último administrador, versión, aislamiento, atomicidad y bloqueo de la clínica | `npm test` |
| [infraestructura.spec.ts](../../../test/unit/usuarios/infraestructura.spec.ts) | `PrismaUsuarioRepository` con un cliente falso (filtro por clínica, sin contraseña, SQL con versión y `now()`, unicidad) y la validación de los cuerpos y la consulta | `npm test` |
| [marca-y-aislamiento.spec.ts](../../../test/architecture/marca-y-aislamiento.spec.ts) | Cinco pruebas nuevas de arquitectura (ver arriba) | `npm test` |
| [gestionar-usuarios-y-roles.e2e-spec.ts](../../../test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts) | Todos los escenarios de la spec contra la app con los módulos reales de identidad, clínicas y usuarios; el superadministrador registra las clínicas, y administradores y usuarios creados inician sesión de verdad | `npm run test:e2e` |
| [usuarios.repository.spec.ts](../../../test/integration/usuarios/usuarios.repository.spec.ts) | PostgreSQL real: hora de la base, CHECK de la migración, correo repetido en carrera, altas simultáneas con un solo cupo, desactivaciones simultáneas de los dos administradores (`FOR UPDATE`), versión concurrente, sedes, restablecimiento y aislamiento | `npm test` con `TEST_DATABASE_URL` |
| `frontend/src/pages/usuarios/GestionarUsuariosYRolesPage.test.tsx` | La pantalla: lista, vacío, error, alta con tarjeta y contraseña temporal una sola vez, último administrador, restablecimiento, versión en conflicto, fechas en la zona, filtros, correo repetido y sede inactiva conservada | `npm test` en `frontend/` |

Apoyo: [usuarios-memoria.ts](../../../test/support/usuarios-memoria.ts) (acceso a datos en memoria que comparte con identidad los usuarios de cada clínica, como la base real, y lleva aparte versión y autores) y [app-identidad.ts](../../../test/support/app-identidad.ts).

Resultado de la última corrida (cifras de la salida de Jest y Vitest):

| Comando | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 569 pasan, 68 omitidas (integración sin `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`); frente a las 510 y 58 de M0-003, son 59 que pasan y 10 omitidas nuevas |
| `npm run test:e2e` | 195 pasan (27 de `gestionar-usuarios-y-roles.e2e-spec.ts`); eran 168 |
| `npm run build` | compila |
| `frontend`: `npm run build` y `npm test` | compila; 64 pruebas pasan (eran 60) |

La prueba de integración está escrita y compila, pero se omite sin base de datos: **no se ejecutó contra PostgreSQL**. Para correrla, con la base de pruebas creada y las migraciones aplicadas:

```bash
DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npm test -- usuarios.repository
```

La prueba borra los datos de la base que se le indique (`TRUNCATE`): usa una base solo para pruebas.

### Pruebas que detectan el fallo

Para dos reglas críticas se rompió la regla a propósito, se corrieron las pruebas unitarias de `usuarios` y las e2e de la feature, se vio que fallaban y se restauró el código (comprobado con `diff` contra la copia):

| Regla | Cómo se rompió | Pruebas que fallaron | Resultado |
|---|---|---|---|
| Último administrador (FR-004, SC-002) | Comentada la línea `if (otros === 0) throw new UltimoAdministradorError();` del caso de uso | 3 unitarias («Último administrador: desactivarlo o quitarle el rol…», «con otro administrador activo…» y «un administrador INACTIVO no cuenta…») y 3 e2e («Último administrador…», «con un segundo administrador el primero sí puede desactivarse…» y «SC-002…») | Detectada; código restaurado |
| Límite de usuarios activos del plan (FR-005) | `hayUsuarioDisponible`: `usuariosActivos < límite` cambiado a `<=` en `plan-suscripcion.ts` | 4 unitarias (2 de dominio sobre el cupo de usuarios, «Límite de usuarios del plan» y «Reactivar un usuario cuenta contra el límite del plan» del caso de uso) y 2 e2e («Límite de usuarios del plan…» y «Reactivar un usuario cuenta contra el límite del plan») | Detectada; código restaurado |

---

## 4. Trazabilidad: requisito, código y prueba

| Requisito | Dónde se cumple | Dónde se prueba |
|---|---|---|
| FR-001 Crear, editar, desactivar y reactivar usuarios de su clínica | `Usuario`, `GestionarUsuariosYRolesService`, `PrismaUsuarioRepository` | e2e «Crear veterinario», «FR-001: editar…», «Desactivar», «Reactivar» |
| FR-002 Al menos un rol (nunca superadministrador) y una sede activa | `Usuario.crear` y `conDatos`, `asegurarSedesAsignables`, `CrearUsuarioDto` | e2e «FR-002…», «SEDE_INACTIVA…», «una sede de otra clínica…», «Un usuario necesita al menos un rol y una sede activa»; unitarias de dominio |
| FR-003 Tarjeta profesional al veterinario | `Usuario` (validación) y `TarjetaProfesionalRequeridaError` | e2e «Veterinario sin tarjeta» (ausente, vacía y en blanco); unitarias |
| FR-004 La clínica conserva un administrador activo | `asegurarOtroAdministrador` con la clínica bloqueada; `contarAdministradoresActivos` | e2e «Último administrador…», «con un segundo administrador…»; unitarias; integración «dos desactivaciones simultáneas» |
| FR-005 Límite de usuarios activos al crear o reactivar | `asegurarCupoDeUsuario` con la fila de la clínica bloqueada | e2e «Límite de usuarios del plan», «el límite cuenta usuarios ACTIVOS», «Reactivar un usuario cuenta contra el límite»; integración «tres altas simultáneas» |
| FR-006 Restablecer la contraseña (temporal, una sola vez, obliga a cambiarla) | `restablecerContrasena` del caso de uso y del acceso a datos | e2e «Restablecer contraseña…», «…desbloquea al usuario bloqueado» |
| FR-007 Quién y cuándo (hora de la base) | `creado_por`/`actualizado_por`; `now()` en los `UPDATE`; `CURRENT_TIMESTAMP` al insertar | e2e «Crear veterinario» y «Desactivar» (autores); unitaria del repositorio; integración |
| BR-001 Cambios de roles y sedes desde la siguiente sesión | Nada toca el token vigente; M0-001 lee la base al iniciar sesión | e2e «FR-001: editar… el cambio rige desde la siguiente sesión» |
| BR-002 Un usuario nunca se borra | Ni ruta ni código de borrado | e2e «Desactivar… el usuario no se borra»; arquitectura «BR-002…» |
| NFR-001 Ninguna respuesta incluye el hash | El acceso a datos no lo selecciona; las vistas no lo tienen | e2e «NFR-001: ninguna respuesta…»; unitarias; arquitectura «NFR-001…» |
| SC-001 Todo usuario creado inicia sesión con su temporal | Alta + inicio de sesión de M0-001 | e2e «SC-001…» (8 usuarios con todas las combinaciones de roles) |
| SC-002 Ninguna operación deja la clínica sin administrador | FR-004 | e2e «SC-002…» (12 operaciones) |
| Casos límite: correo único en la plataforma; rol y sede activa; reactivar cuenta contra el límite | `existeEmail` de M0-002 y el índice único; FR-002; FR-005 | e2e «El correo es único en toda la plataforma…», «Un usuario necesita al menos un rol y al menos una sede activa…», «Reactivar un usuario cuenta contra el límite del plan» |

---

## 5. Estado de las tareas del plan

26 de 28 tareas del [plan](../2-technical/plan.md) están marcadas `[x]`. Quedan sin marcar:

| Tarea | Motivo |
|---|---|
| T001 | Crear la rama la ejecuta el usuario |
| T006 | `PrismaUsuarioRepository` está hecho y probado con un cliente falso; su prueba de integración de aislamiento está escrita pero se omite sin `TEST_DATABASE_URL` (no se ejecutó contra PostgreSQL) |

T007 está marcada con una salvedad: el plan nombra `GET /api/usuarios?rol=VETERINARIO`, que es de M0-005. Aquí se comprueba con `GET /admin/usuarios?rol=VETERINARIO` (los mismos datos).

Del [plan base](../../../docs/plan-tecnico-base.md) no se marcó ninguna tarea nueva: M0-004 no completa ninguna de las pendientes (T013 de la barra de sede con `GET /api/sedes` llega con M0-005).

---

## 6. Cómo mostrarlo funcionando

Pasos completos en el [README](../../../README.md). En resumen, con PostgreSQL arriba y las migraciones aplicadas (no hay migración nueva):

1. `npm run seed` y `npm run start:dev`.
2. En <http://localhost:3000/docs>: iniciar sesión como superadministrador y registrar una clínica con `POST /admin/clinicas` (copiar la contraseña temporal del administrador).
3. `POST /auth/login` con ese administrador → **Authorize** con su token (el cambio de contraseña obligatorio se hace con `POST /auth/cambiar-contrasena` o en el frontend).
4. `POST /admin/usuarios` con un veterinario (tarjeta y la sede de la clínica) → copiar la `contrasenaTemporal` (no se puede volver a ver). `GET /admin/usuarios?rol=VETERINARIO` lo lista.
5. `POST /auth/login` con el correo del veterinario y esa contraseña → `200` con `debeCambiarContrasena: true`; el token trae `roles` y `tarjetaProfesional`.
6. `PATCH /admin/usuarios/{id}/estado` con `activo: false` y la `version` → el mismo login responde `401 USUARIO_INACTIVO`. Con el único administrador, la misma operación responde `409 ULTIMO_ADMINISTRADOR`.
7. `POST /admin/usuarios/{id}/restablecer-contrasena` → otra temporal; el login con ella pide cambiarla.
8. El frontend: `npm run dev` en `frontend/`, iniciar sesión como administrador y abrir `/usuarios`.

---

## 7. Frontend: pantalla «Usuarios y roles»

La pantalla ya existía de un trabajo anterior. Se revisó contra los endpoints implementados: coinciden las rutas (`/admin/usuarios`, `/admin/usuarios/{id}`, `…/estado`, `…/restablecer-contrasena`), los cuerpos (`nombre`, `email`, `roles`, `sedes`, `tarjetaProfesional` solo del veterinario, `version`; `activo` y `version`), la forma de la página (`items`, `pagina`, `tamanoPagina`, `total`), los campos de cada usuario, los filtros (`q`, `rol`, `activo` como texto `true`/`false`; los vacíos no se envían), el uso de `detalles[].campo` para marcar cada campo (`tarjetaProfesional`, `roles`, `sedes`), la respuesta `{ contrasenaTemporal }` mostrada una sola vez y la recarga ante `VERSION_EN_CONFLICTO`. La edición no envía el correo (el backend no lo admite) y deja marcada una sede inactiva que el usuario ya tenía (el backend la acepta).

Cambios (pocos):

- **Fechas en la zona de la clínica (T015).** La tabla muestra «Última modificación» con `formatearFechaHora(fecha, zona)`; el backend envía `actualizadoEn` con el offset de la zona de la clínica y la pantalla usa la zona de la sesión. Con su prueba.
- **Correo repetido.** `EMAIL_DUPLICADO` no trae `detalles`; la pantalla marca el campo del correo con el mensaje del backend. Con su prueba.
- `UsuarioClinica` (en `api/usuarios.ts`) declara `actualizadoEn`.
- Pruebas nuevas de la pantalla: la zona de las fechas, la forma exacta de la consulta, el correo repetido y la sede inactiva conservada al editar.

Observaciones que no requirieron cambios:

- Las respuestas de `PUT` y `PATCH` son el usuario ya actualizado; la pantalla las ignora y recarga todo (así recoge las `version` nuevas).
- `SEDE_INACTIVA`, `LIMITE_PLAN_ALCANZADO` y `ULTIMO_ADMINISTRADOR` no traen `detalles` (salvo `SEDE_INACTIVA`, que marca `sedes`): se muestran con el mensaje del backend tal cual.
- La prueba de la pantalla conserva un `GET /api/clinica` simulado de un trabajo anterior que la pantalla ya no usa (no estorba).

---

## 8. Dependencias

Ninguna dependencia nueva. `package.json` y `package-lock.json` no cambiaron.

---

## 9. Decisiones de implementación (por confirmar)

La spec y el plan no dicen lo siguiente; se tomó la opción más simple:

1. **Dos clases `Usuario`.** El `Usuario` de `domain/model/usuarios/` (lo que ve quien administra) es distinto del de `domain/model/identidad/` (lo que hace falta para iniciar sesión). No se unificaron para no tocar M0-001; comparten la tabla `usuario`.
2. **La tarjeta profesional solo se guarda con el rol veterinario.** Con otros roles se descarta (queda nula); si un veterinario deja de serlo, su tarjeta se borra. Con el rol veterinario es obligatoria, también al editar y al reactivar no cambia.
3. **Una sede que no existe en la clínica (o es de otra) responde `DATOS_INVALIDOS`** con `detalles: [{ campo: 'sedes' }]`, no `SEDE_INACTIVA` ni 404: el plan solo define `SEDE_INACTIVA` para sedes inactivas.
4. **Al editar, una sede inactiva que el usuario ya tenía puede conservarse**; asignar una sede inactiva nueva responde `SEDE_INACTIVA`, y si todas las sedes elegidas son inactivas, `SEDE_INACTIVA` con el mensaje «El usuario necesita al menos una sede activa.» (FR-002).
5. **Reactivar a un usuario sin ninguna sede activa responde `USUARIO_SIN_SEDES`** (el código de M0-003, con mensaje «El usuario no tiene ninguna sede activa; asígnele una antes de reactivarlo.»). El plan no lo prevé; pasa si sus sedes se desactivaron mientras estaba inactivo.
6. **Pedir el estado que el usuario ya tiene** responde 200 sin cambios y sin subir la versión (como M0-002 y M0-003). Se comprueba antes la `version` y que el usuario exista; por eso reactivar a uno ya activo no consume cupo.
7. **Restablecer la contraseña no pide `version`** (el contrato no la trae) pero sí sube la versión del usuario, deja autor y hora, limpia el bloqueo por intentos fallidos y funciona con usuarios inactivos. No revoca sesiones vigentes (el token del usuario vale hasta vencer, como al desactivar).
8. **Las respuestas de `PUT` y `PATCH` son el usuario completo** (el plan solo dice «200»), igual que cada elemento de la lista, con un campo extra `actualizadoEn` (ISO 8601 con el offset de la zona de la clínica) para mostrar las fechas en la pantalla (T015). `sedes` son los identificadores de todas las sedes asignadas, activas o no. La lista incluye usuarios activos e inactivos y se ordena por nombre.
9. **`GET /api/usuarios?rol=VETERINARIO` (T007) es de M0-005.** El escenario «aparece en la lista de veterinarios» se prueba con `GET /admin/usuarios?rol=VETERINARIO`.
10. **Orden de revisión al crear:** datos válidos (incluida la tarjeta), correo repetido, sedes y luego cupo. Si se cumplen a la vez correo repetido y falta de cupo, responde `EMAIL_DUPLICADO`. Al editar y cambiar el estado: usuario, versión, datos, sedes y luego las reglas de administrador o cupo.
11. **El último administrador** se protege al desactivarlo o al quitarle el rol `ADMIN_CLINICA`. Un administrador puede desactivarse a sí mismo si hay otro activo. Un administrador inactivo no cuenta como reserva.
12. **El correo no se edita** (el cuerpo del `PUT` no lo admite) y se guarda con `normalizarEmail`. Se compara contra todos los usuarios de la plataforma (también superadministradores), con la comprobación `existeEmail` de M0-002.
13. **Límites de largo** que el plan no fija: nombre ≤ 150 y correo ≤ 254 (los mismos que el administrador de M0-002), tarjeta ≤ 50. Los roles repetidos se descartan.
14. **Un `usuarioId` que no es UUID responde `USUARIO_NO_ENCONTRADO`** (404), como M0-002 y M0-003 con sus identificadores.
15. **Un token sin clínica** (superadministrador) que llegara al caso de uso responde `PROHIBIDO`; el rol ya lo impide en el controller, es solo una defensa.
16. **SQL crudo:** los tres `UPDATE` de `usuario` (datos, estado y contraseña) usan `now()` de la base (FR-007) como en M0-002 y M0-003, y el `SELECT … FOR UPDATE` de la clínica es el de M0-003 (`bloquearFicha`, reutilizado). Los vínculos de `usuario_sede` se reemplazan con Prisma Client (`deleteMany` y `createMany`). El alta crea el usuario con `actualizado_en` de Prisma (`@updatedAt`), que puede diferir milisegundos de `creado_en` (misma salvedad de M0-002). M0-004 no modifica la fila de la clínica (solo la bloquea), así que no actualiza su `actualizado_en`.
17. **Acceso a datos de clínicas y sedes reutilizado:** `UsuariosModule` toma `CLINICA_REPOSITORY_PORT` y `SEDE_REPOSITORY_PORT` de `ClinicasModule` (que ahora los exporta) en vez de crear puertos nuevos para el cupo, el bloqueo y la lista de sedes.
18. **La zona de las fechas de la pantalla es la de la sesión** (la del token): una zona nueva de la clínica se ve desde la siguiente sesión, como en M0-003.

## 10. Lo que no se pudo verificar

- Todo el acceso a datos Prisma de usuarios contra un PostgreSQL real. No se verificó en la práctica el `SELECT … FOR UPDATE` frente a altas o desactivaciones simultáneas, el `UPDATE … roles = $1::text[]` con un arreglo de JavaScript, los `UPDATE … ::uuid`, la traducción real de `P2002` del correo único (se asume que `meta.target` incluye `email`, igual que en M0-002), `roles: { has }` ni `mode: 'insensitive'`. La prueba de integración los cubre y está sin ejecutar. No hubo cambios de esquema, así que no se corrió `prisma validate`.
- La pantalla en un navegador contra el backend vivo: se probó con pruebas del frontend con `fetch` simulado.
- El inicio de sesión de un usuario recién creado con la base real (la prueba e2e usa el acceso a datos en memoria con el módulo real de identidad y bcrypt).
- La lista de veterinarios que consultan los demás módulos (`GET /api/usuarios`): es de M0-005.
