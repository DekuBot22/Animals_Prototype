<!-- Feature M3-008 -->
# Casos de prueba del registro de venta de mostrador

**TC-008-registrar-venta-de-mostrador** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1 y P2.

**Verificación local parcial.** Los siete escenarios pasan en la aplicación en memoria. La e2e «Cobrar la factura de la venta en la misma caja» cubre el destino del cobro. Los nuevos casos de pantalla quedan pendientes de Vitest.

## Objetivo y referencias

Comprobar que una venta válida deja factura, cargos y aviso de Farmacia en la sede del cajero y que las ventas rechazadas no consumen números. Ver [especificación](../1-functional/registrar_venta_de_mostrador.md), [plan](../2-technical/plan.md), [ejemplo](../2-technical/contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

La [suite e2e](../../../test/e2e/registrar-venta-de-mostrador.e2e-spec.ts) levanta la aplicación Nest con JWT de prueba, reloj fijo en Bogotá, Farmacia simulada y transacción en memoria. Usa una clínica por caso. Salvo indicación, se abre una caja de base cero y se configura facturación electrónica vigente. Enviar POST /api/ventas-mostrador con CAJERO y sede. Cada nombre en la primera columna corresponde a la prueba e2e homónima.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Venta | Vender dos bolsas GENERAL de 85.000 con existencia 10 sin indicar adquiriente. | Factura a consumidor final con IVA, aviso y acceso a cobro. | Pasa en memoria con 201, subtotal 170000.00, IVA 32300.00, total y saldo 202300.00, recargo cero y un aviso. Se cobra el saldo en la misma sesión con 210000.00, cambio 7700.00 y estado PAGADA. |
| US1.2 Requiere receta | Marcar el producto con receta. | 409 PRODUCTO_REQUIERE_RECETA sin escrituras. | Pasa con el mensaje decidido en el plan y consecutivo intacto. |
| US1.3 Sin existencia | Vender dos con existencia cero. | Se advierte por producto sin bloquear. | Pasa con 201, EXISTENCIA_INSUFICIENTE y un aviso. La alerta de inventario se verifica en M4. |
| US1.4 Sin caja | Vender sin turno y repetir con turno en otra sede. | 409 CAJA_NO_ABIERTA antes de Farmacia. | Pasa en ambos casos sin consultas de producto. |
| US1.5 M4 caído | Simular indisponibilidad al consultar el producto. | 424 FARMACIA_NO_DISPONIBLE sin cambios. | Pasa con mensaje en español, sin filas ni avance del número. |
| US2.1 Con NIT | Enviar Otro con NIT, nombre, correo, ciudad y dirección. Consultar el detalle. | La factura conserva los datos de la empresa. | Pasa con tutor nulo y sin consultar a Pacientes. |
| US2.2 Datos incompletos | Omitir el documento y después el correo de Otro. | 409 DATOS_ADQUIRIENTE_INCOMPLETOS. | Pasa sin cargos, factura, venta, líneas, aviso ni consumo de numeración. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| [Dominio y servicio](../../../test/unit/caja/registrar-venta-de-mostrador.service.spec.ts) | Probar lista ausente, vacía, 100 y 101, UUID y repetición con mayúsculas, cantidad nula, numérica, cero, negativa, exponente, precisión y rango. Rechazar TUTOR. Verificar orden de llamadas, igualdad del tx, sesión cerrada, dos líneas, avisos, reloj y registro. | Pasa. Se detectaron las rupturas de receta, recargo y adquiriente predeterminado. |
| [Contrato](../../../test/contract/venta-mostrador-registrada.publicacion.spec.ts) | Comparar las claves y tipos exactos con el ejemplo, sustituir solo los identificadores generados y comprobar la ruta. | Pasa y detecta la falta del outbox. Los lectores de M4 aceptaron la muestra. |
| [SQL de venta](../../../test/unit/caja/prisma-venta-mostrador.repository.spec.ts) | Reconstruir bloqueo, lote, RETURNING y escritura del outbox con el cliente falso. | Pasan las tres pruebas con el cliente SQL falso. |
| E2e de errores y OpenAPI | Verificar roles, sede, DATOS_INVALIDOS, VENTA_SIN_ITEMS, PRODUCTO_NO_ENCONTRADO, CONFIGURACION_FISCAL_INCOMPLETA y SIN_RESOLUCION_VIGENTE. Forzar fallo del outbox y reintentar. | Pasa. El reintento recibe FE-1. OpenAPI declara ejemplos, rol, cabecera y errores. |
| [Integración](../../../test/integration/caja/registrar-venta-de-mostrador.repository.spec.ts) | Aplicar la migración en PostgreSQL de prueba. Verificar las dos líneas, horas, relaciones, aislamiento, reversión tras emisión y cierre simultáneo. Con RabbitMQ enlazar una cola exclusiva y comparar contra el outbox. | Pendiente de Orquestación con TEST_DATABASE_URL y, para SC-001, TEST_RABBITMQ_URL. |
| [Pantalla](../../../frontend/src/pages/caja/RegistrarVentaDeMostradorPage.test.tsx) y [menú](../../../frontend/src/App.test.tsx) | Recorrer la venta, receta, advertencia antes y después, enlace a Mi caja, error legible, Otro con NIT, acceso y enlace «Cobrar». | Pendiente de Vite y Vitest. M3-012 registra el destino de pago. |

## Criterios

SC-001 se verifica localmente hasta la escritura del sobre. La entrega por el relevo requiere la integración. SC-002 se cumple en los casos ensayados, incluido el producto con receta en segunda posición. NFR-001 pasa en memoria y queda pendiente su comprobación transaccional real. T024 se cerró con M3-014 (la e2e «Venta de mostrador» de la anulación).

<!-- Feature M3-012 -->
## Correcciones de la auditoría

| Prueba | Comprobación | Resultado |
|---|---|---|
| E2e «importe excesivo señala items y revierte toda la venta» | Vender 99999999.99 unidades de 85000.00. | Pasa. 400 DATOS_INVALIDOS en items, mismo problema de importe máximo, sin cargos, líneas, venta, factura ni aviso y consecutivo en cero. |
| Unitarias de venta | Primer producto con receta, segundo inexistente que responde antes. Enviar TUTOR y tipo desconocido. | Pasan. Prevalece PRODUCTO_REQUIERE_RECETA y el mensaje del adquiriente solo ofrece Consumidor final u Otro. |
| M3-007, M3-010 y M3-011 | Unidad en blanco, emisión sin tutor y consultas con fecha histórica. | Pasan las pruebas de contrato, unitarias y e2e señaladas en TC-007, TC-010 y TC-011. |
| E2e «Cobrar la factura de la venta en la misma caja» | Abrir la factura devuelta por la venta, pagar y consultar el detalle. | Pasa. Se conserva un único aviso de venta. |
| RegistrarVentaDeMostradorPage.test.tsx | Quitar el producto agregado y recibir CAJA_NO_ABIERTA al vender. | TypeScript pasa. Queda verificar en Vitest la lista vacía, el aviso y el enlace a Mi caja. |
