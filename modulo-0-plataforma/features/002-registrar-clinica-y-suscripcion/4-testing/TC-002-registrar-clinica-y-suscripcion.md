### Especificación del caso de prueba: Registrar clínica y suscripción (M0-002)
**Creado**: 2026-11-26  **Enlace a spec/plan**: [spec](../1-functional/registrar_clinica_y_suscripcion.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; manual contra PostgreSQL y navegador pendiente)

#### Resumen de la prueba

**ID del caso**: TC-002-RegistrarClinicaYSuscripcion
**Producto y versión**: M0 Plataforma (backend NestJS) v0.1.0
**Autor**: constructor M0
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el superadministrador registra una clínica con su plan, su primera sede y su primer administrador (todo o nada), que ese administrador inicia sesión con la contraseña temporal, y que el superadministrador puede suspender, reactivar y cambiar el plan respetando los límites.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M0-002 | Especificación | [registrar_clinica_y_suscripcion.md](../1-functional/registrar_clinica_y_suscripcion.md) |
| Plan de M0-002 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |
| Caso de prueba previo | Dependencia | [TC-001-iniciar-sesion.md](../../001-iniciar-sesion/4-testing/TC-001-iniciar-sesion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, la restricción única real, el `UPDATE` con `now()` ni el `CHECK` del NIT. Eso lo cubre la prueba de integración (escrita, sin ejecutar).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo.

##### Dependencias y supuestos
* TC-001 (iniciar sesión) debe pasar: el superadministrador y el administrador recién registrado inician sesión con el módulo real de identidad.

##### Precondiciones
* **Estado inicial**: un superadministrador con sesión; sin clínicas (el e2e crea las que necesita).
* **Entorno automático**: Node 22, `npm run test:e2e` y `npm test`.
* **Entorno manual**: PostgreSQL con las tres migraciones aplicadas, `npm run seed`, `npm run start:dev`, `/docs` y el frontend.
* **Cuentas**: correos ficticios del tipo `admin1@patitas.co`; ninguna real.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts` (35 pruebas). Comando: `npm run test:e2e -- registrar-clinica`. «Pasa» significa resultado real de Jest en la última corrida (35 de 35).

##### Sección 1: Historia 1, registrar una clínica
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 1.1 | Registro completo | `POST /admin/clinicas` con token de superadministrador | NIT nuevo, plan, sede y administrador | 201 con `clinicaId`, `sedeId` y la contraseña temporal; clínica ACTIVA con 1 sede y 1 usuario ADMIN_CLINICA | «Registro completo: crea clínica, primera sede y administrador…» (e2e y unitaria) | [x] |
| 1.2 | Administrador entra | `POST /auth/login` | correo y contraseña temporal | 200; `debeCambiarContrasena: true`, rol ADMIN_CLINICA, la sede (SC-001) | «SC-001: el administrador inicia sesión…» y «SC-001: el 100% de los registros válidos…» (5 registros) | [x] |
| 1.3 | Contraseña temporal | Revisar lo guardado y las lecturas | | Solo hay hash bcrypt; ni la lista ni el detalle la devuelven (NFR-002) | «NFR-002: la contraseña temporal no se guarda en claro…» | [x] |
| 1.4 | Registro sin zona horaria | `POST` sin `zonaHoraria` | | La clínica queda con `America/Bogota` | «Registro sin zona horaria…» | [x] |
| 1.5 | NIT repetido | `POST` con el mismo NIT | | 409 NIT_DUPLICADO, «Ya existe una clínica con ese NIT.»; nada nuevo creado | «NIT repetido…» | [x] |
| 1.6 | NIT normalizado | `POST` con el NIT con otros puntos, espacios o sin guion | `8005551112`, `800 555 111 2`, ` 800.555.111-2 ` | 409 NIT_DUPLICADO en los tres | «caso límite: el NIT se normaliza antes de comparar…» | [x] |
| 1.7 | Correo repetido | `POST` con el correo de un usuario existente | mismo correo con otras mayúsculas y espacios | 409 EMAIL_DUPLICADO, «Ya existe un usuario con ese correo.»; nada nuevo creado | «Correo del administrador repetido…» | [x] |
| 1.8 | Correo del superadministrador | `POST` con su correo | | 409 EMAIL_DUPLICADO | «el correo del superadministrador tampoco…» | [x] |
| 1.9 | Todo o nada | Falla la base a mitad del registro | | Respuesta no 5xx (ERROR_INESPERADO); ni clínica, ni sede, ni usuario | «NFR-001: si algo falla a la mitad no se crea nada…» (e2e y unitaria) | [x] |
| 1.10 | Zona inválida | `POST` con `Marte/Olympus` | | 400 ZONA_HORARIA_INVALIDA | «FR-006…» | [x] |
| 1.11 | Datos inválidos | `POST` incompleto | sin razón social, plan inexistente, correo mal escrito, sede sin nombre | 400 DATOS_INVALIDOS con el campo de cada problema (`primeraSede.nombre`, `administrador.email`) | «datos incompletos o inválidos…», «un NIT que no son dígitos…» | [x] |
| 1.12 | Solo el superadministrador | Las cinco rutas con token de ADMIN_CLINICA y sin token | | 403 PROHIBIDO y 401 NO_AUTENTICADO; el registro deja quién lo hizo (FR-007) | «FR-001 y FR-007: solo el superadministrador registra…», «las demás rutas de /admin/clinicas…» | [x] |
| 1.13 | SC-002 | 5 NIT repetidos y 5 correos repetidos | | Ningún dato a medias | «SC-002: ningún registro con NIT o correo repetido…» | [x] |

##### Sección 2: Lista y detalle (historia 1)
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 2.1 | Lista | `GET /admin/clinicas?q=…` | clínica con 3 sedes (una inactiva) y 3 usuarios (uno inactivo) | Resumen con plan, estado, sedes activas y usuarios activos | «lista paginada con plan, estado, sedes activas y usuarios activos» | [x] |
| 2.2 | Filtros y paginación | `q` con puntos de NIT, `estado`, `pagina`, `tamanoPagina` | | Solo coincidencias; página pedida | «filtra por NIT con puntos y por estado, y pagina» | [x] |
| 2.3 | Parámetros inválidos | `estado=BORRADA`, `tamanoPagina=500` | | 400 DATOS_INVALIDOS | «parámetros inválidos de la lista…» | [x] |
| 2.4 | Detalle | `GET /admin/clinicas/{id}` | clínica en `America/Lima` | `version` y fechas con offset `-05:00` | «el detalle trae la versión y las fechas…» | [x] |
| 2.5 | No existe | `GET` con UUID inexistente y con texto que no es UUID | | 404 CLINICA_NO_ENCONTRADA, «La clínica no existe.» | «una clínica que no existe, o un identificador que no es un UUID…» | [x] |

##### Sección 3: Historia 2, suspender, reactivar y cambiar el plan
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 3.1 | Suspensión | `PATCH …/estado` | `SUSPENDIDA`, motivo, versión | 200; sus usuarios reciben 403 CLINICA_SUSPENDIDA al iniciar sesión; sedes y usuarios siguen | «Suspensión: sus usuarios no inician sesión…» (e2e), «Suspensión: queda SUSPENDIDA…» (unitaria) | [x] |
| 3.2 | SC-003 | Suspender y probar 6 usuarios | administrador y 5 más | Los 6 reciben CLINICA_SUSPENDIDA | «SC-003: el 100% de los usuarios…» | [x] |
| 3.3 | Sesiones vigentes | Suspender con un token ya emitido | | El token sigue valiendo (`GET /auth/yo` 200); un login nuevo se rechaza | «caso límite: suspender no invalida las sesiones vigentes…» | [x] |
| 3.4 | Reactivación | `PATCH …/estado` con `ACTIVA` | clínica suspendida | 200; el administrador vuelve a entrar; plan, NIT, sedes y usuarios iguales | «Reactivación: sus usuarios vuelven a iniciar sesión…» | [x] |
| 3.5 | Suspender sin motivo | `PATCH` sin `motivo` | | 400 DATOS_INVALIDOS (campo `motivo`); la clínica sigue activa | «suspender sin motivo…» | [x] |
| 3.6 | Bajar de plan con exceso de sedes | `PATCH …/plan` a `BASICO` | PRO con 4 sedes activas | 409 LIMITE_PLAN_ALCANZADO, «El plan de la clínica no permite más sedes o usuarios.»; el plan no cambia | «Bajar de plan con exceso de sedes…» | [x] |
| 3.7 | Bajar de plan con exceso de usuarios | Igual | PRO con 12 usuarios activos | Igual | «Bajar de plan con exceso de usuarios…» | [x] |
| 3.8 | Límite exacto | Igual | 2 sedes y 10 usuarios activos (más usuarios inactivos) | 200; plan BASICO | «en el límite exacto del plan nuevo sí se puede bajar…» | [x] |
| 3.9 | Subir de plan | `PATCH …/plan` a `PRO` | | 200; sube la versión y deja al autor | «subir de plan…» | [x] |
| 3.10 | Versión vieja | `PATCH` con `version` desactualizada | | 409 VERSION_EN_CONFLICTO; nada cambia | «con una versión vieja…» | [x] |
| 3.11 | No existe y cuerpo inválido | `PATCH` a clínica inexistente; estado o plan inexistente; sin versión | | 404 CLINICA_NO_ENCONTRADA; 400 DATOS_INVALIDOS | «una clínica que no existe…», «cuerpos inválidos…» | [x] |

##### Sección 4: Casos límite y no funcionales
| Paso | Caso | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | :---: |
| 4.1 | Una clínica nunca se borra | `DELETE` a la lista y al detalle: 404 RUTA_NO_ENCONTRADA y la clínica sigue; ningún código de `src/` borra de `clinica` | «caso límite: una clínica nunca se borra…» (e2e) y «ningún código de src/ borra de la tabla clinica» (arquitectura) | [x] |
| 4.2 | OpenAPI | `/docs` describe los cinco endpoints con su rol y los errores 401, 403 y los propios | «T028: /docs documenta los cinco endpoints…» | [x] |
| 4.3 | Marca de feature y sin logs | Todos los archivos de clínicas llevan `// Feature M0-002`; ninguno escribe en logs | pruebas de arquitectura «M0-002: los archivos de clínicas llevan…» y «M0-002 / NFR-002: …no escribe en logs…» | [x] |

##### Sección 5: Pruebas unitarias y de adaptadores (Jest)
| Paso | Qué comprueba | Archivo | Pruebas | Pasa |
| :---: | ------ | ------ | :---: | :---: |
| 5.1 | NIT, zona horaria, límites del plan y transiciones de la clínica | `test/unit/clinicas/dominio.spec.ts` | 33 | [x] |
| 5.2 | Registrar, consultar, suspender, reactivar y cambiar plan con puertos en memoria | `test/unit/clinicas/registrar-clinica-y-suscripcion.service.spec.ts` | 28 | [x] |
| 5.3 | Acceso a datos Prisma con cliente falso (unicidad, `now()`, versión, conteos filtrados por `clinicaId`), generador de contraseña y cuerpos HTTP | `test/unit/clinicas/infraestructura.spec.ts` | 20 | [x] |
| 5.4 | Pantalla «Clínicas suscritas» | `frontend/src/pages/clinicas/RegistrarClinicaYSuscripcionPage.test.tsx` y `frontend/src/lib/validaciones.test.ts` | 8 y 4 (de las 59 del frontend) | [x] |

##### Sección 6: Verificación manual pendiente (requiere PostgreSQL y navegador)
| Paso | Acción | Resultado esperado | Pasa |
| :---: | ------ | ------ | :---: |
| 6.1 | `npx prisma migrate deploy` en una base vacía | Se aplican las tres migraciones sin error (la nueva agrega el CHECK del NIT) | [ ] |
| 6.2 | `TEST_DATABASE_URL=… npm test -- clinicas` | La prueba de integración pasa: registro atómico, carrera por el NIT, versión concurrente, hora de la base, aislamiento y CHECK | [ ] |
| 6.3 | `POST /admin/clinicas` en `/docs` con el superadministrador sembrado | 201 y contraseña temporal; el administrador inicia sesión con ella | [ ] |
| 6.4 | Suspender y reactivar desde `/admin/clinicas` en el navegador | El administrador recibe «clínica suspendida» y luego vuelve a entrar | [ ] |
| 6.5 | Bajar de plan una clínica Pro con más de 2 sedes activas (creadas por SQL, mientras M0-003 no exista) | La pantalla muestra «El plan de la clínica no permite más sedes o usuarios.» | [ ] |

--------------------------------------------------------------------------------

##### Casos límite y condiciones de frontera
* **EC-001**: Plan Básico con exactamente 2 sedes activas y 10 usuarios activos: se puede bajar a Básico; con 3 sedes o 11 usuarios, no (3.6 a 3.8 y prueba unitaria de `cabeEnPlan`).
* **EC-002**: Dos registros simultáneos con el mismo NIT: uno gana y el otro recibe NIT_DUPLICADO (solo verificable en 6.2).
* **EC-003**: Dos cambios simultáneos con la misma versión: uno gana y el otro recibe VERSION_EN_CONFLICTO (solo verificable en 6.2; en memoria, la prueba «si otra persona se adelanta entre la lectura y el guardado»).

--------------------------------------------------------------------------------

#### Pruebas que detectan el fallo
| Regla rota a propósito | Pruebas que fallaron | Resultado |
|---|---|---|
| Límite de sedes de Básico de 2 a 5 (`plan-suscripcion.ts`) | 4 unitarias de dominio, 1 unitaria del caso de uso y 1 e2e (3.6) | Detectada; restaurado |
| Quitar `@Roles('SUPERADMIN')` del controller | 2 e2e (1.12) | Detectada; restaurado |

#### Referencia de severidad
| Nivel | Código | Definición |
| ------ | :---: | ------ |
| **Crítico** | **C** | Caída, datos corruptos o flujo crítico bloqueado sin alternativa. |
| **Mayor** | **M** | Función principal rota, con alternativa incómoda. |
| **Menor** | **S** | Estético o no bloqueante. |

#### Defectos encontrados
Ninguno en las corridas automáticas.
