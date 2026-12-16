<!-- Feature M3-008 -->
# Implementación de «Registrar venta de mostrador»

[Especificación](../1-functional/registrar_venta_de_mostrador.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Contrato](../2-technical/contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md) · [Casos de prueba](../4-testing/TC-008-registrar-venta-de-mostrador.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| HTTP | `src/infrastructure/adapters/in/http/caja/registrar-venta-de-mostrador.controller.ts` | FR-001 y FR-004. CAJERO, sede, cuerpo y ejemplos OpenAPI. |
| Dominio | `src/domain/model/caja/venta-mostrador.ts` y `src/domain/errors/{venta-sin-items,producto-requiere-receta}.error.ts` | FR-001 a FR-005. Lista, adquiriente, precio, impuestos, cantidad, advertencia, producto sin recargo y datos del evento. |
| Puertos | `src/domain/ports/in/caja/registrar-venta-de-mostrador.use-case.ts`, `src/domain/ports/out/caja/venta-mostrador.repository.port.ts` | Solicitud, respuesta, bloqueo, inserciones y creación del sobre. |
| Aplicación | `src/application/services/caja/registrar-venta-de-mostrador.service.ts` | FR-001 a FR-005, BR-001, BR-002, NFR-001. Orden de acceso a caja, Farmacia, emisión y outbox. |
| Emisión | `src/application/services/facturas/emision-factura.service.ts`, `src/domain/model/facturas/factura.ts` | FR-003 y FR-004. VENTA_MOSTRADOR con tutor nulo. CUENTA sigue exigiendo tutor. |
| Persistencia | `src/infrastructure/adapters/out/persistence/caja/prisma-venta-mostrador.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261220000000_registrar_venta_de_mostrador/migration.sql` | FR-003 y NFR-001. Bloqueo por clínica, sede, cajero y sesión. Inserción por lote y factura única por clínica. |
| Configuración | `src/infrastructure/config/{caja,facturas}.module.ts` | Reutilización del proveedor de emisión, puertos y fábrica de sobres. La ruta ya existía en modulo.config.ts. |
| Interfaz | `frontend/src/{App.tsx,lib/roles.ts,api/ventasMostrador.ts,pages/caja/RegistrarVentaDeMostradorPage.tsx}` | FR-001, FR-002, FR-004 y FR-005. Acceso, búsqueda, detalle, adquiriente, factura y enlace a cobro. |
| Pruebas | `test/support/{facturar-cuenta,venta-mostrador}.ts`, unitarias de caja, contrato, e2e, integración y Vitest identificados en [TC-008](../4-testing/TC-008-registrar-venta-de-mostrador.md) | Dos historias, control de errores, SQL, compatibilidad y reversión. |

## Recorrido

1. El controlador delega la validación al dominio. La lista admite de 1 a 100 productos distintos, con UUID normalizado y cantidad en texto entre 0.01 y 99999999.99. Se usan los lectores de M3-010 para Otro. La emisión verifica el correo cuando corresponde.
2. La consulta de sesión de M3-011 evita llamar a Farmacia sin caja en la sede. Se consulta cada producto con M3-007 fuera de la transacción. El precio y la categoría de impuesto proceden de esa lectura. La existencia se compara con decimal.js y una diferencia negativa produce una advertencia. Un producto con receta detiene toda la venta.
3. En la transacción se vuelve a buscar la misma sesión abierta con FOR SHARE. El cierre usa FOR UPDATE. Los cargos de producto llevan la sede, la venta y la línea de origen. Se omiten las columnas opcionales de tutor, mascota, hospitalización y recargo para dejarlas nulas. La emisión recibe los ids y la misma transacción, comprueba los cargos, calcula IVA, asigna número y marca las filas FACTURADO.
4. El INSERT de venta devuelve registrada_en de PostgreSQL. Es el mismo now() de fecha_servicio y emitida_en. La hora de registro se convierte a la zona de la clínica, ocurridoEn usa el puerto de reloj y FabricaSobres aporta zona, correlación y clínica. OutboxRepository.agregar participa en la misma transacción. El cliente recibe solo el resumen y las advertencias. M3 no modifica inventario.
5. La interfaz vuelve a consultar la caja si cambia la versión o se pierde la apertura. Al cambiar de sede se reinicia el detalle para no mezclar existencias. La búsqueda incluye productos agotados. La pantalla presenta la advertencia antes de confirmar, muestra los avisos de la respuesta y enlaza a M3-012 desde «Cobrar».

## Decisiones y compatibilidad

- Las decisiones de Orquestación están en las [Notes](../2-technical/plan.md#notes). **Decisión de implementación (por confirmar)**. Se conserva la identidad de la sesión consultada antes de ir a Farmacia. Si el turno se reemplaza durante la consulta, el intento se rechaza con CAJA_NO_ABIERTA. Las consultas de productos se hacen en paralelo y se conserva el orden de entrada. Se trata null como ausencia de adquiriente, siguiendo el lector de M3-010. La prueba de contrato usa el sufijo .spec.ts para que Jest la descubra.
- Orquestación declaró `decimal.js` 10.6.0 como dependencia directa del frontend. La página de venta compila con TypeScript.
- El consumidor de M4-010 pasa por ProcesarEventoService, validarSobre y leerVentaMostrador. Se ejecutaron ambos lectores reales en memoria con el sobre serializado de la prueba. Aceptaron la línea de dos bolsas. El límite de M3 es inferior al tope de salida de M4. Se conserva la unidad y cada UUID de línea identifica el mismo cargo.
- **Hueco del contrato**. `docs/contratos-integracion.md:612,918` exige texto para unidad. `modulo-4-farmacia/src/domain/model/inventario/salida-venta.ts:152` exige además contenido tras recortar. Por decisión de Orquestación, `productoVendibleDesde` rechaza la unidad vacía tras recortar con 424 FARMACIA_NO_DISPONIBLE. Conserva las unidades válidas tal como llegan. El contrato común sigue sin precisar esta condición.

## Cómo probar

Desde M3 ejecutar por separado `npx jest --runInBand` y `npx jest --config ./test/jest-e2e.json --runInBand`. Las pruebas con PostgreSQL requieren la migración aplicada, cliente Prisma generado y TEST_DATABASE_URL. Para el transporte se necesita también TEST_RABBITMQ_URL y un entorno de pruebas aislado. El relevo se ejecuta sobre el outbox real y la cola exclusiva recibe la publicación por su ruta. En frontend quedan para Orquestación la compilación con Vite y las pruebas con Vitest.

## Rupturas controladas

Se alteró una regla cada vez en venta-mostrador.ts, salvo la omisión del outbox en registrar-venta-de-mostrador.service.ts. Cada ejecución en serie falló por la expectativa indicada. Se restauraron los bytes originales después de cada prueba.

| Ruptura detectada | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Aceptar receta en la segunda línea. La promesa se resolvió. | `fb4d9eadfc19f216138e529497ec75da54ae51d5afbd78c782ec4a327c1ce0a1` | `38cced46405c354a23cb6234f67938fbc62356543fcceeef3dc57dc896d5e58a` | `fb4d9eadfc19f216138e529497ec75da54ae51d5afbd78c782ec4a327c1ce0a1` |
| Omitir el outbox. El contrato encontró cero llamadas. | `90f703ee61f48132f3b1b97ec9594a448e31061c6141a43d490a99d86ede6a40` | `86505f473fc0200b55d267a94002b1a0783a4964b79c6bc2f029fe774969d5f9` | `90f703ee61f48132f3b1b97ec9594a448e31061c6141a43d490a99d86ede6a40` |
| Aplicar un recargo de 500.00. Falló el valor nulo. | `fb4d9eadfc19f216138e529497ec75da54ae51d5afbd78c782ec4a327c1ce0a1` | `fcc9a61eedcf5c8340ba2810159b9f27d3a5d54a6ddbaaf652044031609554a9` | `fb4d9eadfc19f216138e529497ec75da54ae51d5afbd78c782ec4a327c1ce0a1` |
| Usar TUTOR por defecto. Falló la venta a consumidor final. | `fb4d9eadfc19f216138e529497ec75da54ae51d5afbd78c782ec4a327c1ce0a1` | `2aa8b91f08c5c828e5e7de48d5ffdfbe688b835720959dcf1900e0257afad0be` | `fb4d9eadfc19f216138e529497ec75da54ae51d5afbd78c782ec4a327c1ce0a1` |

### Ruptura pendiente con PostgreSQL

Verificar primero «venta simultánea con el cierre» en `test/integration/caja/registrar-venta-de-mostrador.repository.spec.ts`. El cierre retiene la fila tras el UPDATE mientras una venta lee la última versión confirmada. El cierre observa el bloqueo de la segunda transacción en pg_locks y confirma. La venta debe devolver 409 CAJA_NO_ABIERTA, con cero ventas, cargos, facturas, líneas y avisos y el mismo consecutivo. Quitar solo FOR SHARE de bloquearAbierta en prisma-venta-mostrador.repository.ts y repetir esa prueba con Jest en serie. Sin el bloqueo la venta puede leer ABIERTA y continuar después del cierre. Debe fallar. Restaurar el archivo, comprobar su SHA-256 y repetir.

<!-- Feature M3-012 -->
## Correcciones de la auditoría y paso a cobro

- `venta-mostrador.ts` ofrece únicamente «Consumidor final u Otro» ante un tipo desconocido o TUTOR. El servicio consulta los productos en paralelo con `Promise.allSettled` y evalúa los resultados por posición. Así el primer error puede ser de receta, de producto inexistente o de disponibilidad de Farmacia.
- Si la emisión detecta un importe fuera de rango, el servicio conserva el problema y cambia el campo `cargoIds` a `items` antes de propagar el error y revertir la transacción. La emisión de cuentas conserva su campo.
- `src/domain/model/shared/limite-fecha.ts` protege los filtros de facturas y arqueos frente a fechas históricas, saltos de día y límites extremos. Cada servicio señala el campo de la consulta. El código común de fechas queda intacto.
- La e2e de venta sigue el identificador hasta el detalle y el cobro en la misma sesión. La pantalla de destino se documenta en [M3-012](../../012-registrar-pago/3-implementation/implementacion.md).
