<!-- // Feature M4-002 -->
<!-- // Feature M4-012 -->
### Especificación del caso de prueba: Gestionar productos (M4-002)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/gestionar_productos.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-002-GestionarProductos
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el administrador de una clínica crea, edita y archiva productos con código único, precio decimal exacto (>= 0, 2 decimales) y las reglas de lote y receta por categoría; que cada cambio de precio o de categoría de impuesto queda en el historial; que el stock mínimo se define solo para las sedes del usuario; y que nada se borra.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-002 | Especificación | [gestionar_productos.md](../1-functional/gestionar_productos.md) |
| Plan de M4-002 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el índice único, los CHECK, las claves foráneas, el `NUMERIC(12,2)` ni la carrera real entre dos altas. La integración en `test/integration/catalogo/gestionar-productos.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (8 pruebas).
* La suite consulta las alertas de M4-011 a través de su API. La consulta de productos desde M1 se cubre en M4-006.
* El caso límite «con movimientos» se prueba con un doble de movimientos: las tablas de lotes y kardex nacen en M4-003.
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real (SSO, CORS y `GET /api/sedes`).

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend; `npm test` en `frontend/`. Los tokens se firman en la prueba con un par RSA generado al vuelo; el reloj es fijo (`2026-12-04T15:30:00Z`, 10:30 en Bogotá).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M4 en `localhost:3004` y el frontend en `localhost:5174`; un usuario `ADMIN_CLINICA` de M0 con una o más sedes, y al menos un proveedor de M4-001.
* **Datos de prueba**: producto `AMX-250` «Amoxicilina 250 mg» (medicamento, tableta, `1200.00`, impuesto excluido); producto `GAS-01` «Gasas estériles» (insumo, unidad, `800.00`, sin cobro aparte).

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-productos.e2e-spec.ts` (30), `test/unit/catalogo/` (54 entre 27 de dominio, 17 del caso de uso y 10 de los adaptadores) y `frontend/src/pages/catalogo/GestionarProductosPage.test.tsx` (18) más `frontend/src/lib/importes.test.ts` (4). Los totales al final corresponden a la última corrida de Jest y Vitest.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Medicamento: código nuevo, amoxicilina 250 mg, tabletas, 1.200, excluido → activo, con receta y lote | e2e «Medicamento: dado un código que no existe…»; unitarias «Medicamento: crea activo con auditoría, receta y lote…» y de dominio «crea activo, versión 1, código en mayúsculas…»; frontend «Crear: valida en pantalla; medicamento deja el lote marcado y bloqueado…» | Pasa |
| US1-2 Insumo incluido: gasas sin cobro aparte | e2e «Insumo incluido: unas gasas estériles…» (`facturableEnAtencion` falso, sin lote ni receta por defecto) | Pasa (el descuento del inventario sin cobro es de M4-007 y M3) |
| US1-3 Cambio de precio: 1.200 → 1.300 queda en el historial; lo ya dispensado conserva 1.200 | e2e «Cambio de precio…» (dos filas, la anterior intacta); unitaria «Cambio de precio: queda en el historial…»; adaptador «registrar solo crea…» (sin operación de cambio ni borrado); frontend «Historial: muestra cada cambio…» | Pasa (lo dispensado es de M4-009) |
| US1-4 Código repetido: «Ya existe un producto con ese código» | e2e «Código repetido…» y «el mismo código en otra clínica se permite…»; unitarias «Código repetido…» y «una carrera por el código… se deshace entera»; frontend «código repetido y precio inválido del servidor…»; integración (índice y carrera reales) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US2-1 Mínimo: amoxicilina en la sede A, mínimo 50 | e2e «Mínimo: dada amoxicilina en la sede A…» y «Mínimo: al bajar la existencia de amoxicilina de 50 a 30…» (sin alerta a 50, `STOCK_BAJO` a 30); unitaria «Mínimo: define el mínimo de la sede del usuario…»; frontend «Stock mínimo: ofrece solo las sedes del usuario…» | Pasa con la API de M4-011 |
| US2-2 Otra sede: una sede fuera de las del usuario se rechaza | e2e «Otra sede: una sede que no está entre las sedes del usuario…» (403 `SEDE_NO_PERMITIDA`, no guarda ninguna); unitaria «Otra sede…»; frontend «Stock mínimo: SEDE_NO_PERMITIDA del servidor se muestra…» | Pasa |
| Caso límite: medicamento y vacuna siempre manejan lote; el medicamento requiere receta por defecto (editable) | e2e «medicamento y vacuna siempre manejan lote…» y «el medicamento requiere receta por defecto y es editable»; unitarias de dominio (vacuna, insumo, receta editable); frontend «al elegir insumo el lote se puede decidir…» y `cuerpoDe`; integración «los CHECK y las claves foráneas de la migración son la última defensa» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: no se cambia el lote ni la unidad con movimientos | e2e «con movimientos no se cambia el manejo de lote ni la unidad…» y «sin movimientos sí se cambian…»; unitarias homónimas; frontend «CAMBIO_NO_PERMITIDO…» | Pasa con doble de movimientos (los reales llegan con M4-003) |
| Caso límite: archivar no borra | e2e «archivar no borra…» (sale del catálogo activo, 404 en las demás rutas, fila e historial conservados, código ocupado); unitaria «Archivar…»; frontend «Archivar: pide confirmación…» y «un producto archivado no ofrece acciones» | Pasa (kardex y «deja de ofrecerse» en M4-006: pendientes de esas features) |
| FR-001 crear, editar, archivar con proveedor preferido | e2e «proveedor preferido…» (de la clínica sí; inexistente o de otra clínica, 404); unitaria «proveedor preferido que no existe…»; frontend «Editar: el código queda bloqueado…» | Pasa |
| FR-002 código único, precio >= 0 con 2 decimales, reglas de lote | e2e «FR-002: precio con 3 decimales, negativo o número JSON es 400 PRECIO_INVALIDO…» y «FR-002: DATOS_INVALIDOS junta todas las faltas…»; unitarias de dominio (`PrecioBase`) | Pasa |
| FR-003 / SC-001 historial de cada cambio | e2e «FR-003: un cambio solo de categoría de impuesto…» y «SC-001: todo cambio… de una serie queda en el historial, uno por cambio»; unitarias «SC-001: si guardar pierde la carrera de versión no queda fila de historial»; integración «un cambio de precio guarda el producto y la fila de historial juntos; la versión sube en uno» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| FR-004 mínimo por sede (las del usuario) | e2e «un administrador con dos sedes…» y «mínimo negativo, con 3 decimales, número JSON, lista vacía o sede repetida es 400» | Pasa |
| FR-005 no se modifican precios ya informados | El puerto del historial no tiene cambio ni borrado (prueba del adaptador); e2e «Cambio de precio…» comprueba que la fila anterior se conserva | Pasa |
| NFR-001 importes decimales exactos | e2e «NFR-001: el precio y el mínimo viajan como texto decimal con 2 decimales…» (`0.10`, `9999999999.99`); adaptador «crear manda el precio como texto…»; frontend `importes.test.ts` | Pasa |
| Concurrencia: versión vieja → `VERSION_EN_CONFLICTO` | e2e «editar con versión vieja…», «archivar con versión vieja…» y «con versión vieja es 409…» (mínimo); frontend «VERSION_EN_CONFLICTO al editar: cierra la ventana…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Errores 404, 401 y 403 | e2e «un identificador que no es UUID es 404…», «sin token: 401…» (6 rutas) y «todas las rutas son solo del administrador…» (4 roles × 6 rutas) | Pasa |
| Aislamiento entre clínicas | e2e «el mismo código en otra clínica se permite y cada una ve solo lo suyo»; unitarias del caso de uso y de los adaptadores (el `where` lleva `clinicaId`); arquitectura «ningún repositorio de feature consulta sin clinicaId»; integración con el verificador | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| OpenAPI | e2e «/docs-json documenta las 6 rutas con roles y errores» | Pasa |
| Pantalla «Productos» | frontend: carga, vacío, error con reintento, filtros, crear, editar, `CAMBIO_NO_PERMITIDO`, conflicto de versión, archivar, historial, mínimo por sede y «Sin permiso» para otros roles | Pasa |

