# Implementación: Iniciar sesión (M0-001)

**Spec**: [iniciar_sesion.md](../1-functional/iniciar_sesion.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-001-iniciar-sesion.md](../4-testing/TC-001-iniciar-sesion.md)
**Rama**: `feature/M0-001-iniciar-sesion` (la crea el usuario)

Este documento es el mapa de dónde está el código de M0-001. El código no vive en esta carpeta: sigue la arquitectura hexagonal de la base, así que está repartido por capas en `src/` y `test/`, dentro de la carpeta `identidad/` de cada capa.

> Para encontrar todos los archivos de la feature en VS Code: `Ctrl+Shift+F` y buscar `Feature M0-001`. Los archivos de la base que esta feature tocó llevan `// Feature BASE` en la primera línea y `// Feature M0-001` debajo.

---

## 1. Recorrido de una petición

Así viaja `POST /auth/login` con `{ "email": "ana@patitas.co", "contrasena": "..." }` por las capas:

```text
HTTP ─► ContextoPeticionMiddleware        correlacionId (X-Correlacion-Id)
     ─► JwtAuthGuard / RolesGuard         la ruta es @Publico(): no exige token
     ─► ValidationPipe                    email y contrasena como texto, sin campos de más  → 400 DATOS_INVALIDOS
     ─► IniciarSesionController           solo traduce HTTP
     ─► IniciarSesionService              (caso de uso)
          ├─ normaliza el correo (minúsculas, sin espacios)
          ├─ TransaccionPort.ejecutar ──► una transacción:
          │     UsuarioIdentidadRepositoryPort.bloquearPorEmail   SELECT … FOR UPDATE + usuario, clínica y sedes activas
          │     ¿no existe?      → compara contra un hash falso (mismo tiempo)         → CREDENCIALES_INVALIDAS
          │     ¿bloqueado?      → ni compara la contraseña                            → USUARIO_BLOQUEADO
          │     HasheadorContrasenaPort.comparar (bcrypt, tiempo constante)
          │     ¿incorrecta?     → suma el intento (el 5.º bloquea 15 min) y lo guarda → CREDENCIALES_INVALIDAS / USUARIO_BLOQUEADO
          │     ¿inactivo?                                                             → USUARIO_INACTIVO
          │     ¿clínica suspendida?                                                   → CLINICA_SUSPENDIDA
          │     reinicia el conteo y crea la SesionNavegador (8 h)
          ├─ lanza el error (si hubo) DESPUÉS de confirmar la transacción
          └─ EmisorTokenPort.emitir ───► JWT RS256 de 60 min, kid en la cabecera
     ─► el controller fija la cookie vet_sso (httpOnly, Secure, SameSite=Lax)
◄─── 200 { tokenAcceso, tipo: "Bearer", expiraEn, usuario: { usuarioId, nombre, clinicaId, roles, sedes, debeCambiarContrasena } }
```

Los rechazos NO se lanzan dentro de la transacción: revertirían el intento fallido que acaba de contarse y el bloqueo nunca llegaría a 5. El caso de uso devuelve el rechazo como resultado y lo lanza al salir. Cualquier error pasa por el `FiltroExcepciones` global, que lo convierte a `ErrorApi` y nunca responde 5xx.

El recorrido de la validación en otro módulo es más corto: el módulo descarga `GET /.well-known/jwks.json` una vez (jwks-rsa lo guarda en caché), elige la clave por el `kid` del token y valida firma y `exp` sin volver a llamar a M0.

---

## 2. Archivos por capa

### Dominio: reglas de negocio puras (sin NestJS ni Prisma)

