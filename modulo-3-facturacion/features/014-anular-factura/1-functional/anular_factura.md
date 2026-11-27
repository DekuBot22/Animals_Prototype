# Especificación de funcionalidad: Anular factura

**Creado**: 2026-11-26  
**Feature**: M3-014 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 3  
**Caso de uso del diagrama**: «Anular factura» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Anular factura  
**Depende de**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md), [M3-012 Registrar pago](../../012-registrar-pago/1-functional/registrar_pago.md)  

## Resumen

El administrador anula una factura emitiendo una nota crédito por el total (una factura nunca se borra). Puede liberar los cargos para facturarlos de nuevo o refacturarlos en el mismo paso a otro adquiriente. Una factura con pagos vigentes requiere primero devolverlos (M3-012).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador anula una factura (Prioridad: P1)

Como administrador, quiero anular una factura con error, para corregirla con soporte contable.

**Por qué esta prioridad**: Los errores de cobro o de datos ocurren; se corrigen con nota crédito.

**Prueba independiente**: Se puede anular una factura sin pagos y ver la nota crédito y los cargos de nuevo pendientes.

**Escenarios de aceptación**:

1. **Escenario**: Anular
   - **Dada** una factura sin pagos
   - **Cuando** se anula por error en el cobro liberando los cargos
   - **Entonces** se emite la nota crédito NC-1, la factura queda «Anulada» y sus cargos vuelven a «Pendiente»

2. **Escenario**: Con pagos
   - **Dada** una factura con un pago vigente
   - **Cuando** se intenta anular
   - **Entonces** se rechaza con el aviso «La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla»

3. **Escenario**: Ya anulada
   - **Dada** una factura «Anulada»
   - **Cuando** se intenta anular
   - **Entonces** se rechaza con el aviso «La factura está anulada»

4. **Escenario**: Sin liberar
   - **Dado** un cobro que no debía hacerse
   - **Cuando** se anula sin liberar los cargos
   - **Entonces** los cargos quedan «Descartado»

---

### Historia de usuario 2 - El administrador anula y refactura (Prioridad: P2)

Como administrador, quiero anular y emitir la factura correcta en un paso, para corregir datos del adquiriente sin dejar cargos sueltos.

**Por qué esta prioridad**: Es la forma usual de corregir una factura electrónica rechazada.

**Prueba independiente**: Se puede refacturar a otro adquiriente y ver la factura nueva enlazada a la nota crédito.

**Escenarios de aceptación**:

1. **Escenario**: Refacturar
   - **Dada** una factura a consumidor final
   - **Cuando** se anula y se refactura a una empresa con NIT
   - **Entonces** se emiten la nota crédito y una factura nueva con los mismos cargos

2. **Escenario**: Venta de mostrador
   - **Dada** una factura de venta de mostrador
   - **Cuando** se anula
   - **Entonces** sus cargos quedan «Descartado» aunque se pida liberarlos, no se refactura y los productos no vuelven solos al inventario

---

### Casos límite

- La anulación es total; las notas crédito parciales quedan para la fase 2 del módulo.
- Refacturar recalcula los impuestos con la tarifa vigente el día de la nueva factura.
- Al anular una venta de mostrador sus cargos quedan descartados siempre y la anulación no devuelve existencias a farmacia; si el cliente devuelve producto, farmacia registra un ajuste (M4-005) con motivo devolución del cliente.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica anular una factura «Emitida» sin pagos vigentes, con motivo (error en los datos, error en el cobro, devolución total, otro) y observación.
- **FR-002**: El sistema DEBE emitir una nota crédito por el total con el consecutivo de su numeración y marcar la factura «Anulada» con saldo 0.
- **FR-003**: El sistema DEBE devolver los cargos a «Pendiente» si se liberan, o marcarlos «Descartado» si no. Al anular una factura de venta de mostrador sus cargos quedan siempre «Descartado»: para corregir la venta se registra una venta nueva. La anulación no devuelve existencias a farmacia.
- **FR-004**: El sistema DEBE permitir refacturar junto con la anulación los mismos cargos a otro adquiriente, salvo en las ventas de mostrador.
- **FR-005**: El sistema DEBE ejecutar los efectos de emisión de la nota crédito (transmisión, M3-013).

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Nota crédito**: Documento que anula una factura completa.

### Reglas de negocio

- **BR-001**: Una factura nunca se borra.
- **BR-002**: Una factura con pagos vigentes no se anula.

## Requisitos no funcionales

- **NFR-001**: Atomicidad: nota crédito, cambio de cargos y refacturación ocurren juntos o no ocurren.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las facturas anuladas tiene exactamente una nota crédito.
- **SC-002**: El 0% de los cargos queda en dos facturas vigentes.
