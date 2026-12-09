<!-- // Feature M4-005 -->
<!-- // Feature M4-012 -->
### Especificación del caso de prueba: Registrar ajuste de inventario (M4-005)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/registrar_ajuste_de_inventario.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-005-RegistrarAjusteDeInventario
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el auxiliar de farmacia (y el administrador) corrige la existencia de un lote de la sede activa con un ajuste positivo, negativo o un conteo físico (que calcula la diferencia), con motivo obligatorio (y observación si es «Otro»); que un ajuste negativo nunca deja el lote por debajo de cero; que todo ajuste queda en el kardex con su motivo, autor y hora; y que un ajuste no se edita ni se borra.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-005 | Especificación | [registrar_ajuste_de_inventario.md](../1-functional/registrar_ajuste_de_inventario.md) |
| Plan de M4-005 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL (candado de fila con ajustes simultáneos, CHECK, disparador de solo inserción, claves foráneas). La integración en `test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (9 pruebas).
* «Corrige negativo» ejecuta el consumidor de ventas y consulta la API real de alertas de M4-011 con acceso a datos en memoria.
* M3-014 (devolución del cliente) aún no existe: `DEVOLUCION_CLIENTE` se prueba como motivo de un ajuste positivo.
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend; `npm test` en `frontend/`. Los tokens se firman en la prueba con un par RSA generado al vuelo; el reloj es fijo (`2026-12-04T15:30:00Z`, 10:30 del 4 de diciembre en Bogotá).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M4 en `localhost:3004` y el frontend en `localhost:5174`; usuarios `AUX_FARMACIA` y `ADMIN_CLINICA` de M0 con dos sedes.
* **Datos de prueba**: amoxicilina con un lote de 10 (`AMX-A`), uno vencido con 5 (`AMX-VIEJO`) y uno en −3 (`AMX-NEG`).

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pasaron las 25 e2e de `test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`, las 70 pruebas de dominio y aplicación de `registrar-ajuste-de-inventario.service.spec.ts`, las 6 de `ajuste-infraestructura.spec.ts` y 12 de `frontend/src/pages/inventario/RegistrarAjusteDeInventario.test.tsx`. En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node. También pasaron la comprobación de tipos, ESLint, Prettier y la compilación del backend. El frontend compiló con TypeScript y Vite, usando la misma carga directa de su configuración.

##### Escenarios de la spec

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Conteo: lote con 10, se cuentan 8 → ajuste negativo de 2 con motivo conteo físico | e2e «Escenario «Conteo»…» (201, lote en 8, cantidad contada guardada y movimiento `AJUSTE_NEGATIVO` de −2 en el kardex); unitaria «Escenario «Conteo»…»; integración «Escenario «Conteo»…»; frontend «Escenario «Conteo»…» (envía `cantidadContada` como texto, motivo `CONTEO_FISICO`, sede activa y recarga) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-2 Baja por vencimiento: lote vencido con 5 → queda en 0 con motivo vencimiento | e2e «Escenario «Baja por vencimiento»…»; unitaria «Escenario «Baja por vencimiento»…»; frontend «Escenario «Baja por vencimiento»…» (el lote vencido tiene su botón «Ajustar») | Pasa |
| US1-3 Corrige negativo: lote en −3, ajuste +3 con motivo corrección → queda en 0 y la alerta desaparece | e2e «Escenario «Corrige negativo»…» (la venta genera `EXISTENCIA_NEGATIVA` y el ajuste la elimina de M4-011, con saldo 0 y filtro de M4-004 vacío); unitaria «Escenario «Corrige negativo»…»; integración «un lote negativo se corrige…»; frontend «Escenario «Corrige negativo»…» (abre sumando con motivo Corrección) | Pasa con PostgreSQL 16 real el 8-dic-2026. La desaparición de la alerta está cubierta en e2e. |
| US1-4 Excede: lote con 2, negativo de 5 → rechazo con el aviso de la spec | e2e «Escenario «Excede»…» (409 `AJUSTE_EXCEDE_EXISTENCIA`, mensaje exacto, nada cambia); unitaria «Escenario «Excede»…»; integración «Escenario «Excede»…»; frontend «Escenario «Excede»…» (aviso en la ventana, que sigue abierta) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-5 Daño: lote con 10, negativo de 2 con motivo daño → queda en 8 y el kardex muestra el ajuste con el motivo | e2e «Escenario «Daño»…» (kardex: `AJUSTE_NEGATIVO`, −2, saldo 8, «Ajuste · Daño»); unitaria «Escenario «Daño»…»; integración «un ajuste guarda el ajuste, el movimiento…»; frontend «Escenario «Daño»…» (cantidad como texto) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: un ajuste no se edita ni se borra, se compensa con otro | e2e «caso límite «Un ajuste no se edita ni se borra…»» (PUT, PATCH y DELETE dan 404; +2 después de −2 deja el lote igual y dos movimientos); unitarias «el puerto de ajustes solo sabe crear y bloquear el lote…» y «un error se compensa con otro ajuste…»; adaptador «caso límite «no se edita ni se borra»…»; integración (disparador) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: el motivo otro exige observación | e2e «caso límite «El motivo otro exige observación»…» (400 con el campo `observacion`; con observación se registra); unitarias «FR-002 / caso límite «El motivo otro exige observación»…» (2); frontend «caso límite «El motivo otro exige observación»…»; integración (CHECK) | Pasa con PostgreSQL 16 real el 8-dic-2026. |

| Corrección de auditoría: contar en un lote que el sistema tiene en 0 (M4-004 no lo lista) | e2e «Lote en 0: GET /api/ajustes/lotes lista también el lote en 0…» (la lista de existencias de M4-004 no lo trae, la nueva consulta sí, y un conteo de 4 lo deja en 4 con ajuste POSITIVO) y «Lote en 0: GET /api/ajustes/lotes valida el producto…» (400, 404, aislamiento, 403 de sede y de rol, 401); unitarias «Lote en 0 · …» (4: lista con ceros y negativos y sin otra sede, conteo de 5 en lote en 0, 404 y 400, aislamiento); adaptador «listarLotesDeProducto…»; integración «Lote en 0…»; frontend «Lote en 0: «Otro lote» ofrece también los lotes en 0…» y «…si no se pueden cargar los lotes…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |

##### Requisitos funcionales, reglas de negocio y no funcionales

| Requisito | Prueba automática | Resultado |
|---|---|---|
| FR-001 ajuste positivo, negativo o conteo de un lote de la sede activa | Unitarias «FR-001: …» (positivo suma, conteo mayor es positivo, contar 0, contar 0 en −3, conteo igual no se ajusta, decimales exactos, conteo con tipo y cantidad a la vez, ids no uuid, lote de otra sede, de otro producto o inexistente, producto inexistente o archivado, lote de otra clínica, orden de errores); e2e «FR-001: …» (roles y 401, sede y lote de la sede activa, conteo positivo y sin diferencia, 404 de producto y de lote con aislamiento y archivado, cantidad inválida, datos inválidos); frontend «FR-001: cantidad vacía, cero o con 3 decimales…» | Pasa |
| FR-002 motivo obligatorio (7 motivos) y observación si es «Otro» | Unitarias «FR-002: …» (motivo ausente o inexistente, observación de más de 500, `DEVOLUCION_CLIENTE` como ajuste positivo, texto de cada motivo); e2e «FR-002: cada motivo se acepta…» y «FR-002: DEVOLUCION_CLIENTE…» (motivo en el kardex); frontend «FR-002: el motivo es obligatorio y se ofrecen los de la spec…» | Pasa |
| FR-003 un negativo no deja el lote por debajo de cero | Unitarias «FR-003: …» (igual a la existencia sí, un centavo de más no, lote negativo, dos negativos seguidos, positivo sin tope, cálculo de dominio); e2e «FR-003: …» y «FR-003 / NFR-001: ajustes negativos simultáneos…» (6 de existencia, 5 ajustes de 2: 3 pasan y 2 se rechazan; en memoria); integración «FR-003 / NFR-001: ajustes negativos simultáneos…» (candado de fila) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| FR-004 movimiento AJUSTE_POSITIVO / AJUSTE_NEGATIVO en el kardex | Unitarias «FR-004: …» (2); e2e «FR-004: …» (tipo, cantidad con signo, saldo, origen `AJUSTE`, referencia con el motivo, autor, hora) | Pasa |
| BR-001 todo ajuste lleva motivo y queda en el kardex | Unitarias «BR-001: …» (9: uno por motivo, sin motivo no se escribe nada, el modelo no se construye sin motivo OTRO con observación); e2e «BR-001: …» (uno rechazado no deja ajuste ni movimiento) | Pasa |
| NFR-001 auditoría completa | Unitarias «NFR-001: …» (auditoría de quién y cuándo, falla del movimiento, falla del guardado, una sola transacción); e2e «NFR-001: la auditoría guarda quién…» y «NFR-001: todo o nada…»; integración «todo o nada…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| SC-001 el 100% de los ajustes queda en el kardex con su motivo | Unitaria «SC-001: 7 ajustes…»; e2e «SC-001: …» (7 motivos, 7 movimientos con «Ajuste · <motivo>») | Pasa |
| Roles y sede (`AUX_FARMACIA`, `ADMIN_CLINICA`; otros 403; sin sede o sede ajena 403; sin token 401) | e2e «FR-001: auxiliar de farmacia y administrador…» y «FR-001: exige X-Sede-Id…»; unitaria «la clínica sale del token y la sede debe estar entre las del token» | Pasa |
| Aislamiento entre clínicas y sedes | e2e (lote de otra clínica y de otra sede, producto de otra clínica); unitarias; adaptador (`where` con `clinicaId`, sede y producto); integración «aislamiento…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Importes como texto decimal | Unitarias (decimales exactos 0,10 + 0,20); e2e «cantidad inválida…» (número JSON = `CANTIDAD_INVALIDA`); frontend (cantidad como texto) | Pasa |
| OpenAPI | e2e «/docs-json documenta POST /api/ajustes…» | Pasa |
| Pantalla: botón «Ajustar» por lote, cancelar, errores por campo | frontend «cada lote con existencia tiene su botón «Ajustar»…» y «errores del servidor por campo…» | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: «un ajuste negativo no deja el lote por debajo de cero» (fallan 5 unitarias y 4 e2e) y «el motivo otro exige observación» (falla 1 unitaria y 1 e2e) hacen fallar sus pruebas cuando se rompen.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (9 pruebas).
2. Con M0 y M4 vivos: en «Existencias y kardex» pulsar «Ajustar» en un lote, contar un valor distinto y ver el aviso; abrir el kardex del producto y ver el ajuste con su motivo; intentar restar más de lo que hay y ver el aviso.