| Archivo | Qué hace | Requisito |
|---|---|---|
| [usuario.ts](../../../src/domain/model/identidad/usuario.ts) | Usuario de identidad, inmutable: bloqueo tras 5 fallos (15 min), reinicio del conteo, quién puede ingresar | FR-002, FR-003 |
| [contrasena-policy.ts](../../../src/domain/model/identidad/contrasena-policy.ts) | Política: 10 caracteres, una letra y un número | FR-006 |
| [email.ts](../../../src/domain/model/identidad/email.ts) | Normaliza el correo | caso límite 1 |
| [sesion-navegador.ts](../../../src/domain/model/identidad/sesion-navegador.ts) | Sesión de navegador de 8 horas, revocable | FR-005, entidad clave |
| [codigo-autorizacion.ts](../../../src/domain/model/identidad/codigo-autorizacion.ts) | Código de un solo uso de 60 s (solo existe su hash) | FR-005 |
| [apps-permitidas.ts](../../../src/domain/model/identidad/apps-permitidas.ts) | Lista de apps de retorno: se compara el origen, no un prefijo de texto | BR-002 |
| [respuesta-sesion.ts](../../../src/domain/model/identidad/respuesta-sesion.ts) | Tipos de la sesión, los claims del JWT y el JWKS | FR-001, FR-004 |
| Errores en `src/domain/errors/`: [credenciales-invalidas](../../../src/domain/errors/credenciales-invalidas.error.ts), [usuario-bloqueado](../../../src/domain/errors/usuario-bloqueado.error.ts), [usuario-inactivo](../../../src/domain/errors/usuario-inactivo.error.ts), [clinica-suspendida](../../../src/domain/errors/clinica-suspendida.error.ts), [contrasena-debil](../../../src/domain/errors/contrasena-debil.error.ts), [contrasena-actual-incorrecta](../../../src/domain/errors/contrasena-actual-incorrecta.error.ts), [volver-a-no-permitido](../../../src/domain/errors/volver-a-no-permitido.error.ts), [codigo-autorizacion-invalido](../../../src/domain/errors/codigo-autorizacion-invalido.error.ts) | Los ocho códigos de la feature con el HTTP y el mensaje exactos del plan | FR-002, FR-003, FR-005, FR-006 |
| Puertos de entrada en [ports/in/identidad/](../../../src/domain/ports/in/identidad/) | `IniciarSesion`, `ConsultarUsuarioActual`, `ObtenerJwks`, `AutorizarApp`, `CanjearCodigo`, `CerrarSesion`, `CambiarContrasena` | FR-001 a FR-007 |
| Puertos de salida en [ports/out/identidad/](../../../src/domain/ports/out/identidad/) | Acceso a datos de usuario, `sesion_sso` y `codigo_autorizacion`; hash de contraseña, emisor de token, reloj y generador de secretos | FR-008 |

### Aplicación: casos de uso

| Archivo | Qué hace | Requisito |
|---|---|---|
| [iniciar-sesion.service.ts](../../../src/application/services/identidad/iniciar-sesion.service.ts) | El recorrido de la sección 1 | FR-001 a FR-003, FR-008 |
| [emitir-sesion.ts](../../../src/application/services/identidad/emitir-sesion.ts) | Arma los claims y la respuesta de sesión (la comparten el login y el canje) | FR-001, BR-001 |
| [consultar-usuario-actual.service.ts](../../../src/application/services/identidad/consultar-usuario-actual.service.ts) | `GET /auth/yo` | FR-007 |
| [obtener-jwks.service.ts](../../../src/application/services/identidad/obtener-jwks.service.ts) | `GET /.well-known/jwks.json` | FR-004 |
| [autorizar-app.service.ts](../../../src/application/services/identidad/autorizar-app.service.ts) | `GET /auth/autorizar`: valida la URL, comprueba la sesión de navegador y crea el código | FR-005, BR-002 |
| [canjear-codigo.service.ts](../../../src/application/services/identidad/canjear-codigo.service.ts) | `POST /auth/token`: consume el código y emite la sesión de la app | FR-005 |
| [cerrar-sesion.service.ts](../../../src/application/services/identidad/cerrar-sesion.service.ts) | `POST /auth/cerrar-sesion` | caso límite 4 |
| [cambiar-contrasena.service.ts](../../../src/application/services/identidad/cambiar-contrasena.service.ts) | `POST /auth/cambiar-contrasena` | FR-006, FR-008 |

### Infraestructura: adaptadores

