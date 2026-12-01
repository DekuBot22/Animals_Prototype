### Especificación del caso de prueba: Gestionar usuarios y roles (M0-004)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/gestionar_usuarios_y_roles.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; manual contra PostgreSQL y navegador pendiente)

#### Resumen de la prueba

**ID del caso**: TC-004-GestionarUsuariosYRoles
**Producto y versión**: M0 Plataforma (backend NestJS) v0.1.0
**Autor**: constructor M0
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el administrador de una clínica crea y edita los usuarios de su clínica con sus roles, sedes y tarjeta profesional dentro del límite de su plan, que los desactiva y reactiva sin dejar nunca la clínica sin administrador activo, que restablece contraseñas con una temporal que se muestra una sola vez, que ninguna respuesta incluye el hash de la contraseña y que solo ve y modifica a los usuarios de su propia clínica.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M0-004 | Especificación | [gestionar_usuarios_y_roles.md](../1-functional/gestionar_usuarios_y_roles.md) |
| Plan de M0-004 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |
| Caso de prueba previo | Dependencia | [TC-003-gestionar-sedes-y-datos-de-la-clinica.md](../../003-gestionar-sedes-y-datos-de-la-clinica/4-testing/TC-003-gestionar-sedes-y-datos-de-la-clinica.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el correo único de la base, los CHECK de la migración, el `SELECT … FOR UPDATE`, el `UPDATE` con `now()` ni el verificador de aislamiento. Eso lo cubre la prueba de integración (escrita, sin ejecutar; sección 6).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo.
* «Aparece en la lista de veterinarios que consultan los demás módulos» se comprueba aquí con `GET /admin/usuarios?rol=VETERINARIO`; el endpoint operativo (`GET /api/usuarios`) es de M0-005.

##### Dependencias y supuestos
* TC-001 (iniciar sesión), TC-002 (registrar clínica) y TC-003 (sedes) deben pasar: el superadministrador registra las clínicas, sus administradores y los usuarios creados inician sesión con el módulo real de identidad y las sedes salen de M0-003.

##### Precondiciones
* **Estado inicial**: un superadministrador con sesión; cada prueba registra la clínica que necesita (plan Básico o Pro, con una sede y su administrador).
* **Entorno automático**: Node 22, `npm run test:e2e` y `npm test`.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas, `npm run seed`, `npm run start:dev`, `/docs` y el frontend.
* **Cuentas**: correos ficticios del tipo `admin1@patitas.co` y `usuario1@patitas.co`; ninguna real.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts` (27 pruebas). Comando: `npm run test:e2e -- gestionar-usuarios`. «Pasa» significa resultado real de Jest en la última corrida (27 de 27).

##### Sección 1: Historia 1, el administrador crea y edita usuarios
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 1.1 | Crear veterinario | `POST /admin/usuarios`, luego `POST /auth/login` con la temporal y `GET /admin/usuarios?rol=VETERINARIO` | clínica Básico; rol veterinario, tarjeta `TP-12345`, una sede; correo con mayúsculas y espacios | 201 con `usuarioId` y `contrasenaTemporal` de 16 caracteres; el correo se guarda normalizado; el login da 200 con `debeCambiarContrasena: true` y el token trae el rol y la tarjeta; aparece en la lista con versión 1; autor = el administrador | «Crear veterinario: queda activo con contraseña temporal, inicia sesión con rol y tarjeta, y aparece en la lista de veterinarios» | [x] |
| 1.2 | Límite de usuarios del plan | `POST /admin/usuarios` con 10 usuarios activos | plan Básico | 409 `LIMITE_PLAN_ALCANZADO`, «El plan de la clínica no permite más sedes o usuarios.»; sigue habiendo 10 | «Límite de usuarios del plan: con Básico y 10 usuarios activos, crear uno más se rechaza…» | [x] |
| 1.3 | El límite cuenta usuarios activos | `POST` con 10 usuarios, uno desactivado | plan Básico | 201: cabe uno nuevo | «el límite cuenta usuarios ACTIVOS: con uno desactivado todavía cabe uno nuevo» | [x] |
| 1.4 | Veterinario sin tarjeta | `POST` con rol veterinario y tarjeta ausente, vacía o en blanco | | 400 `TARJETA_PROFESIONAL_REQUERIDA`, «Un veterinario necesita tarjeta profesional.», con el campo `tarjetaProfesional`; no se crea nada | «Veterinario sin tarjeta: se rechaza con «Un veterinario necesita tarjeta profesional»» | [x] |
| 1.5 | Varios roles | `POST` con recepcionista y cajero; `POST /auth/login` | | 201; la sesión y el token traen ambos roles | «Varios roles: recepcionista y cajero en la misma persona, su sesión trae ambos roles» | [x] |
| 1.6 | Editar | `PUT /admin/usuarios/{id}`; login antes y después | nombre con espacios, roles veterinario y cajero, dos sedes, tarjeta, versión 1 | 200; nombre recortado, roles, sedes y tarjeta nuevos, versión 2, correo igual; el token ya emitido conserva `RECEPCIONISTA`; el siguiente login trae los roles nuevos y la tarjeta (BR-001) | «FR-001: editar cambia nombre, roles, sedes y tarjeta y sube la versión; el cambio rige desde la siguiente sesión (BR-001)» | [x] |
| 1.7 | Versión en conflicto | `PUT` con la versión vieja | versión 1 cuando ya es 2 | 409 `VERSION_EN_CONFLICTO` | «FR-001: editar con una versión vieja responde VERSION_EN_CONFLICTO» | [x] |
| 1.8 | Datos inválidos | `POST` sin roles, con `SUPERADMIN`, sin sedes, con correo mal escrito, nombre en blanco, `activo` o `clinicaId` | | 400 `DATOS_INVALIDOS` con el campo; no se crea nada | «FR-002: sin roles, con SUPERADMIN, sin sedes, con campos de más o con un correo mal escrito se rechaza con DATOS_INVALIDOS» | [x] |
| 1.9 | Sede inactiva | `POST` y `PUT` con una sede desactivada | | 409 `SEDE_INACTIVA`, «No se puede asignar una sede inactiva.» | «SEDE_INACTIVA: no se puede asignar una sede inactiva (al crear ni al editar)» | [x] |
| 1.10 | Sede de otra clínica | `POST` con la sede de la clínica B | | 400 `DATOS_INVALIDOS` con `sedes` | «una sede de otra clínica no se puede asignar (NFR-001)» | [x] |

##### Sección 2: Historia 2, el administrador desactiva usuarios y restablece contraseñas
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 2.1 | Desactivar | `PATCH …/estado` con `activo: false`; luego `POST /auth/login` | usuario activo que ya inició sesión | 200 `activo: false`, versión 2; el login responde 401 `USUARIO_INACTIVO`, «El usuario está desactivado.»; el usuario sigue guardado y aparece en `?activo=false`; autor = el administrador | «Desactivar: el siguiente inicio de sesión responde «El usuario está desactivado»; el usuario no se borra» | [x] |
| 2.2 | Reactivar | `PATCH …/estado` con `activo: true` | usuario desactivado, con cupo | 200; vuelve a iniciar sesión | «Reactivar: con cupo vuelve a iniciar sesión» | [x] |
| 2.3 | Reactivar sin cupo | `PATCH …/estado` con `activo: true` | plan Básico con 10 activos | 409 `LIMITE_PLAN_ALCANZADO`; el usuario sigue inactivo | «Reactivar un usuario cuenta contra el límite del plan» | [x] |
| 2.4 | Último administrador | `PATCH` con `activo: false` y `PUT` quitando el rol | clínica con un solo administrador activo | 409 `ULTIMO_ADMINISTRADOR`, «La clínica debe conservar al menos un administrador activo.»; el administrador sigue activo y con su rol | «Último administrador: desactivarlo o quitarle el rol se rechaza con «La clínica debe conservar al menos un administrador activo»» | [x] |
| 2.5 | Con un segundo administrador | `PATCH` al primero; luego el segundo intenta desactivarse | | El primero se desactiva (200); el segundo recibe 409 `ULTIMO_ADMINISTRADOR` | «con un segundo administrador el primero sí puede desactivarse; entonces el segundo queda protegido» | [x] |
| 2.6 | Restablecer contraseña | `POST …/restablecer-contrasena`; login con la vieja, con la nueva y otro restablecimiento | usuario que ya había cambiado su contraseña | 200 `{ contrasenaTemporal }` (16 caracteres, único campo); la vieja da 401; la temporal entra con `debeCambiarContrasena: true`; la lista no la trae; otro restablecimiento da otra distinta | «Restablecer contraseña: queda una temporal que se muestra una sola vez y debe cambiarla al entrar» | [x] |
| 2.7 | Restablecer desbloquea | 5 logins fallidos, luego restablecer | usuario bloqueado (`USUARIO_BLOQUEADO`) | 200; la temporal entra | «Restablecer contraseña desbloquea al usuario bloqueado por intentos fallidos» | [x] |

##### Sección 3: Casos límite, aislamiento, seguridad y criterios de éxito
| Paso | Caso | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | :---: |
| 3.1 | El correo es único en toda la plataforma | El de otra clínica, el del superadministrador, el propio con otras mayúsculas y con espacios dan 409 `EMAIL_DUPLICADO`, «Ya existe un usuario con ese correo.»; no se crea nada en ninguna clínica | «El correo es único en toda la plataforma: el de otra clínica, el de un superadministrador y el repetido con otras mayúsculas se rechazan» | [x] |
| 3.2 | Un usuario necesita al menos un rol y una sede activa | `PUT` con roles vacíos o sin sedes: 400 `DATOS_INVALIDOS` con el campo; el usuario no cambia | «Un usuario necesita al menos un rol y al menos una sede activa: al editar también» | [x] |
| 3.3 | Reactivar sin sede activa | Reactivar a un usuario cuyas sedes se desactivaron: 409 `USUARIO_SIN_SEDES` | «Reactivar con cupo pero sin ninguna sede activa se rechaza con USUARIO_SIN_SEDES (código de M0-003)» | [x] |
| 3.4 | USUARIO_NO_ENCONTRADO | Un usuario de otra clínica, uno inexistente y un identificador que no es UUID dan 404 «El usuario no existe en la clínica.» en `PUT`, `PATCH` y restablecer; lo ajeno no cambia | «USUARIO_NO_ENCONTRADO: un usuario de otra clínica, uno inexistente y un identificador que no es UUID responden 404» | [x] |
| 3.5 | NFR-001 Aislamiento | La lista de una clínica solo trae sus usuarios | «NFR-001 de aislamiento: la lista solo trae los usuarios de la propia clínica» | [x] |
| 3.6 | Solo ADMIN_CLINICA | Sin token 401; un recepcionista y el superadministrador reciben 403 `PROHIBIDO` en las cinco rutas; nada cambia | «solo ADMIN_CLINICA entra: sin token 401; recepcionista y superadministrador 403 en las cinco rutas» | [x] |
| 3.7 | NFR-001 Sin hash | Ninguna respuesta (lista, edición, estado, restablecer) contiene el hash ni un campo de contraseña distinto de la temporal; en la base la temporal no está en claro | «NFR-001: ninguna respuesta de la feature incluye el hash de la contraseña» | [x] |
| 3.8 | SC-001 | El 100% de 8 usuarios creados (todas las combinaciones de roles) inicia sesión con su temporal | «SC-001: el 100% de los usuarios creados (8, con todos los roles) inicia sesión con su contraseña temporal» | [x] |
| 3.9 | SC-002 | Tras 12 operaciones de desactivar o quitar el rol sobre dos administradores, la clínica siempre tiene al menos uno activo | «SC-002: ninguna de 12 operaciones (desactivar o quitar el rol) deja la clínica sin administrador activo» | [x] |
| 3.10 | OpenAPI | `/docs` documenta los cinco endpoints con rol, 401, 403 y sus errores | «T024: /docs documenta los cinco endpoints con su rol y sus errores» | [x] |

##### Sección 4: Pruebas unitarias, de adaptadores, de arquitectura y del frontend
| Paso | Qué comprueba | Archivo | Pruebas | Pasa |
| :---: | ------ | ------ | :---: | :---: |
| 4.1 | `Usuario`, errores y cupo de usuarios del plan | `test/unit/usuarios/dominio.spec.ts` | 14 | [x] |
| 4.2 | Caso de uso con puertos en memoria: escenarios, casos límite, último administrador, versión, aislamiento, atomicidad y bloqueo de la clínica | `test/unit/usuarios/gestionar-usuarios-y-roles.service.spec.ts` | 28 | [x] |
| 4.3 | Acceso a datos Prisma con cliente falso y cuerpos HTTP | `test/unit/usuarios/infraestructura.spec.ts` | 12 | [x] |
| 4.4 | Marca de M0-004, ningún borrado de `usuario`, sin lectura de la contraseña, `UPDATE` con clínica y sin logs (y el resto de reglas de arquitectura) | `test/architecture/marca-y-aislamiento.spec.ts` | 20 (5 nuevas) | [x] |
| 4.5 | Pantalla «Usuarios y roles» | `frontend/src/pages/usuarios/GestionarUsuariosYRolesPage.test.tsx` (Vitest) | 11 (4 nuevas) | [x] |

##### Sección 5: Resumen de las corridas completas
| Comando | Resultado |
| :--- | :--- |
| `npm run typecheck` / `npm run lint` | sin errores |
| `npm test` | 569 pasan, 68 omitidas (integración sin base de datos ni RabbitMQ) |
| `npm run test:e2e` | 195 pasan |
| `npm run build` (backend y `frontend/`) y `npm test` en `frontend/` | compilan; 64 pasan |

##### Sección 6: Verificación manual pendiente (requiere PostgreSQL y navegador)
| Paso | Acción | Resultado esperado | Pasa |
| :---: | ------ | ------ | :---: |
| 6.1 | Correr `test/integration/usuarios/usuarios.repository.spec.ts` con `TEST_DATABASE_URL` (10 pruebas: alta con hash y hora de la base, CHECK de la migración, correo repetido en carrera, tres altas con un solo cupo, dos desactivaciones simultáneas de los dos administradores, versión concurrente, sedes, estado, restablecimiento, aislamiento) | Las 10 pasan | [ ] |
| 6.2 | En `/docs` con un administrador real: crear un usuario en un plan con el cupo lleno y reactivar sin cupo | 409 `LIMITE_PLAN_ALCANZADO` en ambos casos | [ ] |
| 6.3 | En la pantalla `/usuarios`: crear un veterinario, copiar la temporal, cerrar sesión e iniciar con ella | La pantalla muestra la temporal una sola vez; el inicio de sesión pide cambiar la contraseña | [ ] |
| 6.4 | En la pantalla, desactivar al único administrador | Aviso «La clínica debe conservar al menos un administrador activo.» y el usuario sigue activo | [ ] |

--------------------------------------------------------------------------------

##### Casos límite y condiciones de frontera
* **EC-001**: Plan Básico con exactamente 9 usuarios activos: cabe uno más; con 10, no (1.2, 2.3 y la prueba de dominio del cupo).
* **EC-002**: Altas simultáneas con un solo cupo, y dos desactivaciones simultáneas de los dos únicos administradores: la fila bloqueada de la clínica las serializa y solo una gana (solo verificable en 6.1; en memoria no hay concurrencia real).
* **EC-003**: Un administrador inactivo no cuenta como administrador de reserva (prueba unitaria «un administrador INACTIVO no cuenta como administrador de reserva»).
* **EC-004**: Un usuario con una sede inactiva ya asignada puede conservarla al editarse si tiene otra activa; asignar una inactiva nueva se rechaza (1.9 y prueba unitaria «al editar, una sede inactiva que el usuario ya tenía puede quedarse…»).

--------------------------------------------------------------------------------

#### Pruebas que detectan el fallo
| Regla rota a propósito | Pruebas que fallaron | Resultado |
|---|---|---|
| Último administrador: comentada la línea `if (otros === 0) throw new UltimoAdministradorError();` del caso de uso | 3 unitarias («Último administrador…», «con otro administrador activo…», «un administrador INACTIVO no cuenta…») y 3 e2e (2.4, 2.5 y 3.9) | Detectada; restaurado |
| Límite de usuarios: `<` cambiado a `<=` en `hayUsuarioDisponible` (`plan-suscripcion.ts`) | 4 unitarias (2 de dominio, «Límite de usuarios del plan» y «Reactivar un usuario cuenta contra el límite del plan») y 2 e2e (1.2 y 2.3) | Detectada; restaurado |

#### Referencia de severidad
| Nivel | Código | Definición |
| ------ | :---: | ------ |
| **Crítico** | **C** | Caída, datos corruptos o flujo crítico bloqueado sin alternativa. |
| **Mayor** | **M** | Función principal rota, con alternativa incómoda. |
| **Menor** | **S** | Estético o no bloqueante. |

#### Defectos encontrados
Ninguno en las corridas automáticas.
