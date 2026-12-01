### Especificación del caso de prueba: Consultar datos de plataforma (M0-005, servicio S-M0-01)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/consultar_datos_de_plataforma.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; manual contra PostgreSQL y navegador pendiente)

#### Resumen de la prueba

**ID del caso**: TC-005-ConsultarDatosDePlataforma
**Producto y versión**: M0 Plataforma (backend NestJS) v0.1.0
**Autor**: constructor M0
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que M0 ofrece a los demás módulos la lista de usuarios por rol (solo al administrador de la clínica), las sedes y los datos básicos de la clínica (a cualquier usuario de la clínica) con exactamente los campos, tipos y errores de `docs/contratos-integracion.md`, que es de solo lectura, que nunca entrega contraseñas ni datos de bloqueo y que cada clínica solo ve sus propios datos.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M0-005 | Especificación | [consultar_datos_de_plataforma.md](../1-functional/consultar_datos_de_plataforma.md) |
| Plan de M0-005 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato S-M0-01 | Contrato de integración | [S-M0-01-consultar-datos-de-plataforma.md](../2-technical/contracts/S-M0-01-consultar-datos-de-plataforma.md) y `docs/contratos-integracion.md` de la raíz (manda) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |
| Caso de prueba previo | Dependencia | [TC-004-gestionar-usuarios-y-roles.md](../../004-gestionar-usuarios-y-roles/4-testing/TC-004-gestionar-usuarios-y-roles.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL (el filtro `roles has` sobre `text[]`, el vínculo con la sede, el orden por nombre ni el verificador de aislamiento). Eso lo cubre la prueba de integración (escrita, sin ejecutar; sección 6).
* El p95 se mide con acceso a datos en memoria: es la capa HTTP y el caso de uso, no la base.
* La pantalla (barra de sede) se probó con `fetch` simulado, no contra el backend vivo.
* El consumo desde M2 (M2-001) no se prueba aquí: el cliente es de M2.

##### Dependencias y supuestos
* TC-001 a TC-004 deben pasar: el superadministrador registra las clínicas (M0-002), el administrador crea sedes (M0-003) y usuarios (M0-004) y todos inician sesión con el módulo real de identidad.

##### Precondiciones
* **Estado inicial**: un superadministrador con sesión; cada prueba registra la clínica que necesita (plan Básico o Pro, con una sede y su administrador).
* **Entorno automático**: `npm run test:e2e` y `npm test`.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas, `npm run seed`, `npm run start:dev`, `/docs` y el frontend.
* **Cuentas**: correos ficticios del tipo `admin1@patitas.co` y `usuario1@patitas.co`; ninguna real.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/contract/s-m0-01.e2e-spec.ts` (21 pruebas) y `test/unit/usuarios/`. Comando: `npm run test:e2e -- s-m0-01`. «Pasa» significa resultado real de Jest en la última corrida (21 de 21).

##### Sección 1: Historia 1, los módulos consultan el personal y las sedes
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 1.1 | Veterinarios de una sede | `GET /api/usuarios?rol=VETERINARIO&sedeId=A` con el token del administrador | tres veterinarios, dos en la sede A (uno también en la B), un cajero | 200 con los dos veterinarios activos de la sede A, con su tarjeta, sus roles y todas sus sedes; sin `sedeId`, los tres | «Veterinarios de una sede: con tres veterinarios, dos en la sede A, M2 recibe los dos activos de la sede A» | [x] |
| 1.2 | Otra clínica | `GET /api/usuarios`, `/api/sedes` y `/api/clinica` con el token de la clínica X | una clínica Y con su veterinario y su sede | Solo lo de X; con la `sedeId` de Y la lista llega vacía; un parámetro `clinicaId` se rechaza con 400 | «Otra clínica: un usuario de la clínica X nunca recibe usuarios, sedes ni datos de otra clínica» | [x] |
| 1.3 | Datos de la clínica | `GET /api/clinica` con el token de un cajero | clínica plan Básico | 200 con `clinicaId`, `nombreComercial`, `razonSocial`, `nit`, `zonaHoraria` (`America/Bogota`) y `plan` (`BASICO`) | «Datos de la clínica: cualquier usuario autenticado recibe nombre, NIT, zona horaria y plan» | [x] |
| 1.4 | Sedes (FR-002) | `GET /api/sedes`, con `activa=true`, `activa=false` y `activa=quizas` | una sede con teléfono y desactivada, otra sin teléfono | Las dos por nombre con `ciudad`, `direccion`, `telefono` (`null` si no hay) y `activa`; el filtro las separa; `activa=quizas` da 400 | «FR-002: las sedes salen con nombre, ciudad, dirección y teléfono, y el filtro activa separa activas e inactivas» | [x] |
| 1.5 | Sin datos de acceso (FR-003) | Las tres consultas con un usuario bloqueado por 6 intentos fallidos | usuario `CAJERO` bloqueado | Ninguna respuesta contiene contraseña, hash, intentos, bloqueo, versión ni la temporal | «FR-003: ninguna respuesta incluye contraseñas, intentos fallidos ni datos de bloqueo…» | [x] |
| 1.6 | Solo lectura (BR-001) | `POST`, `PUT`, `PATCH` y `DELETE` sobre las tres rutas | token del administrador | 404 en los doce casos: no existe ninguna operación de escritura | «BR-001: el servicio es de solo lectura: ningún método distinto de GET existe en /api» | [x] |
| 1.7 | Los datos no se duplican | Desactivar a un veterinario con M0-004 y consultar | veterinario activo | La siguiente consulta ya no lo lista; con `activo=false` sí | «un cambio hecho en M0-003/M0-004 se ve en la consulta siguiente (los datos no se duplican)» | [x] |

##### Sección 2: Casos límite
| Paso | Caso | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | :---: |
| 2.1 | Sin rol la consulta se rechaza | Sin parámetros, `rol=` vacío, solo `activo`, solo `sedeId`, un rol inexistente o `SUPERADMIN`: 400 `DATOS_INVALIDOS` con el campo; la respuesta no trae `items` | «Sin rol, la consulta de usuarios se rechaza con DATOS_INVALIDOS: no se entrega la lista completa por error» | [x] |
| 2.2 | Inactivos solo si se piden | Sin `activo` o con `activo=true` solo el activo; con `activo=false` solo el inactivo | «Los usuarios inactivos solo aparecen si se pide expresamente (activo=false)…» | [x] |
| 2.3 | El superadministrador no tiene clínica | Las tres consultas responden 403 `PROHIBIDO` | «El superadministrador no pertenece a una clínica: sus consultas responden 403 PROHIBIDO» | [x] |

##### Sección 3: Contrato S-M0-01 (SC-001)
| Paso | Qué comprueba | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | :---: |
| 3.1 | La copia del contrato del módulo coincide con `docs/contratos-integracion.md` | Mismos endpoints, roles, parámetros, campos, tipos y errores | «la copia de features/005/.../contracts tiene los mismos endpoints, campos, roles y errores» | [x] |
| 3.2 | El documento define lo que el servicio implementa | Tres `GET`; `ADMIN_CLINICA` y `CUALQUIER_ROL`; los campos de cada uno; `items[].telefono` es `string\|null` | «el documento define los tres endpoints con los roles y campos que el servicio implementa» | [x] |
| 3.3 | `GET /api/usuarios` | La respuesta tiene exactamente `items[].usuarioId` (uuid), `nombre`, `email`, `roles[]`, `sedes[]` (uuid), `tarjetaProfesional` (`string\|null`, nula sin tarjeta) y `activo`; ni uno más ni uno menos | «GET /api/usuarios: exactamente los campos y tipos del contrato (con tarjeta y sin tarjeta)» | [x] |
| 3.4 | `GET /api/sedes` | Exactamente `items[].sedeId`, `nombre`, `ciudad`, `direccion`, `telefono` (`string\|null`) y `activa`; el teléfono ausente es `null`, no falta | «GET /api/sedes: exactamente los campos y tipos del contrato; items[].telefono es string o null» | [x] |
| 3.5 | `GET /api/clinica` | Exactamente `clinicaId`, `nombreComercial`, `razonSocial`, `nit`, `zonaHoraria` (IANA) y `plan` (`BASICO` o `PRO`), con los dos planes | «GET /api/clinica: exactamente los campos y tipos del contrato (plan BASICO o PRO)» | [x] |
| 3.6 | 401 | Sin token, los tres endpoints responden 401 `NO_AUTENTICADO` con el mensaje del contrato | «errores: 401 NO_AUTENTICADO en los tres endpoints…» | [x] |
| 3.7 | 403 y 400 | Un veterinario en `GET /api/usuarios`: 403 `PROHIBIDO` con el mensaje del contrato; el administrador sin `rol`: 400 `DATOS_INVALIDOS` con `detalles` en `rol` (el mensaje es el global de la base; ver decisión 5 de la implementación) | «errores: 403 PROHIBIDO a quien no es administrador, y 400 DATOS_INVALIDOS sin rol…» | [x] |
| 3.8 | Roles | Los cinco roles de la clínica consultan sedes y clínica (200); solo el administrador consulta usuarios (los otros, 403) | «roles: cualquier rol de la clínica consulta sedes y clínica; solo el administrador consulta usuarios» | [x] |
| 3.9 | Cabeceras | `Authorization`, `X-Modulo-Cliente` y `X-Correlacion-Id` se aceptan; la correlación vuelve en la respuesta | «las cabeceras del contrato … se aceptan y la correlación se conserva» | [x] |
| 3.10 | OpenAPI | `/docs` documenta los tres endpoints con rol, cabeceras, ejemplo, 200, 401 y 403 o 400 | «/docs documenta los tres endpoints con su rol, sus cabeceras, su ejemplo y sus errores» | [x] |
| 3.11 | NFR-001 | p95 < 200 ms en cada endpoint (100 peticiones, clínica de 60 usuarios, acceso a datos en memoria) | «p95 < 200 ms en los tres endpoints con una clínica de 60 usuarios…» | [x] |

##### Sección 4: Pruebas unitarias, de adaptadores, de arquitectura y del frontend
| Paso | Qué comprueba | Archivo | Pruebas | Pasa |
| :---: | ------ | ------ | :---: | :---: |
| 4.1 | Caso de uso con puertos en memoria y `ResumenUsuario` | `test/unit/usuarios/consultar-datos-de-plataforma.service.spec.ts` | 11 | [x] |
| 4.2 | `listarPorRol` con cliente Prisma falso y validación de los parámetros | `test/unit/usuarios/consultar-datos-de-plataforma.infraestructura.spec.ts` | 5 | [x] |
| 4.3 | Marca de M0-005 y de lo tocado, solo lectura, sin campos de acceso y sin logs | `test/architecture/marca-y-aislamiento.spec.ts` | 5 nuevas | [x] |
| 4.4 | Barra de sede activa | `frontend/src/components/layout/SedeActiva.test.tsx` (Vitest) | 7 | [x] |

##### Sección 5: Resumen de las corridas completas
| Comando | Resultado |
| :--- | :--- |
| `npm run typecheck` / `npm run lint` | sin errores |
| `npm test` | 590 pasan, 73 omitidas (integración sin base de datos ni RabbitMQ) |
| `npm run test:e2e` | 216 pasan |
| `npm run build` (backend y `frontend/`) y `npm test` en `frontend/` | compilan; 71 pasan |

##### Sección 6: Verificación manual pendiente (requiere PostgreSQL y navegador)
| Paso | Acción | Resultado esperado | Pasa |
| :---: | ------ | ------ | :---: |
| 6.1 | Correr `test/integration/usuarios/consultar-datos-de-plataforma.repository.spec.ts` con `TEST_DATABASE_URL` (5 pruebas: veterinarios de una sede, inactivos y filtro de rol sobre el arreglo, aislamiento entre dos clínicas con el verificador de filtro, sedes con campos vacíos y datos de la clínica) | Las 5 pasan | [ ] |
| 6.2 | En `/docs` con un administrador real: `GET /api/usuarios?rol=VETERINARIO&sedeId=...` | Los veterinarios activos de esa sede, ordenados por nombre | [ ] |
| 6.3 | En la pantalla: iniciar sesión con un usuario de dos sedes | La barra lateral muestra «Sede activa» con un selector; la elegida se conserva al recargar y se borra al cerrar sesión | [ ] |

--------------------------------------------------------------------------------

##### Casos límite y condiciones de frontera
* **EC-001**: Una clínica sin ningún usuario con el rol pedido: 200 con `items: []` (no es un error).
* **EC-002**: Una sede o un usuario sin dato opcional: `telefono` y `tarjetaProfesional` salen `null`; `ciudad` y `direccion` salen vacías (decisión 1 de la implementación).
* **EC-003**: La `sedeId` de otra clínica: lista vacía, sin revelar si la sede existe (1.2).

--------------------------------------------------------------------------------

#### Pruebas que detectan el fallo
| Regla rota a propósito | Pruebas que fallaron | Resultado |
|---|---|---|
| Inactivos solo si se piden: `activo ?? true` cambiado a `?? false` en el caso de uso | 4 unitarias y 6 de contrato (1.1, 1.2, 1.5, 1.7, 2.2 y 3.3) | Detectada; restaurado |
| Sin rol no hay lista: quitada la validación del caso de uso y `rol` hecho opcional en el DTO | 1 unitaria y 2 de contrato (2.1 y 3.7) | Detectada; restaurado |
| Aislamiento por clínica: quitado `clinicaId` del `where` de `listarPorRol` | 2 unitarias de infraestructura. Las e2e no lo detectan (acceso a datos en memoria); solo la integración con PostgreSQL | Detectada por la unitaria; restaurado |

#### Referencia de severidad
| Nivel | Código | Definición |
| ------ | :---: | ------ |
| **Crítico** | **C** | Caída, datos corruptos o flujo crítico bloqueado sin alternativa. |
| **Mayor** | **M** | Función principal rota, con alternativa incómoda. |
| **Menor** | **S** | Estético o no bloqueante. |

#### Defectos encontrados
Ninguno en las corridas automáticas. Observación (no es un defecto de M0-005): el mensaje de `DATOS_INVALIDOS` de la base difiere del texto de la columna «Cuándo» del contrato (decisión 5 de la implementación).