| Archivo | Qué hace | Requisito |
|---|---|---|
| [iniciar-sesion.controller.ts](../../../src/infrastructure/adapters/in/http/identidad/iniciar-sesion.controller.ts) | `POST /auth/login`, `GET /auth/yo`, `POST /auth/cerrar-sesion`, `POST /auth/cambiar-contrasena` | FR-001, FR-006, FR-007 |
| [sso.controller.ts](../../../src/infrastructure/adapters/in/http/identidad/sso.controller.ts) | `GET /auth/autorizar` (302) y `POST /auth/token` | FR-005 |
| [jwks.controller.ts](../../../src/infrastructure/adapters/in/http/identidad/jwks.controller.ts) | `GET /.well-known/jwks.json` | FR-004 |
| [identidad.dto.ts](../../../src/infrastructure/adapters/in/http/identidad/identidad.dto.ts) | Cuerpos y respuestas (validación y Swagger) | T046 |
| [cookie-sesion-navegador.ts](../../../src/infrastructure/adapters/in/http/identidad/cookie-sesion-navegador.ts) | Cookie `vet_sso`: httpOnly, Secure, SameSite=Lax, 8 h; lectura sin dependencias nuevas | NFR-001 |
| [usuario-actual.decorator.ts](../../../src/infrastructure/adapters/in/http/identidad/usuario-actual.decorator.ts) | `@UsuarioActual()`: el usuario que dejó el guard | |
| [prisma-usuario-identidad.repository.ts](../../../src/infrastructure/adapters/out/persistence/identidad/prisma-usuario-identidad.repository.ts) | `FOR UPDATE` por correo; el resto filtra por `clinicaId` | T010, T021 |
| [prisma-sesion-sso.repository.ts](../../../src/infrastructure/adapters/out/persistence/identidad/prisma-sesion-sso.repository.ts) | Crear, buscar y revocar la sesión de navegador | FR-005 |
| [prisma-codigo-autorizacion.repository.ts](../../../src/infrastructure/adapters/out/persistence/identidad/prisma-codigo-autorizacion.repository.ts) | Consumir el código con un único `UPDATE` atómico | FR-005 |
| [busquedas-previas-a-la-autenticacion.ts](../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion.ts) | Las cuatro consultas que no conocen la clínica y el verificador de pruebas deja pasar | T010 |
| [hasheador-bcrypt.ts](../../../src/infrastructure/adapters/out/security/hasheador-bcrypt.ts) | bcrypt costo 10, comparación en tiempo constante, comparación falsa para correos inexistentes | NFR-001, FR-008 |
| [emisor-token-jose.ts](../../../src/infrastructure/adapters/out/security/emisor-token-jose.ts) | Firma RS256 con `jose` (kid en la cabecera) y arma el JWKS | FR-001, FR-004 |
| [generador-secretos-crypto.ts](../../../src/infrastructure/adapters/out/security/generador-secretos-crypto.ts) | uuid, código de 256 bits y SHA-256 | FR-005 |
| [reloj-sistema.ts](../../../src/infrastructure/adapters/out/sistema/reloj-sistema.ts) | Reloj (se sustituye en las pruebas) | |
| [entorno-identidad.ts](../../../src/infrastructure/config/entorno-identidad.ts) | Valida `JWT_PRIVATE_KEY_PEM`, `JWT_KID`, `JWT_PREVIOUS_*`, `APPS_PERMITIDAS`, `URL_LOGIN`: sin clave privada la app no arranca | T004 |
| [identidad.module.ts](../../../src/infrastructure/config/identidad.module.ts) | Cablea cada puerto con su adaptador y cada caso de uso (regla 4) | T003 |

### Archivos de la base que esta feature tocó

| Archivo | Cambio |
|---|---|
| [app.module.ts](../../../src/app.module.ts) | Importa `IdentidadModule` |
| [jwt.estrategia.ts](../../../src/infrastructure/auth/jwt.estrategia.ts) · [proveedor-clave-jwt.ts](../../../src/infrastructure/auth/proveedor-clave-jwt.ts) | M0 valida sus propios tokens con sus claves públicas locales elegidas por `kid` (vigente y anterior), sin consultarse a sí mismo. Sin esas claves todo funciona como antes (JWKS o PEM) |
| [prisma.service.ts](../../../src/infrastructure/adapters/out/persistence/prisma.service.ts) · [verificador-filtro-clinica.ts](../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica.ts) | Punto de extensión `BUSQUEDAS_SIN_CLINICA`: las consultas declaradas como previas a la autenticación no exigen `clinicaId`; todas las demás siguen exigiéndolo |
| [errores-globales.ts](../../../src/domain/errors/errores-globales.ts) | Mensaje de `NO_AUTENTICADO`: «Su sesión no es válida o venció; inicie sesión de nuevo.» (el de `contratos-integracion.md`) |
| [schema.prisma](../../../prisma/schema.prisma) | Modelos de la base (`Clinica`, `Sede`, `Usuario`, `UsuarioSede`) y de la feature (`SesionSso`, `CodigoAutorizacion`) |
| [package.json](../../../package.json) | Scripts `claves:dev` y `seed`, y `prisma.seed` |
| [.env.example](../../../.env.example) | Variables de M0-001 con valores de ejemplo evidentes |
| [README.md](../../../README.md) | Cómo generar claves, sembrar el superadministrador y usar `token:dev` |
| `test/architecture/*.spec.ts` · `test/e2e/app-completa.e2e-spec.ts` | Marca de feature de M0, `identidad.module.ts` entre los lectores de `process.env`, la app completa con la clave de M0 |

