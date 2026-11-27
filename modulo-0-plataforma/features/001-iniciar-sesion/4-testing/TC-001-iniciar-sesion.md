### Especificación del caso de prueba: Iniciar sesión (M0-001)
**Creado**: 2026-11-26  **Enlace a spec/plan**: [spec](../1-functional/iniciar_sesion.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; manual contra PostgreSQL y navegador pendiente)

#### Resumen de la prueba

**ID del caso**: TC-001-IniciarSesion
**Producto y versión**: M0 Plataforma (backend NestJS) v0.1.0
**Autor**: constructor M0
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que una persona de la clínica inicia sesión una sola vez, que cualquier módulo valida esa sesión sin llamar a M0, que pasa de una app a otra sin volver a escribir la contraseña y que puede cambiarla.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M0-001 | Especificación | [iniciar_sesion.md](../1-functional/iniciar_sesion.md) |
| Plan de M0-001 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |
| Contrato de sesión | Contrato entre módulos | `docs/contratos-integracion.md` (raíz) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el `FOR UPDATE` real ni las restricciones de la migración.
* El inicio de sesión único se probó con Supertest, no entre dos navegadores reales.

##### Dependencias y supuestos
* Ninguna otra feature: los usuarios y clínicas se siembran en memoria (automático) o por SQL y `npm run seed` (manual).

