# Especificación de funcionalidad: Descontar productos vendidos

**Creado**: 2026-11-26  
**Feature**: M4-010 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 2  
**Caso de uso del diagrama**: «Descontar productos vendidos» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M3 Facturación  
**Depende de**: [M4-009 Dispensar receta](../../009-dispensar-receta/1-functional/dispensar_receta.md)  

## Resumen

Al recibir el aviso de venta de mostrador, descuenta cada producto de los lotes no vencidos de la sede en orden FEFO. Si no alcanza (también si solo hay lotes vencidos), el faltante se registra en el lote técnico «sin lote» (queda negativo) y aparece como alerta.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Lo vendido en caja sale del inventario (Prioridad: P1)

Como auxiliar de farmacia, quiero que las ventas de mostrador se descuenten solas, para no contar a mano.

**Por qué esta prioridad**: M3 nunca toca existencias (regla 5).

**Prueba independiente**: Se puede enviar el aviso de venta de mostrador de ejemplo y ver la salida en el kardex.

**Escenarios de aceptación**:

1. **Escenario**: Descuento
   - **Dado** alimento con un lote de 10
   - **Cuando** llega una venta de 2
   - **Entonces** el lote queda en 8 con una salida por venta

2. **Escenario**: Varios lotes
   - **Dado** lotes de 1 y de 5
   - **Cuando** llega una venta de 3
   - **Entonces** salen 1 del primero y 2 del segundo (FEFO)

3. **Escenario**: No alcanza
   - **Dado** un lote con 1
   - **Cuando** llega una venta de 3
   - **Entonces** sale 1 del lote y 2 del lote técnico «sin lote», que queda en −2 con alerta

4. **Escenario**: Solo vencidos
   - **Dado** un producto con un único lote, vencido, y existencia
   - **Cuando** llega una venta de 2
   - **Entonces** no se toca el lote vencido: salen 2 del lote técnico «sin lote», que queda en negativo con alerta

5. **Escenario**: Reenvío
   - **Dada** la misma venta
   - **Cuando** llega otra vez
   - **Entonces** no se descuenta dos veces

---

### Casos límite

- La venta sale de los lotes no vencidos en orden FEFO; lo que falte (también si solo hay lotes vencidos) sale del lote técnico «sin lote», que puede quedar en negativo con alerta.
- Si la línea ya tiene movimientos, no se vuelve a repartir (idempotencia por línea).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de venta de mostrador.
- **FR-002**: El sistema DEBE repartir cada línea entre los lotes no vencidos con existencia de la sede (FEFO), sin descontar nunca de un lote vencido, y registrar una salida por venta por lote.
- **FR-003**: El sistema DEBE registrar el faltante, también cuando solo hay lotes vencidos, en el lote técnico «sin lote» de la sede (creándolo si no existe), que puede quedar en negativo con alerta.
- **FR-004**: El procesamiento DEBE ser idempotente por línea.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Salida por venta**: Movimiento originado en una venta de mostrador.

### Reglas de negocio

- **BR-001**: Los hechos no se rechazan: se registran y se alerta.

### Integración con otros módulos

- **Reacciona** al aviso de venta de mostrador, que envía M3-008 (Registrar venta de mostrador).

## Requisitos no funcionales

- **NFR-001**: El aviso se procesa de inmediato, sin que nadie tenga que esperar.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las ventas sale del inventario.