##### Pasos manuales (pendientes, con PostgreSQL, M0 y el navegador)

| Paso | Acción | Datos | Resultado esperado | Pasa/Falla |
|:---:|---|---|---|:---:|
| 1 | Entrar como administrador y abrir «Productos» | `/configuracion/productos` | Lista vacía con la invitación a crear el primero | [ ] |
| 2 | Crear `AMX-250` con precio `1200` | Medicamento, tableta, impuesto excluido | Queda activo, con receta y lote; el precio se ve «$ 1.200,00» | [ ] |
| 3 | Crear otro `amx-250` | Mismo código | «Ya existe un producto con ese código» junto al campo | [ ] |
| 4 | Cambiar el precio a `1300` y abrir «Historial» | | Dos filas: el alta y el cambio de 1.200 a 1.300 | [ ] |
| 5 | Definir stock mínimo 50 en una sede | | Guardado; la sede ajena no aparece | [ ] |
| 6 | Archivar el producto | | Sale de la lista; con «Incluir archivados» aparece sin acciones | [ ] |
| 7 | En la base: `SELECT` de `producto` y `producto_precio_historial` | | La fila archivada y su historial siguen; el precio es `NUMERIC(12,2)` | [ ] |

--------------------------------------------------------------------------------

#### Resultado de la última corrida automática

* Pasaron 54 unitarias de la feature (`producto-dominio` 27, `gestionar-productos.service` 17, `productos-infraestructura` 10).
* Pasaron las 30 e2e de la feature.
* Integración de la feature: 8 pasan con PostgreSQL 16 real el 8-dic-2026.
* Frontend: 18 de la pantalla y 4 de importes pasan.
* En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node.
* Reglas críticas verificadas rompiéndolas a propósito: historial en el cambio de precio y sedes del usuario (ver implementacion.md, sección 7).
