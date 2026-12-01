# Implementación: Consultar datos de plataforma (M0-005, servicio S-M0-01)

**Spec**: [consultar_datos_de_plataforma.md](../1-functional/consultar_datos_de_plataforma.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato**: [S-M0-01-consultar-datos-de-plataforma.md](../2-technical/contracts/S-M0-01-consultar-datos-de-plataforma.md) (manda `docs/contratos-integracion.md` de la raíz)
**Caso de prueba**: [TC-005-consultar-datos-de-plataforma.md](../4-testing/TC-005-consultar-datos-de-plataforma.md)
**Depende de**: [M0-004 Gestionar usuarios y roles](../../004-gestionar-usuarios-y-roles/3-implementation/implementacion.md)
**Rama**: `feature/M0-005-consultar-datos-de-plataforma` (la crea el usuario)

Este documento es el mapa de dónde está el código de M0-005. El código no vive en esta carpeta: sigue la arquitectura hexagonal de la base, repartido por capas en `src/` y `test/`, dentro de la carpeta `usuarios/` de cada capa (el contexto `usuarios` del plan).

> Para encontrar todos los archivos de la feature en VS Code: `Ctrl+Shift+F` y buscar `Feature M0-005`. Los archivos de la base o de features anteriores que esta feature tocó llevan `// Feature M0-005` debajo de sus marcas anteriores.

---

## 1. Recorrido de una petición

Así viaja `GET /api/usuarios?rol=VETERINARIO&sedeId=...` cuando M2 reenvía el token del administrador que usa su pantalla:

```text
HTTP ─► ContextoPeticionMiddleware        correlacionId (X-Correlacion-Id); X-Modulo-Cliente se acepta y no se usa
     ─► JwtAuthGuard                      token RS256 de M0 validado con su clave local
     ─► RolesGuard                        @Roles('ADMIN_CLINICA'): otro rol → 403 PROHIBIDO (sin token → 401 NO_AUTENTICADO)
     ─► ValidationPipe                    ConsultaUsuariosDePlataformaDto: rol obligatorio (uno de los cinco de clínica), sedeId uuid, activo true|false; sin parámetros de más → 400 DATOS_INVALIDOS
     ─► ConsultarDatosDePlataformaController   solo traduce HTTP ('true'/'false' → boolean)
     ─► ConsultarDatosDePlataformaService      (caso de uso)
          ├─ clinicaIdDe(actor)    la clínica es la del token (NFR-002); un token sin clínica → 403
          ├─ valida el rol         sin rol o con uno que no existe → DATOS_INVALIDOS (nunca la lista completa)
          └─ UsuarioRepositoryPort.listarPorRol(clinicaId, { rol, sedeId?, activo = true })
                SELECT con clinica_id + roles has + activo (+ usuario_sede), por nombre, sin paginar
     ─► ResumenUsuario.desde(usuario)   solo los campos del contrato
◄─── 200 { items: [ { usuarioId, nombre, email, roles, sedes, tarjetaProfesional, activo } ] }
```

- **Solo lectura (BR-001).** El controller solo tiene tres `@Get`; el caso de uso no abre transacciones ni escribe. Cualquier otro método en `/api/...` responde 404 (ruta inexistente).
- **La clínica sale del token (NFR-002, SC-002).** Ningún parámetro la cambia (un `clinicaId` en la consulta es 400). Pedir la `sedeId` de otra clínica devuelve la lista vacía: el acceso a datos filtra siempre por `clinica_id`.
- **Sin datos de acceso (FR-003).** `ResumenUsuario` solo tiene los campos del contrato y el acceso a datos nunca selecciona la contraseña, los intentos ni el bloqueo (`SELECCION` de M0-004).
- **Quién consulta.** `GET /api/usuarios` es solo de `ADMIN_CLINICA` (M2 usa el token del administrador; no hay credencial de servicio). `GET /api/sedes` y `GET /api/clinica` son de cualquiera de los cinco roles de la clínica. El superadministrador no pertenece a una clínica: recibe 403 (ver decisión 2).
- **Los usuarios inactivos** solo salen con `activo=false` (caso límite); sin el parámetro o con `activo=true` solo salen los activos.
- **Las sedes** salen por nombre con `activa` opcional como filtro; `telefono` es texto o `null`.

---

## 2. Archivos por capa

### Dominio: reglas de negocio puras (sin NestJS ni Prisma)

| Archivo | Qué hace | Requisito |
|---|---|---|
| [resumen-usuario.ts](../../../src/domain/model/usuarios/resumen-usuario.ts) | `ResumenUsuario` inmutable: solo identidad, nombre, correo, roles, sedes, tarjeta y estado; exige identidad y al menos un rol; `desde(usuario)` copia solo esos campos | FR-003, FR-004 |
| [consultar-datos-de-plataforma.use-case.ts](../../../src/domain/ports/in/usuarios/consultar-datos-de-plataforma.use-case.ts) | Puerto de entrada con las tres consultas y la forma exacta de cada respuesta | FR-001, FR-002, FR-004 |
| [usuario.repository.port.ts](../../../src/domain/ports/out/usuarios/usuario.repository.port.ts) (de M0-004) | Agrega `listarPorRol(clinicaId, { rol, sedeId?, activo })`: lista completa, sin paginar | FR-001 |

Los puertos de salida de sedes y de clínicas (`SedeRepositoryPort.listar`, `ClinicaRepositoryPort.buscarFicha`) son los de M0-003 y M0-002: no se duplicó ninguno.

### Aplicación: caso de uso

| Archivo | Qué hace | Requisito |
|---|---|---|
| [consultar-datos-de-plataforma.service.ts](../../../src/application/services/usuarios/consultar-datos-de-plataforma.service.ts) | `consultarUsuarios` (rol obligatorio, `activo` por defecto `true`), `consultarSedes` (filtro `activa`; ciudad y dirección sin dato salen vacías) y `consultarClinica`. Toma la clínica del token | FR-001, FR-002, FR-004, NFR-002 |

### Infraestructura: adaptadores

| Archivo | Qué hace | Requisito |
|---|---|---|
| [consultar-datos-de-plataforma.controller.ts](../../../src/infrastructure/adapters/in/http/usuarios/consultar-datos-de-plataforma.controller.ts) | `GET /api/usuarios` (`@Roles('ADMIN_CLINICA')`), `GET /api/sedes` y `GET /api/clinica` (los cinco roles de clínica); Swagger con rol, cabeceras, ejemplo y errores | T011 a T013, T017 |
| [consultar-datos-de-plataforma.dto.ts](../../../src/infrastructure/adapters/in/http/usuarios/consultar-datos-de-plataforma.dto.ts) | Consultas (`rol`, `sedeId`, `activo`, `activa`) y respuestas con los nombres y tipos del contrato | FR-004 |
| [prisma-usuario.repository.ts](../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository.ts) (de M0-004) | `listarPorRol`: `clinicaId` + `roles: { has }` + `activo` (+ `sedes: { some }`), por nombre y sin paginar; sin SQL crudo | T005, NFR-002 |
| [usuarios.module.ts](../../../src/infrastructure/config/usuarios.module.ts) (de M0-004) | Registra el controller y el caso de uso con los puertos de clínicas, sedes y usuarios que ya estaban | T002 |

### Archivos de la base y de features anteriores que esta feature tocó

| Archivo | Cambio |
|---|---|
| [usuario.repository.port.ts](../../../src/domain/ports/out/usuarios/usuario.repository.port.ts) y [prisma-usuario.repository.ts](../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository.ts) | Método `listarPorRol` y `FiltroUsuariosPorRol` (aditivo; no cambia nada de M0-004) |
| [usuarios.module.ts](../../../src/infrastructure/config/usuarios.module.ts) | Un controller y un caso de uso más |
| [README.md](../../../README.md) | Sección «Consultar datos de plataforma (M0-005)» |
| `test/support/usuarios-memoria.ts` | `listarPorRol` en el acceso a datos en memoria |
| `test/architecture/marca-y-aislamiento.spec.ts` | La regla de marca de M0-004 deja de reclamar los archivos nacidos en M0-005 y se agregan cinco pruebas de M0-005 |
| [docs/plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) | T013 marcada: la barra de sede activa del frontend |

### Base de datos

M0-005 **no crea tablas ni migración**: usa `usuario`, `usuario_sede`, `sede` y `clinica`. No hizo falta un índice nuevo: `usuario(clinica_id)` y `usuario_sede(sede_id)` ya existen y una clínica tiene decenas de usuarios.

### Frontend

M0-005 no tiene pantalla propia. Sí completa la tarea pendiente T013 del plan base: la barra de sede activa.

| Archivo | Qué hace |
|---|---|
| [api/plataforma.ts](../../../frontend/src/api/plataforma.ts) | `consultarSedesActivas()` → `GET /api/sedes?activa=true`; `consultarClinicaActual()` (de antes) ya usaba `GET /api/clinica` con los campos del contrato |
| [auth/sedeActiva.ts](../../../frontend/src/auth/sedeActiva.ts) | Sede activa guardada en `sessionStorage`; `sedesElegibles` (activas de la clínica que están en el claim `sedes`, las únicas que `SedeGuard` acepta en `X-Sede-Id`) y `sedeInicial` (la guardada si sigue siendo elegible; si no, la primera) |
| [components/layout/SedeActiva.tsx](../../../frontend/src/components/layout/SedeActiva.tsx) | Con una sede la muestra; con varias, un selector «Sede activa» |
| [components/layout/AppLayout.tsx](../../../frontend/src/components/layout/AppLayout.tsx) | Consulta las sedes al entrar (el superadministrador no, no tiene clínica) y muestra la barra bajo el nombre de la clínica; si la consulta falla, la barra lateral sigue sin la sede |
| [auth/session.ts](../../../frontend/src/auth/session.ts) | Al cerrar la sesión también se borra la sede activa |
| `components/layout/SedeActiva.test.tsx` | Siete pruebas (ver §3) |

La sede elegida queda disponible para los otros módulos (`leerSedeActiva()`), y el cliente HTTP ya manda `X-Sede-Id` cuando se le pasa `sedeId`. Las pantallas de M0 (clínicas, sedes, usuarios) no la usan: sus operaciones no son de una sede.

Se revisó que `consultarClinicaActual()` y las pantallas que simulan `GET /api/clinica` usen los campos del contrato (`nombreComercial`, `plan`): coinciden. No se tocaron las pantallas de otras features.

---

## 3. Pruebas

| Archivo | Qué comprueba | Cómo correrla |
|---|---|---|
| [consultar-datos-de-plataforma.service.spec.ts](../../../test/unit/usuarios/consultar-datos-de-plataforma.service.spec.ts) | El caso de uso con puertos en memoria (11): los tres escenarios, los dos casos límite, FR-002, FR-003, token sin clínica y `ResumenUsuario` | `npm test` |
| [consultar-datos-de-plataforma.infraestructura.spec.ts](../../../test/unit/usuarios/consultar-datos-de-plataforma.infraestructura.spec.ts) | `listarPorRol` con un cliente Prisma falso (filtro por clínica, sin paginar, sin contraseña) y la validación de los parámetros de consulta (5) | `npm test` |
| [marca-y-aislamiento.spec.ts](../../../test/architecture/marca-y-aislamiento.spec.ts) | Cinco pruebas nuevas: marca de M0-005 y de lo tocado, solo lectura (tres `@Get`, sin escritura ni transacción), sin campos de acceso y sin logs | `npm test` |
| [s-m0-01.e2e-spec.ts](../../../test/contract/s-m0-01.e2e-spec.ts) | **Prueba de contrato** (21) y escenarios de punta a punta con los módulos reales de identidad, clínicas y usuarios: lee los campos, tipos y errores de `docs/contratos-integracion.md` y exige que cada respuesta tenga exactamente esos campos con esos tipos (incluido `items[].telefono`), compara la copia del contrato del módulo con el documento común, prueba los roles de cada endpoint, los escenarios de la spec, los casos límite, OpenAPI y p95 < 200 ms | `npm run test:e2e` |
| [consultar-datos-de-plataforma.repository.spec.ts](../../../test/integration/usuarios/consultar-datos-de-plataforma.repository.spec.ts) | PostgreSQL real (5): `roles has` sobre `text[]`, vínculo con la sede, estado, aislamiento entre clínicas con el verificador de filtro por clínica | `npm test` con `TEST_DATABASE_URL` |
| `frontend/src/components/layout/SedeActiva.test.tsx` | La barra de sede (7): una sede, varias con selector y memoria, sede guardada que ya no es elegible, falla de la consulta, superadministrador sin consulta, cierre de sesión y las dos funciones de elección | `npm test` en `frontend/` |

La prueba de contrato está en `test/contract/` con el nombre `s-m0-01.e2e-spec.ts` (el plan decía `s-m0-01.contract-spec.ts`, un nombre que ni `npm test` ni `npm run test:e2e` recogen) porque necesita la app completa y por eso la corre `npm run test:e2e`.

Resultado de la última corrida (cifras de la salida de Jest y Vitest):

| Comando | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 590 pasan, 73 omitidas (integración sin `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`); frente a las 569 y 68 de M0-004, son 21 que pasan y 5 omitidas nuevas |
| `npm run test:e2e` | 216 pasan (21 de `test/contract/s-m0-01.e2e-spec.ts`); eran 195 |
| `npm run build` | compila |
| `frontend`: `npm run build` y `npm test` | compila; 71 pruebas pasan (eran 64) |

La prueba de integración está escrita y compila, pero se omite sin base de datos: **no se ejecutó contra PostgreSQL**. Para correrla, con la base de pruebas creada y las migraciones aplicadas:

```bash
DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npm test -- consultar-datos-de-plataforma.repository
```

La prueba borra los datos de la base que se le indique (`TRUNCATE`): usa una base solo para pruebas.

### Pruebas que detectan el fallo

Para tres reglas críticas se rompió la regla a propósito, se corrieron las pruebas, se vio que fallaban y se restauró el código (comprobado con `diff` contra la copia):

| Regla | Cómo se rompió | Pruebas que fallaron | Resultado |
|---|---|---|---|
| Los inactivos solo salen si se piden (caso límite) | `activo: filtro.activo ?? true` cambiado a `?? false` en el caso de uso | 4 unitarias («Veterinarios de una sede», «Otra clínica», «los usuarios inactivos solo aparecen si se piden expresamente», «FR-003…») y 6 de contrato («GET /api/usuarios…», «Veterinarios de una sede», «Otra clínica», «FR-003», «un cambio hecho en M0-003/M0-004…» y «Los usuarios inactivos solo aparecen…») | Detectada; código restaurado |
| Sin rol no hay lista (caso límite) | Quitada la validación del rol en el caso de uso y hecho opcional `rol` en el DTO | 1 unitaria («sin rol (o con un rol que no existe)…») y 2 de contrato («403 PROHIBIDO… y 400 DATOS_INVALIDOS sin rol» y «Sin rol, la consulta de usuarios se rechaza…») | Detectada; código restaurado |
| Aislamiento por clínica (NFR-002, SC-002) | Quitado `clinicaId` del `where` de `listarPorRol` en el acceso a datos Prisma | 2 unitarias de infraestructura («siempre filtra por la clínica…» y «con sede agrega el vínculo…»). Las e2e y las del caso de uso no lo ven: usan acceso a datos en memoria; solo la prueba de integración (sin ejecutar) y el verificador de filtro por clínica lo detectarían con PostgreSQL | Detectada; código restaurado |

---

## 4. Trazabilidad: requisito, código y prueba

| Requisito | Dónde se cumple | Dónde se prueba |
|---|---|---|
| FR-001 Usuarios por rol (obligatorio), sede y estado, solo para el administrador | `GET /api/usuarios` con `@Roles('ADMIN_CLINICA')`; `consultarUsuarios`; `listarPorRol` | contrato «GET /api/usuarios…», «Veterinarios de una sede», «roles: … solo el administrador consulta usuarios»; unitarias; integración |
| FR-002 Sedes (nombre, ciudad, dirección, teléfono si lo tienen) y datos de la clínica a cualquier usuario de la clínica | `GET /api/sedes` y `GET /api/clinica` con los cinco roles | contrato «GET /api/sedes…», «GET /api/clinica…», «FR-002…», «Datos de la clínica…», «roles…» |
| FR-003 Sin contraseñas, intentos ni bloqueo | `ResumenUsuario`; `SELECCION` sin esos campos | contrato «FR-003…» (usuario bloqueado de verdad); unitaria; arquitectura «FR-003…» |
| FR-004 Forma acordada con los demás módulos | DTOs y casos de uso con los campos del contrato | contrato «GET … exactamente los campos y tipos del contrato» (los tres), «la copia… coinciden», «el documento define…» |
| BR-001 Solo lectura | Tres `@Get`; sin escritura | contrato «BR-001…»; arquitectura «BR-001…» |
| NFR-001 Rendimiento p95 < 200 ms | Una consulta por petición, índices existentes | contrato «NFR-001 · Rendimiento» (en memoria; ver §6) |
| NFR-002 / SC-002 Aislamiento por clínica | La clínica sale del token; el acceso a datos filtra por ella | contrato «Otra clínica…»; unitarias; integración |
| SC-001 El 100% de las respuestas cumple el contrato | Prueba de contrato | contrato «GET … exactamente los campos y tipos del contrato», 401, 403 y 400 |
| Caso límite: sin rol se rechaza | `consultarUsuarios` y `ConsultaUsuariosDePlataformaDto` | contrato «Sin rol…»; unitaria |
| Caso límite: inactivos solo si se piden | `activo ?? true` | contrato «Los usuarios inactivos…»; unitaria |

---

## 5. Estado de las tareas del plan

19 de 22 tareas del [plan](../2-technical/plan.md) están marcadas `[x]`. Quedan sin marcar:

| Tarea | Motivo |
|---|---|
| T001 | Crear la rama la ejecuta el usuario |
| T005 | Los adaptadores Prisma y su prueba con un cliente falso están hechos; la prueba de integración de aislamiento está escrita pero se omite sin `TEST_DATABASE_URL` (no se ejecutó contra PostgreSQL) |
| T019 | Mismo motivo: el aislamiento está probado en memoria, con el cliente falso y con el verificador, pero la prueba de integración con PostgreSQL no se ejecutó |

T018 (p95 < 200 ms) está marcada con una salvedad: se midió con acceso a datos en memoria. T014 (M2 reenvía el token del administrador) se comprueba del lado de M0: el endpoint acepta el token del administrador y rechaza a los demás roles; el cliente de M2 es de M2-001.

Del [plan base](../../../docs/plan-tecnico-base.md) se marcó **T013** (la barra de sede activa del frontend, que dependía de `GET /api/sedes`). T018 del plan base (la feature M0-005 completa) sigue sin marcar por los tres puntos de arriba.

---

## 6. Cómo mostrarlo funcionando

Pasos completos en el [README](../../../README.md). En resumen, con PostgreSQL arriba y las migraciones aplicadas (no hay migración nueva):

1. `npm run seed` y `npm run start:dev`; en <http://localhost:3000/docs> iniciar sesión como superadministrador y registrar una clínica (`POST /admin/clinicas`).
2. Iniciar sesión como su administrador, **Authorize** con su token y crear un veterinario con `POST /admin/usuarios`.
3. `GET /api/usuarios?rol=VETERINARIO` lista los veterinarios activos; con `sedeId` solo los de esa sede; con `activo=false`, los inactivos; sin `rol`, `400 DATOS_INVALIDOS`.
4. `GET /api/sedes` y `GET /api/clinica` con el token de cualquier usuario de la clínica (por ejemplo, el del veterinario recién creado).
5. El frontend: `npm run dev` en `frontend/`, iniciar sesión y ver la «Sede activa» en la barra lateral.

---

## 7. Dependencias

Ninguna dependencia nueva. `package.json` y `package-lock.json` no cambiaron.

---

## 8. Decisiones de implementación (por confirmar)

La spec y el plan no dicen lo siguiente; se tomó la opción más simple:

1. **`ciudad` y `direccion` sin dato salen como texto vacío (`""`)**, no `null`. El contrato las declara `string` (solo `telefono` es `string|null`), pero en la base son opcionales. Si M2 prefiere `null`, se cambia el contrato y una línea del caso de uso.
2. **`GET /api/sedes` y `GET /api/clinica` los consultan los cinco roles de una clínica; el superadministrador recibe 403 `PROHIBIDO`.** El contrato dice `CUALQUIER_ROL`, pero el superadministrador no tiene clínica y no hay datos que devolverle. Quien tiene token de una clínica entra siempre.
3. **`GET /api/usuarios` devuelve la lista completa, sin paginar y sin `pagina`/`total`**, como el contrato (solo `items`). Se ordena por nombre. Una clínica tiene decenas de usuarios.
4. **`rol` solo admite los cinco roles de una clínica** (no `SUPERADMIN`): otro valor responde `DATOS_INVALIDOS`, igual que un `rol` ausente. `sedeId` debe ser un uuid; una sede que no es de la clínica no se rechaza: devuelve la lista vacía (no revela si existe).
5. **El mensaje de `DATOS_INVALIDOS` es el global de la base** («Uno o más campos no cumplen las reglas; ver `detalles`.»), no el texto de la columna «Cuándo» del contrato («Uno o más datos no cumplen las reglas; revise los campos marcados.»). Los de `NO_AUTENTICADO` y `PROHIBIDO` sí coinciden. Se tomó la columna «Cuándo» como descripción y no como el mensaje exacto; para igualarlos habría que cambiar el mensaje global de toda la plataforma (todas las features de M0 y el frontend). Por confirmar con quien mantiene el contrato.
6. **Parámetros desconocidos se rechazan (400)**, también `clinicaId`: es la regla global del `ValidationPipe` de la base y evita que alguien crea que puede cambiar de clínica.
7. **Se agregó `listarPorRol` al puerto de usuarios de M0-004** en vez de reutilizar `listar` (paginada, con tope de página). Es aditivo: M0-004 no cambió.
8. **La barra de sede está en la barra lateral de M0**, no en una barra superior: así está hecho el diseño del layout de M0. Muestra las sedes activas de la clínica que están en las sedes del usuario; si no hay ninguna elegible, no se muestra.
9. **`X-Modulo-Cliente` se acepta pero no se usa** (el servidor no restringe por cliente). `X-Correlacion-Id` se conserva y se devuelve.
10. **El nombre de la prueba de contrato es `s-m0-01.e2e-spec.ts`** (ver §3).

## 9. Lo que no se pudo verificar

- Todo el acceso a datos Prisma de esta feature contra un PostgreSQL real: `roles: { has }` sobre `text[]`, `sedes: { some }` y el orden por nombre (con la intercalación de la base). La prueba de integración está escrita y sin ejecutar. No hubo cambios de esquema, así que no se corrió `prisma validate`.
- El p95 < 200 ms con PostgreSQL: lo medido es la capa HTTP y el caso de uso con acceso a datos en memoria.
- Que M2 consuma el servicio (M2-001): el contrato se probó del lado de M0.
- La barra de sede en un navegador contra el backend vivo: se probó con pruebas del frontend con `fetch` simulado.