### Base de datos

| Archivo | Qué hace |
|---|---|
| [20261126000000_base/migration.sql](../../../prisma/migrations/20261126000000_base/migration.sql) | `clinica`, `sede`, `usuario`, `usuario_sede` con sus CHECK (roles, correo normalizado, tarjeta profesional del veterinario, clínica nula solo para SUPERADMIN) y el índice único de sede por `lower(nombre)` |
| [20261126000100_iniciar_sesion/migration.sql](../../../prisma/migrations/20261126000100_iniciar_sesion/migration.sql) | `sesion_sso` y `codigo_autorizacion` |

### Scripts

| Archivo | Qué hace |
|---|---|
| [generar-claves.ts](../../../scripts/generar-claves.ts) | `npm run claves:dev`: par RSA en `.claves-dev/` (ignorada por git) y las líneas del `.env` |
| [sembrar-superadmin.ts](../../../scripts/sembrar-superadmin.ts) | `npm run seed`: superadministrador inicial con `SEED_SUPERADMIN_EMAIL` y `SEED_SUPERADMIN_PASSWORD` (idempotente) |
| [token-dev.ts](../../../scripts/token-dev.ts) | Ya existía en la base; documentado en el README (T005) |

---

## 3. Pruebas

| Archivo | Qué comprueba | Cómo correrla |
|---|---|---|
| [dominio.spec.ts](../../../test/unit/identidad/dominio.spec.ts) | Política de contraseña, correo, bloqueo del usuario, sesión de navegador, código y lista de apps | `npm test` |
| [casos-de-uso.spec.ts](../../../test/unit/identidad/casos-de-uso.spec.ts) | Los siete casos de uso con puertos en memoria (incluye que el intento fallido persiste) | `npm test` |
| [infraestructura.spec.ts](../../../test/unit/identidad/infraestructura.spec.ts) | bcrypt, firma con jose y JWKS, cookie, entorno, claves locales del guard, verificador de aislamiento, mapeo de filas | `npm test` |
| [scripts.spec.ts](../../../test/unit/identidad/scripts.spec.ts) | `generar-claves` y la semilla del superadministrador | `npm test` |
| [marca-y-aislamiento.spec.ts](../../../test/architecture/marca-y-aislamiento.spec.ts) · [capas.spec.ts](../../../test/architecture/capas.spec.ts) | Marca `Feature M0-001`, capas, y que el código de identidad no escribe en logs (FR-008) | `npm test` |
| [iniciar-sesion.e2e-spec.ts](../../../test/e2e/iniciar-sesion.e2e-spec.ts) | Todos los escenarios de la spec contra la app con el módulo real de identidad y acceso a datos en memoria; otro módulo valida con el JWKS de M0 | `npm run test:e2e` |
| [app-completa.e2e-spec.ts](../../../test/e2e/app-completa.e2e-spec.ts) | El `AppModule` real arranca con identidad cableada y no arranca sin clave privada | `npm run test:e2e` |
| [iniciar-sesion.repository.spec.ts](../../../test/integration/identidad/iniciar-sesion.repository.spec.ts) | PostgreSQL real: `FOR UPDATE` con intentos simultáneos, canje atómico, aislamiento por clínica y restricciones de la migración | `npm test` con `TEST_DATABASE_URL` |
| `frontend/src/**/*.test.ts(x)` | Pantalla de login, cambio de contraseña, paso del SSO y validaciones | `npm test` en `frontend/` |

Los apoyos de las pruebas están en [identidad-memoria.ts](../../../test/support/identidad-memoria.ts) y [app-identidad.ts](../../../test/support/app-identidad.ts).

En Windows, Jest omite la comprobación de permisos Unix de la clave privada. La reutilización del par se prueba en todos los sistemas.

