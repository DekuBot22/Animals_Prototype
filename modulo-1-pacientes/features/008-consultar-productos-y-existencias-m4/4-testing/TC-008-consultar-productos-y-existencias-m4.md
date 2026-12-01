### Especificación del caso de prueba: Consultar productos y existencias (M4) (M1-008)
**Creado**: 2026-12-01  **Enlace a spec/plan**: [spec](../1-functional/consultar_productos_y_existencias_m4.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado contra una Farmacia simulada; manual contra M4 real pendiente)

#### Resumen de la prueba

**ID del caso**: TC-008-ConsultarProductosYExistenciasM4
**Producto y versión**: M1 Pacientes (backend NestJS) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que M1 consulta a Farmacia (M4) el servicio `S-M4-01` en nombre del veterinario y para su sede, con el token del usuario y las cabeceras acordadas; que interpreta el 100% de las respuestas como dice el contrato (datos válidos, producto inexistente, o falla de Farmacia); que nunca sustituye un dato faltante por un valor supuesto; que limita la espera (500 ms) y deja de consultar a M4 tras 5 fallos seguidos durante 30 s; y que no guarda copia del catálogo.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-008 | Especificación | [consultar_productos_y_existencias_m4.md](../1-functional/consultar_productos_y_existencias_m4.md) |
| Plan de M1-008 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del servicio | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [S-M4-01-consultar-productos-y-existencias.md](../2-technical/contracts/S-M4-01-consultar-productos-y-existencias.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* **M4 no existe todavía**: todo se prueba contra `test/support/farmacia-simulada.ts`, un servidor HTTP que responde según el documento de la raíz. No hay prueba con el M4 real (M4-006).
* Los 30 s del circuito y los 500 ms por defecto se prueban con el transporte y el reloj simulados de Jest (con los valores reales); el timeout contra un servidor real usa 50 u 80 ms frente a un servidor que nunca responde.
* La feature no crea tablas ni migración, y no tiene pantalla (la spec no la pide): no hay prueba contra PostgreSQL ni de navegador.
* Ninguna prueba depende de la fecha ni de la hora reales.

##### Precondiciones
* **Entorno automático**: Node 22, `npm test`, `npm run test:e2e` en el backend.
* **Entorno manual**: M0 en `localhost:3000`, M1 en `localhost:3001` con `FARMACIA_BASE_URL` apuntando a M4 (o al simulador), un usuario `VETERINARIO` con una sede, y un producto con dos lotes con existencia en esa sede.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/contract/s-m4-01.client.contract.spec.ts` (105), `test/unit/clinica/farmacia-circuito.spec.ts` (14), `test/unit/clinica/consultar-productos-y-existencias-m4.service.spec.ts` (23), `test/e2e/consultar-productos-y-existencias-m4.e2e-spec.ts` (27) y `test/architecture/marca-y-aislamiento.spec.ts` (9 de M1-008); todas pasan. «Pasa» es el resultado real de Jest en la última corrida.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Consulta exitosa: M4 responde con el producto y dos lotes; M1 lo busca → recibe precio base, categoría de impuesto, si es facturable y los lotes en orden FEFO | contrato «Consulta exitosa: M4 responde con el producto y dos lotes → recibe precio base, categoría de impuesto, si es facturable y los lotes en orden FEFO» (compara además con la tabla del contrato); «los lotes llegan en el orden de M4 (FEFO) y los de cantidad 0 o negativa se conservan al final»; e2e «Consulta exitosa…» y «busca en Farmacia y devuelve los campos de S-M4-01…» | Pasa |
| US1-2 Producto inexistente: M4 responde «El producto no existe en Farmacia»; M1 consulta por id → lo informa sin reintentar | contrato «Producto inexistente: M4 responde 404 PRODUCTO_NO_ENCONTRADO → informa «El producto no existe en Farmacia.» sin reintentar» (una sola llamada); e2e «Producto inexistente: 404 PRODUCTO_NO_ENCONTRADO…»; unitaria «un producto que Farmacia no tiene es PRODUCTO_NO_ENCONTRADO…»; circuito «un producto inexistente no cuenta para el circuito»; regla crítica verificada rompiéndola | Pasa |
| US1-3 M4 caído: M4 no responde a tiempo; M1 consulta → «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos» | contrato «M4 caído: M4 no responde a tiempo → 424 FARMACIA_NO_DISPONIBLE…» (servidor que nunca responde); e2e «M4 no responde a tiempo → 424 con el mensaje de la spec…»; circuito «cada petición a M4 lleva timeout de 500 ms…», «si el transporte nunca responde, el breaker corta a los 750 ms…». La pantalla que sigue con los servicios es de M1-010 | Pasa |
| Caso límite: datos mal formados o importes en un formato no admitido se tratan como si M4 no hubiera respondido a tiempo (T018) | contrato «casos límite» (27 respuestas × detalle y búsqueda: importe como número JSON, con coma, con más de 2 decimales, negativo, vacío o nulo; cantidades como número; fecha imposible; uuid inválido; categorías desconocidas; campos faltantes; `items` ausente o no lista); e2e «respuesta mal formada de M4 (precio como número) → 424, nunca un precio supuesto»; unitarias de dominio; regla crítica verificada rompiéndola | Pasa |
| Caso límite: M1 no guarda copia del catálogo de M4 (T019) | contrato «M1 no guarda copia del catálogo de M4: cada consulta va a M4 (no hay caché)»; arquitectura «T019: … sin tablas ni migración ni Prisma ni SQL ni caché en la feature» | Pasa |
| FR-001 Consultar en nombre del usuario y para su sede | contrato «reenvía el token del usuario, X-Sede-Id, X-Modulo-Cliente: PACIENTES y X-Correlacion-Id»; e2e «reenvía a Farmacia el token del veterinario, su sede, X-Modulo-Cliente y la correlación»; circuito «el token, la sede, el módulo y la correlación del usuario viajan en la petición» | Pasa |
| FR-002 / NFR-001 Límite de tiempo y circuito: 5 fallos seguidos y 30 s | circuito: «con 4 fallos seguidos sigue llamando a M4; al quinto el circuito se abre», «con el circuito abierto responde 424… sin llamar a M4», «a los 30 s prueba de nuevo…», «si la prueba de los 30 s falla, el circuito vuelve a abrirse», «un éxito reinicia la cuenta», «una respuesta mal formada sí cuenta como fallo»; e2e «con 5 fallos seguidos el circuito se abre…»; regla crítica verificada rompiéndola | Pasa |
| FR-003 Distinguir producto inexistente de falla de M4 | contrato: tabla «Traducción en el cliente» (14 fallas × detalle y búsqueda: 500, 503, 502, 400, 401, 403 ×2, 409, 404 con otro código, 404 sin `ErrorApi`, JSON malformado, sin cuerpo, texto, `null`), «un 404 PRODUCTO_NO_ENCONTRADO en la búsqueda… también es FARMACIA_NO_DISPONIBLE», «error de red», «un mensaje técnico de la falla no llega al usuario» | Pasa |
| FR-004 Nunca un valor supuesto | contrato (casos límite); arquitectura «FR-004: ni el cliente ni el dominio sustituyen un dato que falta…» | Pasa |
| BR-001 M4 es la dueña del precio | contrato «…el precio nuevo de M4, sin copia vieja»; e2e (precio de M4 tal cual) | Pasa |
| SC-001 El 100% de las respuestas se interpreta como se acordó | contrato: copia de la feature igual a la raíz, lo que el cliente asume leído del documento, el simulador cumple el contrato, el comprobador detecta campo que falta, que sobra y tipo equivocado | Pasa |
| Seguridad: rol y sede del proxy | e2e: 401 sin token, 403 `PROHIBIDO` para RECEPCIONISTA, CAJERO, AUX_FARMACIA y ADMIN_CLINICA, 403 `SEDE_NO_PERMITIDA` sin cabecera o con sede ajena; en todos, M4 no recibe llamada | Pasa |
| Consulta inválida (400) | e2e: sin `q`, `q` de 1 carácter o en blanco, categoría no permitida, página 0, tamaño 101, parámetro ajeno; unitarias de `validarConsultaDeProductos`; M4 no recibe llamada | Pasa |
| T020 OpenAPI | e2e «documenta los dos endpoints con rol, cabeceras y errores» | Pasa |

##### Pasos manuales pendientes (cuando exista M4-006)

| Paso | Acción | Datos | Resultado esperado | Pasa/Falla |
|:---:|---|---|---|:---:|
| 1 | `GET /api/farmacia/productos?q=vacuna` con el token de un veterinario y su `X-Sede-Id` | Producto con dos lotes en la sede | 200 con precio base, categoría de impuesto, `facturableEnAtencion` y los lotes en orden FEFO | [ ] |
| 2 | `GET /api/farmacia/productos/{id}` de un producto que no existe | Id inexistente | 404 `PRODUCTO_NO_ENCONTRADO` «El producto no existe en Farmacia.» | [ ] |
| 3 | Apagar M4 y consultar | M4 detenida | 424 `FARMACIA_NO_DISPONIBLE` «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.» en menos de 1 s | [ ] |
| 4 | Con M4 apagada, 5 consultas seguidas; encender M4; consultar de inmediato y a los 30 s | M4 apagada y luego encendida | Las 5 fallan; la siguiente falla sin llamar a M4; pasados 30 s la consulta funciona | [ ] |
| 5 | Consultar con un usuario de caja o de farmacia | Usuario `CAJERO` | 403 `PROHIBIDO` | [ ] |
| 6 | Comprobar con el equipo de M4 que lo que responde cumple la tabla de campos de `S-M4-01` (importes y cantidades como texto) | Respuesta real de M4 | Sin diferencias con el contrato | [ ] |

--------------------------------------------------------------------------------

#### Resultado de la última corrida

Backend: `npm test` 868 pasan, 89 omitidas (integración), 50 de 59 suites (las 151 nuevas de M1-008: 105 de contrato, 14 del circuito, 23 del dominio y caso de uso, 9 de arquitectura); `npm run test:e2e` 325 de 325 (27 nuevas). Frontend: `npm test` 147 de 147 y `npm run build` en verde (sin cambios en esta feature). Los números salen de la salida de Jest y Vitest.
