<!-- // Feature M4-003 -->
<!-- // Feature M4-012 -->
### Especificación del caso de prueba: Registrar entrada de mercancía (M4-003)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/registrar_entrada_de_mercancia.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-003-RegistrarEntradaDeMercancia
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el auxiliar de farmacia registra la mercancía que llega de un proveedor a su sede, con lote, vencimiento, cantidad y costo; que cada ítem crea o aumenta su lote y deja un movimiento de entrada en el kardex con su saldo; que se rechazan lotes vencidos, sin lote en productos que lo exigen y códigos de lote con otro vencimiento; y que cantidad y movimiento se guardan juntos.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-003 | Especificación | [registrar_entrada_de_mercancia.md](../1-functional/registrar_entrada_de_mercancia.md) |
| Plan de M4-003 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el incremento atómico real con entradas simultáneas, los CHECK, el disparador del kardex ni el aislamiento con la base. La integración en `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (11 pruebas).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real. Desde M4-006 el formulario ofrece los productos con `GET /api/productos` (el auxiliar de farmacia sí puede).
* «Ver los lotes en las existencias» es de M4-004: aquí se comprueban las existencias leyendo el almacén en memoria.

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend; `npm test` en `frontend/`. Los tokens se firman en la prueba con un par RSA generado al vuelo; el reloj es fijo (`2026-12-04T15:30:00Z`, 10:30 en Bogotá).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M4 en `localhost:3004` y el frontend en `localhost:5174`; usuarios `AUX_FARMACIA` y `ADMIN_CLINICA` de M0, con una sede.
* **Datos de prueba**: un proveedor activo; amoxicilina (medicamento, lote), vacuna antirrábica (lote) y gasas (insumo, sin lote); lote `AMX0925` con vencimiento `2027-09-30`.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pasaron las 25 e2e de `test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts`, 66 unitarias (28 de dominio, 27 del caso de uso y 11 de adaptadores) y 13 pruebas de `frontend/src/pages/inventario/RegistrarEntradaDeMercanciaPage.test.tsx`. En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Entrada: 100 tabletas del lote AMX0925 (vence 2027-09) → lote con 100 y kardex con la entrada y su costo | e2e «Entrada: factura con 100 tabletas…»; unitaria «Entrada: 100 tabletas…»; frontend «Registrar: valida en pantalla…» | Pasa |
| US1-2 Lote existente: 20 + 50 → 70 | e2e «Lote existente…»; unitaria «Lote existente…» | Pasa |
| US1-3 Otro vencimiento: «Ese código de lote ya existe con otra fecha de vencimiento» | e2e «Otro vencimiento…»; unitaria «Otro vencimiento…»; frontend «un rechazo del servidor (lote con otro vencimiento)…» | Pasa |
| US1-4 Sin lote: «Este producto exige código de lote y fecha de vencimiento» | e2e «Sin lote…»; unitaria «Sin lote…»; dominio «vacuna o medicamento sin código o sin fecha…»; frontend (marca código y fecha antes de enviar) | Pasa |
| US1-5 Vencido: «El lote está vencido» | e2e «Vencido…» (el día de hoy sí sirve); unitarias «Vencido…» y «el día de hoy en la zona de la clínica…» (reloj fijo a las 22:00 en Bogotá) | Pasa |
| Caso límite: un producto sin lote va al lote técnico `SIN-LOTE` de la sede | e2e «caso límite 1…»; unitaria «caso límite 1…»; dominio «un producto que no maneja lote va al lote técnico…»; frontend (no pide lote) | Pasa |
| Caso límite: una existencia negativa se compensa | e2e «caso límite 2…»; unitaria «caso límite 2…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: una entrada no se edita | e2e «caso límite 3…» (PUT, PATCH y DELETE → 404); unitaria «caso límite 3…» (los puertos no tienen cambio ni borrado) | Pasa |
| FR-001 roles, sede activa y datos | e2e «FR-001: auxiliar y administrador…», «exige X-Sede-Id…», «datos inválidos…», «cantidad inválida…», «proveedor: inexistente…», «producto: inexistente…»; unitaria «orden de errores…» | Pasa |
| FR-002 / BR-002 lote y movimiento por ítem con el saldo | e2e «SC-001…»; unitarias «dos ítems del mismo lote…», «SC-001…»; adaptadores «suma con increment…» | Pasa |
| FR-004 listar y mostrar | e2e «FR-004: lista las entradas de la sede…»; unitarias de lista y detalle; frontend «carga, muestra la tabla…», «el detalle muestra ítems…», «filtra por fechas…» | Pasa |
| NFR-001 consistencia: cantidad y movimiento juntos, sin perder cantidades | e2e «NFR-001: todo o nada…» y «entradas simultáneas…»; unitarias «NFR-001…» (3); adaptadores (incremento sin leer antes); integración con PostgreSQL | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Orden de candados de lotes | Unitaria «asegura todos los lotes y luego toma los candados en orden de producto y código de lote». Dos ítems del mismo producto usan el UUID con distinta combinación de mayúsculas y minúsculas. Todas las llamadas a asegurar lotes y guardar ítems anteceden a la primera actualización de existencia. | Pasa. Al quitar la ordenación, falla por la secuencia de lotes. |
| SC-001 el 100% de las entradas deja un movimiento por ítem | e2e «SC-001…»; unitaria «SC-001…» | Pasa |
| Importes exactos (decimal.js) | dominio «importes con decimal.js»; e2e «importes con decimal.js…» (0,10 × 3 = 0,30; 2,50 × 0,15 = 0,38) | Pasa |
| Aislamiento entre clínicas y sedes | e2e «aislamiento…», «la existencia es de la sede…»; unitarias «la existencia de una clínica no se mezcla…», «mover rechaza un lote…»; adaptadores (`where` con `clinicaId`); arquitectura; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| T025 de M4-002: con movimientos no se cambia lote ni unidad | e2e «T025 de M4-002…» (tras una entrada real); adaptador «PrismaMovimientosProductoAdapter…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| T026 de M4-002: archivar no borra el kardex | e2e «T026 de M4-002…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. La parte de `GET /api/productos` se comprueba en M4-006. |
| OpenAPI | e2e «/docs-json documenta las 3 rutas…» | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: el control de otro vencimiento y el de lote vencido hacen fallar sus pruebas cuando se rompen.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (11 pruebas).
2. Con M0 y M4 vivos: registrar la entrada de 100 tabletas como auxiliar de farmacia, ver el aviso y la fila en la lista, y abrir el detalle.
3. Registrar dos entradas casi a la vez del mismo lote y comprobar que la existencia suma ambas.
