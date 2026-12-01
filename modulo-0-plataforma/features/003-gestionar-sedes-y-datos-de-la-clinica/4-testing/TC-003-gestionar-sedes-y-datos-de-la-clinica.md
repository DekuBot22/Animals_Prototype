### Especificación del caso de prueba: Gestionar sedes y datos de la clínica (M0-003)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/gestionar_sedes_y_datos_de_la_clinica.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; manual contra PostgreSQL y navegador pendiente)

#### Resumen de la prueba

**ID del caso**: TC-003-GestionarSedesYDatosDeLaClinica
**Producto y versión**: M0 Plataforma (backend NestJS) v0.1.0
**Autor**: constructor M0
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el administrador de una clínica crea, edita, desactiva y reactiva las sedes de su clínica dentro de los límites de su plan, que nunca deja a un usuario ni a la clínica sin sedes activas, que actualiza nombre comercial, contacto y zona horaria (sin poder tocar el NIT) y que solo ve y edita su propia clínica.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M0-003 | Especificación | [gestionar_sedes_y_datos_de_la_clinica.md](../1-functional/gestionar_sedes_y_datos_de_la_clinica.md) |
| Plan de M0-003 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |
| Caso de prueba previo | Dependencia | [TC-002-registrar-clinica-y-suscripcion.md](../../002-registrar-clinica-y-suscripcion/4-testing/TC-002-registrar-clinica-y-suscripcion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el índice único sobre `lower(nombre)`, el `SELECT … FOR UPDATE`, el `UPDATE` con `now()` ni el verificador de aislamiento. Eso lo cubre la prueba de integración (escrita, sin ejecutar; sección 6).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo.
* «Dejan de aparecer en las listas operativas» se comprueba aquí con el conteo de sedes activas y el estado de la sede; la lista operativa (`GET /api/sedes`) es de M0-005.

##### Dependencias y supuestos
* TC-001 (iniciar sesión) y TC-002 (registrar clínica) deben pasar: el superadministrador registra las clínicas y sus administradores inician sesión con el módulo real de identidad.

##### Precondiciones
* **Estado inicial**: un superadministrador con sesión; cada prueba registra la clínica que necesita (plan Básico o Pro, con una sede y su administrador).
* **Entorno automático**: Node 22, `npm run test:e2e` y `npm test`.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas, `npm run seed`, `npm run start:dev`, `/docs` y el frontend.
* **Cuentas**: correos ficticios del tipo `admin1@patitas.co`; ninguna real.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts` (28 pruebas). Comando: `npm run test:e2e -- gestionar-sedes`. «Pasa» significa resultado real de Jest en la última corrida (28 de 28).

##### Sección 1: Historia 1, el administrador gestiona las sedes
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 1.1 | Crear sede | `POST /admin/sedes` con token del administrador | clínica Básico con 1 sede; nombre nuevo | 201; sede activa, versión 1; aparece en `GET /admin/sedes`; la clínica cuenta 2 sedes activas | «Crear sede: dada una clínica con cupo, la sede con nombre único queda activa y disponible para asignar usuarios» | [x] |
| 1.2 | Límite del plan | `POST /admin/sedes` con 2 sedes activas | plan Básico | 409 `LIMITE_PLAN_ALCANZADO`, «El plan de la clínica no permite más sedes o usuarios.»; sigue habiendo 2 sedes | «Límite del plan: con plan Básico y 2 sedes activas, crear una tercera se rechaza…» | [x] |
| 1.3 | Desactivar sede | `PATCH /admin/sedes/{id}/estado` con `activa: false` | sede con un usuario que tiene otra sede activa | 200 `activa: false`, versión 2; la sede se conserva con sus datos; la clínica cuenta 1 sede activa; el usuario sigue activo | «Desactivar sede: la sede deja de contar como activa y sus datos históricos se conservan» | [x] |
| 1.4 | Reactivar sede | `PATCH …/estado` con `activa: true` | sede desactivada, con cupo | 200 `activa: true`; la clínica vuelve a contar 2 | «Reactivar sede: con cupo en el plan, vuelve a quedar activa y disponible para asignar usuarios» | [x] |
| 1.5 | Reactivar sin cupo | `PATCH …/estado` con `activa: true` | plan Básico, 2 activas y 1 desactivada | 409 `LIMITE_PLAN_ALCANZADO`; la sede sigue inactiva | «Reactivar sin cupo: con plan Básico, 2 sedes activas y una desactivada, reactivarla se rechaza…» | [x] |
| 1.6 | Editar sede | `PUT /admin/sedes/{id}` | nombre con espacios, ciudad nueva, versión | 200; nombre recortado, ciudad nueva, dirección en blanco, versión 2 | «FR-001: editar una sede cambia su nombre y contacto y sube la versión» | [x] |
| 1.7 | Mismo estado | `PATCH …/estado` con el estado actual | sede activa, `activa: true` | 200 sin cambios; versión igual | «FR-001: pedir el estado que la sede ya tiene no cambia nada (ni la versión)» | [x] |
| 1.8 | Datos inválidos | `POST /admin/sedes` sin nombre, con nombre en blanco o con un campo que no existe | `{ ciudad }`, `{ nombre: '   ' }`, `{ nombre, activa: false }` | 400 `DATOS_INVALIDOS` con el campo; no se crea nada | «FR-001: crear exige el nombre y rechaza campos que no existen» | [x] |
| 1.9 | Nombre repetido | `POST` y `PUT` con un nombre que ya existe | mismo nombre; edición sin cambiar el nombre propio | 409 `SEDE_DUPLICADA`, «Ya existe una sede con ese nombre.»; la sede puede conservar su propio nombre | «SEDE_DUPLICADA: otro nombre igual se rechaza al crear y al editar…» | [x] |
| 1.10 | Sede inexistente o ajena | `PUT` y `PATCH` con una sede que no existe, un id que no es UUID y la sede de otra clínica | | 404 `SEDE_NO_ENCONTRADA`, «La sede no existe en la clínica.»; la sede ajena no cambia | «SEDE_NO_ENCONTRADA: una sede que no existe, un identificador que no es UUID o la sede de otra clínica responden 404» | [x] |
| 1.11 | Versión en conflicto | `PUT` y `PATCH` con versión vieja | versión 1 cuando ya es 2 | 409 `VERSION_EN_CONFLICTO`; no se pisa el cambio | «VERSION_EN_CONFLICTO: editar o cambiar el estado con una versión vieja se rechaza» | [x] |
| 1.12 | Otra persona se adelanta | `PUT` mientras otra persona guarda | el guardado devuelve 0 filas | 409 `VERSION_EN_CONFLICTO`; el nombre no cambia | «VERSION_EN_CONFLICTO: si otra persona se adelanta entre la lectura y el guardado…» | [x] |

##### Sección 2: Historia 2, el administrador actualiza los datos de la clínica
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 2.1 | Cambio de zona horaria | `PUT /admin/clinica`, luego `POST /auth/login` | `America/Bogota` → `America/Mexico_City` | 200 con la zona nueva y versión +1; el token viejo conserva `America/Bogota`; el siguiente token trae `America/Mexico_City`; el superadministrador ve la zona nueva | «Cambio de zona horaria: la siguiente sesión y el siguiente token usan la nueva zona» | [x] |
| 2.2 | NIT no editable | `GET /admin/clinica`; `PUT` con `nit` o `razonSocial` | | La respuesta no trae NIT ni razón social; el `PUT` con esos campos da 400 `DATOS_INVALIDOS` con el nombre del campo; el NIT guardado no cambia | «NIT no editable: el campo no existe en la pantalla ni en el cuerpo; solo el superadministrador lo corrige» | [x] |
| 2.3 | Zona inválida | `PUT /admin/clinica` | `Marte/Olimpo`, `america/bogota`, vacía | 400 `ZONA_HORARIA_INVALIDA`; la zona no cambia | «ZONA_HORARIA_INVALIDA: una zona que no es IANA (o en blanco) se rechaza y no se guarda nada» | [x] |
| 2.4 | Datos inválidos | `PUT /admin/clinica` | nombre comercial en blanco; sin `version` | 400 `DATOS_INVALIDOS` con `version` marcada | «DATOS_INVALIDOS: el nombre comercial es obligatorio y la versión debe ser un entero» | [x] |
| 2.5 | Versión en conflicto | `PUT` con versión vieja | versión 1 cuando ya es 2 | 409 `VERSION_EN_CONFLICTO`; el nombre del primer cambio se conserva | «VERSION_EN_CONFLICTO: guardar con la versión vieja se rechaza y no pisa el cambio de la otra persona» | [x] |

##### Sección 3: Casos límite, FR-005, aislamiento y criterios de éxito
| Paso | Caso | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | :---: |
| 3.1 | Desactivar una sede no desactiva usuarios, pero un usuario no puede quedar sin sede activa | 409 `USUARIO_SIN_SEDES` si un usuario activo depende de la sede; un usuario inactivo no cuenta; los usuarios siguen activos | «Desactivar una sede no desactiva usuarios, pero un usuario no puede quedar sin ninguna sede activa (USUARIO_SIN_SEDES)» | [x] |
| 3.2 | BR-001: una clínica siempre tiene una sede activa | La última sede activa no se desactiva, ni con un usuario que dependa de ella ni sin ninguno (mensaje «La clínica debe conservar al menos una sede activa.») | «BR-001: la clínica conserva siempre al menos una sede activa…» | [x] |
| 3.3 | Nombres sin distinguir mayúsculas | `SEDE CENTRO`, `sede centro` y `  sEdE cEnTrO  ` chocan con `Sede Centro` (409); el mismo nombre en otra clínica sí se acepta | «Los nombres de sede se comparan sin distinguir mayúsculas ni espacios de los extremos» | [x] |
| 3.4 | El cambio de zona no reescribe datos | Los instantes de las sedes (y todo lo guardado de la sede) quedan iguales; solo cambia el offset (`-05:00` → `+09:00`) | «El cambio de zona horaria no reescribe datos ya guardados…» | [x] |
| 3.5 | FR-005 Quién y cuándo | `creado_por` y `actualizado_por` de la sede y de la clínica son el usuario que operó | «toda operación exitosa deja quién la hizo y cuándo, y los datos de la clínica también» | [x] |
| 3.6 | NFR-001 Aislamiento | Un administrador lista, lee y edita solo su clínica; un `clinicaId` en el cuerpo se rechaza; lo de la clínica B no cambia | «lista, lee y edita solo lo suyo; lo de otra clínica no existe para él» | [x] |
| 3.7 | Solo ADMIN_CLINICA | Sin token 401; el superadministrador y un recepcionista reciben 403 `PROHIBIDO` en las seis rutas | «solo ADMIN_CLINICA entra: sin token 401; el superadministrador y los demás roles reciben 403» | [x] |
| 3.8 | SC-001 | El 100% de las 9 sedes creadas aparece en la lista; la undécima del plan Pro se rechaza | «SC-001: el 100% de las sedes creadas aparece en la lista de sedes» | [x] |
| 3.9 | SC-002 | Tras intentar desactivar todas las sedes dos veces, la clínica siempre tiene al menos una activa | «SC-002: el 0% de las operaciones deja una clínica sin sedes activas» | [x] |
| 3.10 | BR-002: una sede nunca se borra | `DELETE /admin/sedes` y `DELETE /admin/sedes/{id}` responden 404 `RUTA_NO_ENCONTRADA`; la sede sigue | «Una sede nunca se borra: no existe ninguna ruta para borrarla» | [x] |
| 3.11 | OpenAPI | `/docs` documenta los seis endpoints con rol, 401, 403 y sus errores 409 | «T025: /docs documenta los seis endpoints con su rol y sus errores» | [x] |

##### Sección 4: Pruebas unitarias, de adaptadores, de arquitectura y del frontend
| Paso | Qué comprueba | Archivo | Pruebas | Pasa |
| :---: | ------ | ------ | :---: | :---: |
| 4.1 | `Sede`, `Clinica.conDatos`, cupo del plan y errores | `test/unit/clinicas/sedes-dominio.spec.ts` | 9 | [x] |
| 4.2 | Caso de uso con puertos en memoria: escenarios, casos límite, versión, aislamiento y zona | `test/unit/clinicas/gestionar-sedes-y-datos-de-la-clinica.service.spec.ts` | 25 | [x] |
| 4.3 | Acceso a datos Prisma con cliente falso y cuerpos HTTP | `test/unit/clinicas/sedes-infraestructura.spec.ts` | 16 | [x] |
| 4.4 | Marca de M0-003, ninguna sede se borra, `UPDATE` de sede con clínica y versión (y el resto de reglas de arquitectura) | `test/architecture/marca-y-aislamiento.spec.ts` | 15 (4 nuevas) | [x] |
| 4.5 | Pantalla «Mi clínica y sedes» | `frontend/src/pages/clinicas/GestionarSedesYDatosDeLaClinicaPage.test.tsx` (Vitest) | 6 | [x] |

##### Sección 5: Resumen de las corridas completas
| Comando | Resultado |
| :--- | :--- |
| `npm run typecheck` / `npm run lint` | sin errores |
| `npm test` | 510 pasan, 58 omitidas (integración sin base de datos ni RabbitMQ) |
| `npm run test:e2e` | 168 pasan |
| `npm run build` (backend y `frontend/`) y `npm test` en `frontend/` | compilan; 60 pasan |

##### Sección 6: Verificación manual pendiente (requiere PostgreSQL y navegador)
| Paso | Acción | Resultado esperado | Pasa |
| :---: | ------ | ------ | :---: |
| 6.1 | Correr `test/integration/clinicas/sedes.repository.spec.ts` con `TEST_DATABASE_URL` (8 pruebas: hora de la base, índice único sobre `lower(nombre)`, altas simultáneas con un solo cupo, versión concurrente, `USUARIO_SIN_SEDES`, datos de la clínica, aislamiento) | Las 8 pasan | [ ] |
| 6.2 | En `/docs` con un administrador real: crear la tercera sede en plan Básico y reactivar sin cupo | 409 `LIMITE_PLAN_ALCANZADO` en ambos casos | [ ] |
| 6.3 | Cambiar la zona horaria en la pantalla `/clinica`, cerrar sesión e iniciar de nuevo | Las fechas de la pantalla salen en la zona nueva | [ ] |
| 6.4 | En la pantalla, desactivar la sede de la que depende el administrador | Aviso «El usuario quedaría sin ninguna sede activa.» y la sede sigue activa | [ ] |

--------------------------------------------------------------------------------

##### Casos límite y condiciones de frontera
* **EC-001**: Plan Básico con exactamente 1 sede activa: cabe una más; con 2, no (1.2, 1.5 y la prueba de dominio «Límite del plan»).
* **EC-002**: Dos altas simultáneas con un solo cupo: la fila bloqueada de la clínica las serializa y solo una gana (solo verificable en 6.1; en memoria no hay concurrencia real).
* **EC-003**: Dos cambios simultáneos con la misma versión: uno gana y el otro recibe `VERSION_EN_CONFLICTO` (1.12 en memoria; concurrencia real en 6.1).
* **EC-004**: Una clínica con una sola sede activa que ningún usuario usa: no se puede desactivar (3.2).

--------------------------------------------------------------------------------

#### Pruebas que detectan el fallo
| Regla rota a propósito | Pruebas que fallaron | Resultado |
|---|---|---|
| Límite de sedes: `<` cambiado a `<=` en `haySedeDisponible` (`plan-suscripcion.ts`) | 3 unitarias (cupo del plan en dominio, «Límite del plan» y «Reactivar sin cupo» del caso de uso) y 3 e2e (1.2, 1.5 y 3.8) | Detectada; restaurado |
| Quitar la comprobación `USUARIO_SIN_SEDES` del caso de uso | 2 unitarias y 1 e2e (3.1) | Detectada; restaurado |

#### Referencia de severidad
| Nivel | Código | Definición |
| ------ | :---: | ------ |
| **Crítico** | **C** | Caída, datos corruptos o flujo crítico bloqueado sin alternativa. |
| **Mayor** | **M** | Función principal rota, con alternativa incómoda. |
| **Menor** | **S** | Estético o no bloqueante. |

#### Defectos encontrados
Ninguno en las corridas automáticas.
