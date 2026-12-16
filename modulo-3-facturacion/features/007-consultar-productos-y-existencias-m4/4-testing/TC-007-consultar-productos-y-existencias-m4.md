<!-- Feature M3-007 -->
# Casos de prueba de la consulta de productos y existencias

**TC-007-consultar-productos-y-existencias-m4** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1 · En revisión.

[Especificación](../1-functional/consultar_productos_y_existencias_m4.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Comprobar la consulta desde Caja sin guardar catálogo. Aplicación completa con JWT de prueba, Prisma y puerto de Farmacia simulados. El contrato usa el cliente real con un servidor HTTP local. Ruta base `/api/farmacia/productos`. Los nombres de los escenarios coinciden en `test/contract/s-m4-01.client.contract.spec.ts`, `test/unit/caja/consultar-productos-y-existencias-m4.service.spec.ts` y `test/e2e/consultar-productos-y-existencias-m4.e2e-spec.ts`.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Búsqueda | Como CAJERO con sede, buscar « alimento ». M4 devuelve dos alimentos. | 200 con página, productos y lotes completos. | Pasa. Precios 12500.50 y 0.00, impuestos GENERAL y EXENTO, existencias -2.00 y 0.00 como texto. |
| US1.2 No existe | Consultar el id con 404 estructurado de M4. | 404 PRODUCTO_NO_ENCONTRADO sin reintento. | Pasa. «El producto no existe en Farmacia.» |
| US1.3 M4 caído | Dejar la búsqueda sin respuesta con timeout de 500 ms. | 424 FARMACIA_NO_DISPONIBLE. | Pasa. «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.» |

## Límites y controles

| Prueba | Acción y resultado real |
|---|---|
| Unitarias ProductoVendible y contrato «200 malformado», «rechaza un importe» | Pasa. Al faltar un campo, usar un tipo incorrecto o recibir una cantidad numérica se rechaza toda la respuesta. Se conservan ceros y negativos permitidos y se descartan extras. |
| E2E «400», «Exige sesión», «Id inválido», «Detalle», «OpenAPI» | Pasan. Campo marcado, 401 sin sesión, 403 para VETERINARIO o sede ausente o ajena, 404 sin llamar, 200 de administrador y ambas rutas en /docs. |
| Contrato «reenvía», «HTTP», «404 fuera de contrato», «error de red» | Pasan. Solo q y filtro opcional, las cuatro cabeceras y 424 ante respuestas imprevistas. |
| Tope de `q` «rechaza q de más de 100», «cuenta los caracteres», e2e «q de 101 caracteres» y «q con espacios alrededor» | Pasan. 101 caracteres dan 400 DATOS_INVALIDOS («Escriba como máximo 100 caracteres.») sin llamar a M4; 100 caracteres, con o sin espacios alrededor, pasan; se cuentan caracteres y no unidades UTF-16. |
| Pila completa «la búsqueda del cajero llega a M4…», «el detalle…» y «una búsqueda de más de 100…» | Pasan. Sin reemplazar el puerto, un servidor local recibe `X-Sede-Id`, `Authorization`, `X-Modulo-Cliente: FACTURACION` y `X-Correlacion-Id` y el cajero recibe el producto traducido. Seis búsquedas largas no llegan a M4 ni abren el circuito. |
| Contrato «HTTP 201, 204 y 302 fuera de contrato» y «404 fuera de contrato» con `detalles` o `ruta` mal formados | Pasan. Se traducen a 424 y cuentan como fallo: al quinto se abre el circuito. Un 404 con `detalles` bien formados sigue siendo 404 de negocio. |
| NFR-001 «al quinto fallo», «el 404 de negocio», «M4 caído» y entorno | Pasan. Timeout de 500 ms, cinco fallos abren, cero llamadas adicionales a 29 999 ms, una prueba exitosa a 30 000 ms simulados. Seis 404 de negocio mantienen cerrado el circuito. |

**SC-001** Con las correcciones de la auditoría pasan 82 de 82 pruebas de la selección (unitarias y contrato) y 26 de 26 e2e (21 con el puerto simulado y los casos nuevos, más la pila completa con un servidor local). Rupturas de las correcciones en [implementación](../3-implementation/implementacion.md#correcciones-de-la-auditoría). Severidad crítica para sede incorrecta o precio supuesto y mayor para errores de traducción.

<!-- Feature M3-008 -->
## Regresión de la unidad de venta

Pasan la unitaria de `productoVendibleDesde` en `test/unit/caja/consultar-productos-y-existencias-m4.service.spec.ts` y «unidad en blanco se traduce a 424» en `test/contract/s-m4-01.client.contract.spec.ts`. Con tres espacios en unidad, el cliente rechaza la respuesta y entrega FARMACIA_NO_DISPONIBLE.