##### Precondiciones
* **Estado inicial**: sin sesión; clínica «Patitas» activa con usuarios activo, inactivo y bloqueable; clínica suspendida; un superadministrador.
* **Entorno automático**: Node 20, `npm run test:e2e` y `npm test`.
* **Entorno manual**: PostgreSQL con migraciones aplicadas, `npm run start:dev`, `/docs`.
* **Cuentas**: correos ficticios del tipo `ana@patitas.example`; ninguna real.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/iniciar-sesion.e2e-spec.ts` (46 pruebas). Comando: `npm run test:e2e -- iniciar-sesion`. «Pasa» significa resultado real de Jest en la última corrida (46 de 46).

##### Sección 1: Historia 1, iniciar sesión
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 1.1 | Inicio de sesión exitoso | `POST /auth/login` | correo y contraseña válidos | 200; token de 60 min con roles, sedes y zona horaria; cookie `vet_sso` | «Inicio de sesión exitoso: sesión de 60 minutos…» | [x] |
| 1.2 | Veterinario | Igual que 1.1 | usuario VETERINARIO | El token trae la tarjeta profesional | «un veterinario recibe su tarjeta profesional…» | [x] |
| 1.3 | Cookie | Revisar `Set-Cookie` | | httpOnly, Secure, SameSite=Lax, 8 h | «la cookie de sesión de navegador…» | [x] |
| 1.4 | Usuario inactivo | `POST /auth/login` | usuario desactivado | 403 USUARIO_INACTIVO, «El usuario está desactivado» | «Usuario inactivo…» | [x] |
| 1.5 | Credenciales incorrectas | `POST /auth/login` | contraseña errónea y correo inexistente | 401 CREDENCIALES_INVALIDAS idéntico en ambos; suma un intento | «Credenciales incorrectas…» | [x] |
| 1.6 | Bloqueo temporal | 4 fallos y un quinto intento | | El quinto responde USUARIO_BLOQUEADO (15 min); los siguientes también, aunque la contraseña sea correcta | «Bloqueo temporal…» y «cinco intentos seguidos desde cero…» | [x] |
| 1.7 | Clínica suspendida | `POST /auth/login` | usuario de clínica suspendida | 403 CLINICA_SUSPENDIDA | «Clínica suspendida…» | [x] |
| 1.8 | Primer ingreso | `POST /auth/login` | usuario con contraseña temporal | Sesión con `debeCambiarContrasena: true` | «Primer ingreso…» | [x] |
| 1.9 | Usuario actual | `GET /auth/yo` con y sin token | | 200 con datos; sin token 401 NO_AUTENTICADO | «GET /auth/yo devuelve…», «GET /auth/yo sin token…» | [x] |
| 1.10 | Validación del cuerpo | `POST /auth/login` | sin cuerpo, sin contraseña, campo de más, contraseña vacía | 400 DATOS_INVALIDOS | cuatro pruebas «DATOS_INVALIDOS…» | [x] |

##### Sección 2: Historia 2, validar sin llamar a M0
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 2.1 | Clave pública disponible | `GET /.well-known/jwks.json` | | Clave vigente con su `kid` | «Clave pública disponible…» | [x] |
| 2.2 | Validación en otro módulo | Otro módulo descarga el JWKS y valida | token de M0 | Firma y vencimiento válidos (SC-001) | «un token emitido por M0 se valida en otro módulo…» | [x] |
| 2.3 | Sesión vencida | Usar un token con `exp` pasado | | 401 NO_AUTENTICADO en M0 y en otro módulo | «Sesión vencida…» | [x] |
| 2.4 | Firma ajena | Token con otra clave y mismo `kid` | | Rechazado | «un token firmado con otra clave…» | [x] |
| 2.5 | Cambio de clave | JWKS y token con la clave anterior | | Se publican vigente y anterior; la sesión anterior sigue hasta vencer; los tokens nuevos usan la vigente | tres pruebas «Cambio de clave…» y «los tokens nuevos…» | [x] |

##### Sección 3: Historia 3, inicio de sesión único
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 3.1 | Paso a otra app | `GET /auth/autorizar?volverA=…` con cookie; luego `POST /auth/token` | URL de app permitida | 302 con código; el canje entrega la sesión de la app | «Paso a otra app…» | [x] |
| 3.2 | Sin sesión de navegador | `GET /auth/autorizar` sin cookie, o con basura | | 302 al login de M0 con `volverA` | «sin sesión de navegador…», «una cookie desconocida…» | [x] |
| 3.3 | URL no permitida | `GET /auth/autorizar` | URL fuera de la lista | 400 VOLVER_A_NO_PERMITIDO | «URL de retorno no permitida…» y «autorizar sin volverA…» | [x] |
| 3.4 | Código reutilizado | Canjear dos veces | | 400 CODIGO_AUTORIZACION_INVALIDO | «Código reutilizado…» | [x] |
| 3.5 | Código vencido o inventado | Canjear | código a los 61 s | Mismo error | «un código vencido (60 s)…» | [x] |
| 3.6 | Canje simultáneo | Dos canjes a la vez | | Solo uno gana | «dos canjes simultáneos…» | [x] |
| 3.7 | Usuario desactivado tras autorizar | Canjear | | Sin sesión | «un usuario desactivado después de autorizar…» | [x] |

##### Sección 4: Historia 4, cambiar contraseña
| Paso | Escenario | Acción | Datos | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | ------ | ------ | :---: |
| 4.1 | Cambio exitoso | `POST /auth/cambiar-contrasena` | actual correcta; nueva de 10+ con letra y número | 204; la nueva sirve, la anterior no, y ya no se pide cambiarla; solo queda el hash | «Cambio exitoso…» | [x] |
| 4.2 | Contraseña débil | Igual | menos de 10; sin número; sin letra | 400 CONTRASENA_DEBIL | tres pruebas «Contraseña débil…» | [x] |
| 4.3 | Actual equivocada | Igual | | 400 CONTRASENA_ACTUAL_INCORRECTA | «con la contraseña actual equivocada…» | [x] |
| 4.4 | Sin token o sin campos | Igual | | 401, o 400 DATOS_INVALIDOS | «sin token → 401…» | [x] |

##### Sección 5: Casos límite y no funcionales
| Paso | Caso | Resultado esperado | Prueba automática | Pasa |
| :---: | ------ | ------ | ------ | :---: |
| 5.1 | Correo con mayúsculas y espacios | Inicia sesión igual | «el correo se compara sin distinguir…» | [x] |
| 5.2 | Usuario desactivado con sesión vigente | Conserva el acceso hasta vencer; el siguiente login se rechaza | «un usuario desactivado con sesión vigente…» | [x] |
| 5.3 | Superadministrador | Sesión sin clínica ni sedes | «un superadministrador no tiene clínica…» | [x] |
| 5.4 | Cerrar sesión | Revoca la sesión de navegador; con cookie ajena no revoca; sin token 401 | tres pruebas «cerrar sesión…» | [x] |
| 5.5 | NFR-002 | p95 de inicio de sesión menor de 500 ms | «NFR-002…» | [x] |
| 5.6 | NFR-003 | Con M0 caído, los otros módulos siguen validando | «NFR-003…» | [x] |
| 5.7 | Documentación | Swagger describe los siete endpoints | «T046…» | [x] |

##### Sección 6: Verificación manual pendiente (requiere PostgreSQL y navegador)
| Paso | Acción | Resultado esperado | Pasa |
| :---: | ------ | ------ | :---: |
| 6.1 | `npx prisma migrate deploy` en una base vacía | Se aplican las dos migraciones sin error | [ ] |
| 6.2 | `TEST_DATABASE_URL=… npm test -- identidad` | La prueba de integración pasa: `FOR UPDATE` concurrente, canje atómico, aislamiento y CHECK | [ ] |
| 6.3 | `npm run seed`, login en `/docs` y `GET /auth/yo` | 200 y datos del superadministrador | [ ] |
| 6.4 | Frontend en `/login` con el superadministrador | Obliga a cambiar la contraseña y entra | [ ] |
| 6.5 | Dos apps en navegador (puertos 5170 y 5171) | La segunda entra sin pedir contraseña (cookie Secure en localhost; no en Safari) | [ ] |

--------------------------------------------------------------------------------

##### Casos límite y condiciones de frontera
* **EC-001**: 5 intentos fallidos con un acierto en medio reinician el conteo (cubierto, 1.6).
* **EC-002**: Dos intentos de login simultáneos para el mismo correo bloqueado: la fila se bloquea con `FOR UPDATE` (solo verificable en 6.2).
* **EC-003**: Contraseña de exactamente 10 caracteres es válida, de 9 no (prueba unitaria de `ContrasenaPolicy`).

--------------------------------------------------------------------------------

#### Pruebas que detectan el fallo
| Regla rota a propósito | Pruebas que fallaron | Resultado |
|---|---|---|
| `MAX_INTENTOS_FALLIDOS` de 5 a 6 | 1 unitaria y 2 e2e (1.6) | Detectada; restaurado |
| `ignoreExpiration: true` en el guard | 2 e2e (2.3 y cambio de clave) | Detectada; restaurado |

#### Referencia de severidad
| Nivel | Código | Definición |
| ------ | :---: | ------ |
| **Crítico** | **C** | Caída, datos corruptos o flujo crítico bloqueado sin alternativa. |
| **Mayor** | **M** | Función principal rota, con alternativa incómoda. |
| **Menor** | **S** | Estético o no bloqueante. |

#### Defectos encontrados
Ninguno en las corridas automáticas.
