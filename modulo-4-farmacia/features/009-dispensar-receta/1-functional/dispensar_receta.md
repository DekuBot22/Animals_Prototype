# Especificación de funcionalidad: Dispensar receta

**Creado**: 2026-11-26  
**Feature**: M4-009 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 2  
**Caso de uso del diagrama**: «Dispensar receta» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Auxiliar de farmacia  
**Pantalla**: Recetas por dispensar  
**Depende de**: [M4-008 Registrar receta por dispensar](../../008-registrar-receta-por-dispensar/1-functional/registrar_receta_por_dispensar.md), [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md)  

## Resumen

El auxiliar busca la receta del tutor y entrega los medicamentos por lote (FEFO sugerido); puede entregar todo o una parte. Cada entrega descuenta del inventario y envía el aviso de productos dispensados con el precio base para que M3 cobre.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El auxiliar entrega los medicamentos (Prioridad: P1)

Como auxiliar de farmacia, quiero entregar lo recetado desde el lote correcto, para que el tutor se lleve el tratamiento y caja lo cobre.

**Por qué esta prioridad**: La farmacia entrega pero no factura: avisa a M3.

**Prueba independiente**: Se puede dispensar la receta del ejemplo y ver el cargo en M3.

**Escenarios de aceptación**:

1. **Escenario**: Dispensar
   - **Dada** la receta RX-000045 con 14 tabletas
   - **Cuando** se entregan 14 del lote que vence primero
   - **Entonces** la receta queda «Dispensada», se descuenta el lote y se envía el aviso de productos dispensados con precio 1.200

2. **Escenario**: Parcial
   - **Dado** 14 tabletas recetadas y 10 en existencia
   - **Cuando** se entregan 10
   - **Entonces** la receta queda «Parcial» con 4 pendientes

3. **Escenario**: Dos lotes
   - **Dado** un lote con 6 y otro con 20
   - **Cuando** se entregan 14
   - **Entonces** se sugieren 6 del primero y 8 del segundo (FEFO)

4. **Escenario**: Vencida
   - **Dada** una receta vencida
   - **Cuando** se intenta dispensar
   - **Entonces** se rechaza con el aviso «La receta venció; el veterinario debe emitir una nueva»

5. **Escenario**: Excede
   - **Dado** 4 pendientes
   - **Cuando** se intenta entregar 5
   - **Entonces** se rechaza con el aviso «La cantidad supera lo pendiente por dispensar»

---

### Casos límite

- Solo se dispensan ítems con producto del catálogo y del mismo producto recetado.
- Si el sistema dice que no hay existencia pero el producto está en la mano, se entrega con advertencia y el lote queda negativo (hecho físico).
- Nunca se entrega de un lote vencido.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE listar las recetas «Pendiente» y «Parcial» no vencidas, con búsqueda por código, mascota o documento del tutor.
- **FR-002**: El sistema DEBE sugerir los lotes de la sede activa en orden FEFO para cada ítem.
- **FR-003**: El sistema DEBE registrar la dispensación con una línea por ítem y lote, validando cantidad <= pendiente, lote no vencido de la sede y del producto, y receta no vencida.
- **FR-004**: El sistema DEBE descontar cada línea, actualizar lo dispensado y el estado de la receta y enviar el aviso de productos dispensados con el precio base y la categoría de impuesto vigentes del producto, todo junto: si algo falla, no se guarda nada.
- **FR-005**: El sistema DEBE advertir sin bloquear cuando la existencia del lote no alcanza.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Dispensación**: Entrega de productos de una receta.
- **Línea dispensada**: Producto, lote, cantidad y precio.

### Reglas de negocio

- **BR-001**: Las salidas toman primero el lote que vence antes (FEFO).
- **BR-002**: M4 no factura: le avisa a M3 por aviso.

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de productos dispensados) cuando: El auxiliar de farmacia entrega productos de una receta. Lo reciben M3-006 (Registrar cargos de dispensación).

## Requisitos no funcionales

- **NFR-001**: Confiabilidad: el aviso sale si y solo si la dispensación quedó guardada.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las dispensaciones envía un aviso de productos dispensados.
- **SC-002**: El 0% de las entregas sale de un lote vencido.
