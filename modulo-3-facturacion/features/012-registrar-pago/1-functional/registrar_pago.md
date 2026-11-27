# Especificación de funcionalidad: Registrar pago

**Creado**: 2026-11-26  
**Feature**: M3-012 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar pago» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Cajero  
**Pantalla**: Cobrar factura  
**Depende de**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md), [M3-011 Abrir y cerrar caja](../../011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md)  

## Resumen

El cajero registra uno o varios pagos de una factura (efectivo con cálculo del cambio, tarjeta o transferencia) en su caja abierta, hasta saldarla. También registra la devolución de un pago, que se descuenta de su caja.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El cajero cobra una factura (Prioridad: P1)

Como cajero, quiero registrar el pago de una factura, para dejarla saldada y cuadrar mi caja.

**Por qué esta prioridad**: Cierra el flujo de cobro.

**Prueba independiente**: Se puede pagar la factura del ejemplo con dos medios y verla «Pagada».

**Escenarios de aceptación**:

1. **Escenario**: Pago total
   - **Dada** una factura de 89.400
   - **Cuando** se paga en efectivo recibiendo 100.000
   - **Entonces** queda «Pagada» y se informa un cambio de 10.600

2. **Escenario**: Pago mixto
   - **Dada** una factura de 89.400
   - **Cuando** se pagan 50.000 con tarjeta y 39.400 en efectivo
   - **Entonces** queda «Parcial» tras el primero y «Pagada» tras el segundo

3. **Escenario**: Excede saldo
   - **Dado** un saldo de 39.400
   - **Cuando** se intenta pagar 50.000 con tarjeta
   - **Entonces** se rechaza con el aviso «El pago supera el saldo de la factura»

4. **Escenario**: Sin referencia
   - **Dado** un pago con tarjeta
   - **Cuando** se envía sin referencia
   - **Entonces** se rechaza con el aviso «Los pagos con tarjeta o transferencia necesitan referencia»

5. **Escenario**: Anulada
   - **Dada** una factura «Anulada»
   - **Cuando** se intenta pagar
   - **Entonces** se rechaza con el aviso «La factura está anulada»

---

### Historia de usuario 2 - El cajero devuelve un pago (Prioridad: P2)

Como cajero, quiero registrar la devolución de un pago, para poder anular una factura cobrada o corregir un error.

**Por qué esta prioridad**: Una factura con pagos no se puede anular (M3-014).

**Prueba independiente**: Se puede devolver un pago y ver el saldo de nuevo pendiente.

**Escenarios de aceptación**:

1. **Escenario**: Devolución
   - **Dado** un pago en efectivo de 89.400
   - **Cuando** se devuelve con motivo
   - **Entonces** se registra una devolución en mi caja y la factura vuelve a «Pendiente»

2. **Escenario**: Doble devolución
   - **Dado** un pago ya devuelto
   - **Cuando** se intenta devolver otra vez
   - **Entonces** se rechaza con el aviso «El pago ya fue devuelto»

---

### Casos límite

- El cambio solo existe en efectivo.
- Un pago no se edita ni se borra: se devuelve.
- La devolución se registra en la caja abierta de quien la hace, con el mismo medio del pago original.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE registrar pagos de una factura «Emitida» con saldo, en la caja abierta del cajero en la sede, con medio, valor (> 0 y <= saldo) y referencia (salvo efectivo).
- **FR-002**: En efectivo, el sistema DEBE recibir el valor entregado y calcular el cambio.
- **FR-003**: El sistema DEBE actualizar saldo y estado de pago («Pendiente», «Parcial», «Pagada»).
- **FR-004**: El sistema DEBE registrar la devolución de un pago con motivo, una sola vez, y reponer el saldo de la factura.
- **FR-005**: El sistema DEBE listar los pagos de una factura.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Pago**: Dinero recibido por una factura en una sesión de caja.
- **Devolución**: Reverso de un pago.

### Reglas de negocio

- **BR-001**: Sin caja abierta no se cobra.
- **BR-002**: Los pagos son inmutables.

## Requisitos no funcionales

- **NFR-001**: Concurrencia: dos cobros simultáneos de la misma factura no pueden dejarla con pagos mayores que su total.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las facturas queda con pagos mayores que su total.
- **SC-002**: El 100% de los pagos pertenece a una sesión de caja.
