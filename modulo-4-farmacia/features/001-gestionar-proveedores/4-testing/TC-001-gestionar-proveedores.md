### Especificación del caso de prueba: Gestionar proveedores (M4-001)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/gestionar_proveedores.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-001-GestionarProveedores
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el administrador de una clínica registra, edita, inactiva y reactiva proveedores con NIT único en la clínica y dígito de verificación válido (módulo 11), que el NIT se guarda sin puntos y con su dígito aparte, que nada se borra, y que el auxiliar de farmacia solo ve los proveedores activos.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-001 | Especificación | [gestionar_proveedores.md](../1-functional/gestionar_proveedores.md) |
| Plan de M4-001 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el índice único, los CHECK ni la carrera real entre dos altas. La integración en `test/integration/catalogo/gestionar-proveedores.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (8 pruebas).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real (SSO y CORS).
* «Disponible para entradas y órdenes» se comprueba con la parte propia de esta feature: el proveedor activo aparece en `GET /api/proveedores`, que es la lista de la que eligen M4-003 y M4-012; su uso real en esas features se prueba allí.

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend; `npm test` en `frontend/`. Los tokens se firman en la prueba con un par RSA generado al vuelo; el reloj es fijo (`2026-12-04T15:30:00Z`, 10:30 en Bogotá).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M4 en `localhost:3004` y el frontend en `localhost:5174`; usuarios `ADMIN_CLINICA` y `AUX_FARMACIA` de M0.
* **Datos de prueba**: NIT `900123456` con dígito `8`; NIT `800197268` con dígito `4`.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-proveedores.e2e-spec.ts` (25), `test/unit/catalogo/` (33: 11 de dominio, 13 del caso de uso y 9 del adaptador) y `frontend/src/pages/catalogo/GestionarProveedoresPage.test.tsx` (12). «Pasa» es el resultado real de Jest/Vitest en la última corrida: backend 304 pasan y 27 omitidas (integración); e2e 82 de 82 (25 son de esta feature); frontend (Vitest) 44 de 44 (12 son de esta feature).

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Crear: un NIT que no existe, con correo → queda activo y disponible para entradas y órdenes | e2e «Crear: dado un NIT que no existe…» y «Crear: el auxiliar de farmacia de esa clínica ve el proveedor activo…»; unitaria «Crear: guarda el proveedor activo con la auditoría del actor…»; frontend «Crear: valida en pantalla, envía el NIT sin puntos…» | Pasa (el uso en entradas y órdenes es de M4-003 y M4-012) |
| US1-2 NIT repetido: «Ya existe un proveedor con ese NIT» | e2e «NIT repetido: dado un proveedor con el mismo NIT…» y «…escrito con puntos también se rechaza; en otra clínica sí se permite»; unitarias «NIT repetido en la clínica…», «NIT repetido con puntos…», «carrera…»; frontend «NIT inválido y NIT repetido: muestran el mensaje del servidor…»; integración (índice y carrera reales) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-3 NIT inválido: «El NIT o su dígito de verificación no son válidos» | e2e «NIT inválido: dado un dígito de verificación incorrecto…»; unitarias del dominio «rechaza con NIT_INVALIDO…» y del caso de uso «NIT inválido: NIT_INVALIDO y no guarda nada»; frontend «NIT inválido y NIT repetido…» | Pasa |
| US1-4 Inactivar: no se ofrece para entradas ni órdenes nuevas; su historial se conserva | e2e «Inactivar: dado un proveedor activo…»; unitaria «Inactivar y Reactivar…»; frontend «Inactivar: pide confirmación, envía activo falso y avisa; cancelar no envía nada» | Pasa |
| US1-5 Reactivar: vuelve a ofrecerse | e2e «Reactivar: dado un proveedor inactivo…»; unitaria «Inactivar y Reactivar…»; frontend «Reactivar: envía activo verdadero» | Pasa |
| Caso límite: un proveedor no se borra; se inactiva | e2e «Un proveedor no se borra; se inactiva: no existe ninguna ruta de borrado» (DELETE → 404, la lista conserva la fila); unitaria del adaptador «la interfaz del acceso a datos no ofrece ningún borrado» | Pasa |
| Caso límite: el NIT se guarda sin puntos y con su dígito aparte | e2e «El NIT se guarda sin puntos y con su dígito de verificación aparte»; unitaria «guarda el NIT sin puntos ni espacios y el dígito aparte»; frontend (envía `800197268` y `4` por separado) | Pasa |
| FR-001 editar | e2e «editar cambia los datos, sube la versión…»; frontend «Editar: parte de los datos actuales y envía activo y la versión leída» | Pasa |
| FR-002 NIT único por clínica con dígito (módulo 11) y formato de correo | e2e «datos faltantes o mal formados: 400 DATOS_INVALIDOS…» (correo, teléfono, días); unitarias del dominio (dígito DIAN `800197268-4`, correo y teléfono) | Pasa |
| FR-003 / BR-001 el auxiliar de farmacia solo ve los activos | e2e «FR-003: el auxiliar de farmacia solo recibe los activos aunque pida los inactivos…»; unitaria homónima | Pasa |
| Concurrencia: versión vieja → `VERSION_EN_CONFLICTO` | e2e «editar con una versión vieja: 409…»; unitaria «editar con una versión vieja, o si otra persona se adelanta…»; frontend «VERSION_EN_CONFLICTO: cierra la ventana, muestra el aviso del servidor y vuelve a leer la lista»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Errores 404, 401 y 403 | e2e «editar un proveedor que no existe, de otra clínica o con un id que no es uuid…», «sin token: 401…», «crear y editar son solo del administrador…», «otros roles…no ven ni modifican proveedores» | Pasa |
| Aislamiento entre clínicas | e2e «aislamiento: cada clínica solo ve y edita lo suyo»; unitarias del caso de uso y del adaptador (el `where` lleva `clinicaId`); arquitectura «ningún repositorio de feature consulta sin clinicaId»; integración con el verificador | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| T022 OpenAPI | e2e «/docs-json documenta los 3 endpoints con sus roles y errores» | Pasa |
| NFR-001 auditoría de cambios | e2e «NFR-001 Auditoría: se guarda quién creó y quién cambió…»; unitaria «Crear: guarda… la auditoría del actor»; adaptador (`creadoPor` y `actualizadoPor` en los datos) | Pasa |
| SC-001 el 0% de las clínicas con dos proveedores con el mismo NIT | e2e y unitarias de «NIT repetido»; índice único `uq_proveedor_clinica_nit` en la migración | Parcial: el índice real no se ha ejecutado (T024 `[ ]`) |
| Pantalla: carga, vacío, error legible con reintento, filtros, fechas en la zona de la clínica | frontend: «muestra el estado de carga y luego la tabla…», «sin proveedores muestra el estado vacío…», «si la carga falla muestra el mensaje legible…», «busca y filtra por estado…» | Pasa |

##### Rompiendo reglas a propósito
| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Dígito de verificación del NIT | Se quitó la comparación con el dígito calculado en `Nit.validar` | Fallaron 4 unitarias y 2 e2e | Sí |
| El auxiliar solo ve activos | `listar` dejó de forzar `activo = true` para quien no es administrador | Falló 1 unitaria y 2 e2e | Sí |

#### Pruebas manuales pendientes

1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/catalogo/gestionar-proveedores.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (8 pruebas).
2. Con M0, M4 y el frontend vivos: iniciar sesión como administrador, crear `900123456-8`, intentar repetirlo (aviso «Ya existe un proveedor con ese NIT»), intentar `900123456-3` (aviso de NIT inválido), inactivar, comprobar con un auxiliar que ya no aparece, reactivar.
3. Comprobar en el navegador que la fecha «Actualizado» se ve en la zona de la clínica y que el CORS entre el frontend (5174) y M0 (3000) funciona.