Resultado de la última corrida (cifras de la salida de Jest y Vitest):

| Comando | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm run lint` | sin errores |
| `npm test` | 372 pasan, 41 omitidas (integración sin `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`) |
| `npm run test:e2e` | 105 pasan (46 de `iniciar-sesion.e2e-spec.ts`) |
| `npm run build` | compila |
| `frontend`: `npm run build` y `npm test` | compila; 58 pruebas pasan |

La prueba de integración está escrita y compila, pero se omite sin base de datos: **no se ejecutó contra PostgreSQL**. Para correrla, con la base `plataforma_test` creada y las migraciones aplicadas:

```bash
DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/plataforma_test npm test -- identidad
```

La prueba borra los datos de la base que se le indique (`TRUNCATE`): usa una base solo para pruebas.

### Pruebas que detectan el fallo

Para dos reglas críticas se rompió la regla a propósito, se corrió la prueba, se vio que fallaba y se restauró el código:

| Regla | Cómo se rompió | Pruebas que fallaron | Resultado |
|---|---|---|---|
| Bloqueo tras 5 intentos fallidos | `MAX_INTENTOS_FALLIDOS = 6` en `usuario.ts` | Unitaria del caso de uso (el quinto fallo debía bloquear) y dos e2e: «Bloqueo temporal» y «cinco intentos seguidos desde cero» | Detectada; código restaurado |
| Rechazo del token vencido | `ignoreExpiration: true` en `jwt.estrategia.ts` | Dos e2e: «Sesión vencida» y «Cambio de clave: … hasta que vence» | Detectada; código restaurado |

---

## 4. Trazabilidad: requisito, código y prueba

| Requisito | Dónde se cumple | Dónde se prueba |
|---|---|---|
| FR-001 Sesión de 60 min con identidad, clínica, roles, sedes, zona y tarjeta | `IniciarSesionService`, `emitir-sesion.ts`, `EmisorTokenJose` | e2e «Inicio de sesión exitoso», «un veterinario recibe su tarjeta profesional» |
| FR-002 Credenciales incorrectas sin decir cuál falló; bloqueo a los 5 | `Usuario`, `IniciarSesionService`, `HasheadorBcrypt.compararConHashFalso` | e2e «Credenciales incorrectas», «Bloqueo temporal»; unitarias del caso de uso |
| FR-003 Usuario inactivo o clínica suspendida | `Usuario.asegurarQuePuedeIngresar` | e2e «Usuario inactivo», «Clínica suspendida» |
| FR-004 Clave pública vigente y anterior | `JwksController`, `EmisorTokenJose.claves` | e2e «Clave pública disponible», «Cambio de clave» |
| FR-005 Inicio de sesión único | `AutorizarAppService`, `CanjearCodigoService`, `SsoController` | e2e «Paso a otra app», «URL de retorno no permitida», «Código reutilizado» |
| FR-006 Cambio de contraseña | `CambiarContrasenaService`, `ContrasenaPolicy` | e2e «Cambio exitoso», «Contraseña débil» |
| FR-007 Datos del usuario autenticado | `ConsultarUsuarioActualService` | e2e «GET /auth/yo devuelve los datos…» |
| FR-008 Sin contraseñas en claro ni en logs | `HasheadorBcrypt`; el código de identidad no usa logs | e2e «Cambio exitoso» (solo queda el hash); arquitectura «FR-008» |
| BR-001 Una sesión para todos los módulos | Un solo emisor; los demás validan con el JWKS | e2e «un token emitido por M0 se valida en otro módulo» |
| BR-002 Apps permitidas por configuración | `AppsPermitidas` + `APPS_PERMITIDAS` | unitaria de `AppsPermitidas`; e2e «URL de retorno no permitida» |
| BR-003 Roles y sedes en la siguiente sesión | Roles y sedes salen del token, no se recalculan | e2e «un usuario desactivado con sesión vigente…» |
| NFR-001 Seguridad | bcrypt costo 10; cookie httpOnly, Secure, SameSite=Lax | unitaria de `HasheadorBcrypt`; e2e «la cookie de sesión…» |
| NFR-002 Menos de 500 ms (p95) | bcrypt costo 10 | e2e «NFR-002» (20 inicios de sesión seguidos, p95 bajo 500 ms) |
| NFR-003 Con M0 caído siguen las sesiones vigentes | Validación con la clave pública en caché | e2e «NFR-003» (se cierra la app de M0 y el token se sigue validando) |
| SC-001 a SC-004 | ver arriba | SC-001: token validado en otro módulo; SC-002: respuestas idénticas con correo inexistente y contraseña incorrecta; SC-003: quinto fallo bloquea; SC-004: código canjeado sin escribir la contraseña |

---

## 5. Estado de las tareas del plan

48 de 52 tareas del [plan](../2-technical/plan.md) están marcadas `[x]`. Quedan sin marcar:

| Tarea | Motivo |
|---|---|
| T001 | Crear la rama la ejecuta el usuario |
| T002 | La migración está escrita y el esquema validado con `prisma validate`, pero no se aplicó a un PostgreSQL real |
| T010 | Los adaptadores existen y cumplen las pruebas de arquitectura; su prueba de aislamiento es la de integración, sin ejecutar |
| T018 | La prueba de integración está escrita, pero se omite sin `TEST_DATABASE_URL` |

---

## 6. Cómo mostrarlo funcionando

Pasos completos en el [README](../../../README.md). En resumen, con PostgreSQL arriba (`docker compose up -d --wait` en la raíz):

1. `cp .env.example .env`, `npm run claves:dev` y pegar `JWT_PRIVATE_KEY_PEM` en el `.env`.
2. `npm run prisma:generate`, `npm run prisma:migrate`, `npm run seed` y `npm run start:dev`.
3. En <http://localhost:3000/docs>: `POST /auth/login` con el superadministrador sembrado → `200`, copiar `tokenAcceso` → **Authorize** → `GET /auth/yo`.
4. `GET /.well-known/jwks.json` muestra la clave pública con su `kid`.
5. El frontend: `npm run dev` en `frontend/` y <http://localhost:5170/login>.

El superadministrador sembrado entra con contraseña temporal: el frontend lo lleva a cambiarla antes de seguir. Para probar usuarios de una clínica, mientras M0-002 a M0-004 no existan, hay que insertarlos por SQL (ver TC-001).

---

## 7. Frontend: pantalla de inicio de sesión

Las pantallas de `frontend/` (login, cambio de contraseña obligatorio y paso del inicio de sesión único) se revisaron contra los endpoints implementados. Coinciden las rutas (`/auth/login`, `/auth/yo`, `/auth/cerrar-sesion`, `/auth/cambiar-contrasena`, `/auth/autorizar`, `/auth/token`), los cuerpos (`email` y `contrasena`; `contrasenaActual` y `contrasenaNueva`; `codigo`), la respuesta (`tokenAcceso`, `expiraEn`, `usuario`), los códigos de error que muestra tal cual el `mensaje` del backend, el parámetro `volverA` y la cookie `vet_sso` (el proxy de Vite deja `/auth` en el mismo origen, así la cookie viaja sin CORS).

Un único cambio: `validarContrasenaNueva` ([validaciones.ts](../../../frontend/src/lib/validaciones.ts)) contaba unidades UTF-16 y solo dígitos ASCII; ahora cuenta caracteres y dígitos Unicode igual que `ContrasenaPolicy` del backend, con su prueba. Con la regla distinta, una contraseña que el backend aceptaba podía rechazarse en el navegador.

Observaciones que no requirieron cambios:

- `GET /auth/autorizar` es una navegación: si la URL de retorno no está en `APPS_PERMITIDAS`, el navegador muestra el JSON `VOLVER_A_NO_PERMITIDO`. El frontend solo puede descartar lo que no es una URL http(s) (ya lo hace); la lista permitida solo la conoce el backend.
- La cookie lleva `Secure`, como pide el plan: Chrome y Firefox la aceptan en `http://localhost`; Safari no. En Safari hay que probar el inicio de sesión único con HTTPS.
- Tras cambiar la contraseña el frontend llama a `GET /auth/yo`; esa consulta lee la bandera `debeCambiarContrasena` de la base, no del token (el token viejo sigue diciendo `true` hasta el siguiente inicio de sesión).

