# Especificación de funcionalidad: Registrar entrada de mercancía

**Creado**: 2026-11-26  
**Feature**: M4-003 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 1  
**Caso de uso del diagrama**: «Registrar entrada de mercancía» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Auxiliar de farmacia  
**Pantalla**: Entradas de mercancía  
**Depende de**: [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md), [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md)  

## Resumen

El auxiliar registra la mercancía que llega de un proveedor a su sede: por cada producto, el lote y su vencimiento (obligatorios en medicamentos y vacunas), la cantidad y el costo. Cada ítem suma al lote y queda en el kardex.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El auxiliar recibe mercancía (Prioridad: P1)

Como auxiliar de farmacia, quiero registrar lo que llega con su lote y su vencimiento, para tener existencias reales y trazables.

**Por qué esta prioridad**: Sin entradas no hay existencias para atender, dispensar ni vender.

**Prueba independiente**: Se puede registrar una entrada y ver los lotes en las existencias (M4-004).

**Escenarios de aceptación**:

1. **Escenario**: Entrada
   - **Dada** una factura del proveedor con 100 tabletas del lote AMX0925 que vence en 2027-09
   - **Cuando** se registra la entrada
   - **Entonces** el lote queda con 100 unidades en la sede y el kardex muestra la entrada con su costo

2. **Escenario**: Lote existente
   - **Dado** el lote AMX0925 con 20 unidades
   - **Cuando** llegan 50 más del mismo lote y vencimiento
   - **Entonces** el lote queda con 70

3. **Escenario**: Otro vencimiento
   - **Dado** el lote AMX0925 con vencimiento 2027-09
   - **Cuando** llega con vencimiento 2027-10
   - **Entonces** se rechaza con el aviso «Ese código de lote ya existe con otra fecha de vencimiento»

4. **Escenario**: Sin lote
   - **Dada** una vacuna sin código de lote
   - **Cuando** se registra
   - **Entonces** se rechaza con el aviso «Este producto exige código de lote y fecha de vencimiento»

5. **Escenario**: Vencido
   - **Dado** un lote que ya venció
   - **Cuando** se registra
   - **Entonces** se rechaza con el aviso «El lote está vencido»

---

### Casos límite

- Un producto que no maneja lote se registra en el lote técnico «sin lote» de la sede.
- Si un lote tenía existencia negativa, la entrada la compensa.
- Una entrada no se edita: un error se corrige con un ajuste (M4-005).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a auxiliar de farmacia y administrador de clínica registrar entradas en la sede activa con proveedor activo, documento del proveedor e ítems (producto activo, lote y vencimiento si aplica, cantidad > 0 y costo >= 0).
- **FR-002**: El sistema DEBE crear o aumentar el lote y registrar un movimiento entrada por ítem con el saldo resultante.
- **FR-003**: El sistema DEBE rechazar lotes vencidos y códigos de lote existentes con otra fecha de vencimiento.
- **FR-004**: El sistema DEBE listar y mostrar las entradas registradas.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Entrada de mercancía**: Recepción de un proveedor con sus ítems.
- **Lote**: Existencia de un producto en una sede con su vencimiento.
- **Movimiento de inventario**: Línea del kardex.

### Reglas de negocio

- **BR-001**: Vacunas y medicamentos exigen lote y fecha de vencimiento.
- **BR-002**: Todo cambio de existencia queda en el kardex.

## Requisitos no funcionales

- **NFR-001**: Consistencia: la cantidad del lote y su movimiento en el kardex se guardan juntos, y no se pierden cantidades cuando dos personas registran mercancía del mismo lote a la vez.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las entradas deja un movimiento por ítem.