---

## 8. Dependencias

Ninguna dependencia nueva: `bcrypt`, `jose`, `jwks-rsa`, `@nestjs/jwt` y `class-validator` ya estaban en `package.json` con versión exacta, y `package-lock.json` no cambió con `npm install`. En el entorno de trabajo `bcrypt` (binario nativo) no estaba instalado en `node_modules`; `npm install` lo instaló sin tocar versiones.

---

## 9. Decisiones de implementación (por confirmar)

La spec y el plan no dicen lo siguiente; se tomó la opción más simple:

1. **El quinto intento fallido responde `USUARIO_BLOQUEADO`** (no `CREDENCIALES_INVALIDAS`): el usuario se entera en el momento del bloqueo. Es el único intento que bloquea; los anteriores responden `CREDENCIALES_INVALIDAS`.
2. **`expiraEn` es una fecha ISO 8601 con el offset de la zona de la clínica** (el contrato no fija el tipo). El frontend usa el claim `exp` del token y solo recurre a este valor si falta.
3. **Las sedes del token son solo las sedes activas** asignadas al usuario.
4. **El claim `debeCambiarContrasena` viaja solo cuando es `true`** (el plan T016 lo pide en el token); `GET /auth/yo` devuelve el valor actual de la base.
5. **`sesion_sso` y `codigo_autorizacion` llevan `clinica_id` (nulo para el SUPERADMIN)**, columna que no está en las tablas del plan, para cumplir «los adaptadores filtran por `clinica_id`» (T010). Las lecturas por el secreto de la cookie o del código no pueden filtrar por clínica antes de saber quién es el usuario; el verificador de pruebas las deja pasar de forma explícita (4 consultas).
6. **El mensaje global de `NO_AUTENTICADO`** cambió a «Su sesión no es válida o venció; inicie sesión de nuevo.», el que usa `contratos-integracion.md` en todos sus endpoints.
7. **Variable extra `JWT_PREVIOUS_KID`**, obligatoria cuando se define `JWT_PREVIOUS_PUBLIC_KEY_PEM`: sin el `kid` de la clave anterior no se puede elegir la clave por `kid` ni publicarla en el JWKS.
8. **Variable extra `URL_LOGIN`** (por defecto la pantalla de login del frontend de M0) para el 302 de `/auth/autorizar` sin sesión de navegador.
9. **El superadministrador sembrado tiene contraseña temporal** (`debe_cambiar_contrasena = true`) y su nombre sale de `SEED_SUPERADMIN_NOMBRE` (por defecto «Superadministrador»).
10. **Cerrar sesión revoca solo la sesión de navegador de la cookie**, y solo si es del usuario del token; sin cookie responde 204 sin hacer nada.
11. **`GET /auth/yo`** devuelve roles, sedes y zona horaria del token (los de la sesión) y el correo y la bandera de cambio de contraseña desde la base. No mira `activo`: un usuario desactivado conserva el acceso hasta que vence su sesión.
12. **Autorizar y canjear vuelven a mirar al usuario**: un usuario desactivado o de una clínica suspendida recibe `LOGIN` al autorizar y `USUARIO_INACTIVO` o `CLINICA_SUSPENDIDA` al canjear.
13. **En `cambiar-contrasena` la política de la nueva se valida antes que la actual**, y no hay límite de intentos con la contraseña actual (la spec no lo pide; con un token robado se podría probar contraseñas sin bloqueo).
14. **bcrypt solo usa los primeros 72 bytes** de la contraseña; la spec no fija un máximo y no se agregó uno.
15. **Los correos se guardan en minúsculas y sin espacios** (CHECK en la migración): M0-004 debe normalizarlos al crear usuarios con `normalizarEmail`.
16. **T030**: `docs/plan-plataforma.md` de la raíz es de solo lectura aquí y ya explica `PLATAFORMA_JWKS_URL` y `PLATAFORMA_PUBLIC_KEY_PEM`; la guía se amplió en el README del módulo.
17. **`CORS_ORIGIN` de `.env.example`** incluye los puertos 5171 a 5174, porque las apps de los otros módulos llaman a `POST /auth/token` desde el navegador.

## 10. Lo que no se pudo verificar

- La migración contra un PostgreSQL real (`prisma migrate deploy`) y la prueba de integración (`FOR UPDATE` concurrente, canje atómico, aislamiento y CHECK). `prisma validate` y `prisma generate` se corrieron con motores simulados, que no ejecutan SQL.
- El inicio de sesión único entre dos apps reales en un navegador (cookie `Secure` en `localhost`, redirecciones entre puertos): se probó con Supertest y con pruebas del frontend con `fetch` simulado.
