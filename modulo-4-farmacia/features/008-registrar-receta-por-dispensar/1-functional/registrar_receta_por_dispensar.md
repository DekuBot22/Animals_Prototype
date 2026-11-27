# Especificación de funcionalidad: Registrar receta por dispensar

**Creado**: 2026-11-26  
**Feature**: M4-008 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar receta por dispensar» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  

## Resumen

Al recibir el aviso de receta emitida, guarda la receta con sus ítems como pendiente de dispensar. Los ítems sin producto del catálogo quedan marcados como "se compra afuera".

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La receta llega a la farmacia (Prioridad: P1)

Como auxiliar de farmacia, quiero ver las recetas emitidas por los veterinarios, para entregarlas cuando el tutor llegue.

**Por qué esta prioridad**: La dispensación (M4-009) parte de aquí.

**Prueba independiente**: Se puede enviar el aviso de receta emitida de ejemplo y ver la receta pendiente.

**Escenarios de aceptación**:

1. **Escenario**: Receta
   - **Dada** una receta con amoxicilina del catálogo
   - **Cuando** llega el aviso
   - **Entonces** queda «Pendiente» con su ítem dispensable

2. **Escenario**: Medicamento externo
   - **Dado** un ítem sin el producto del catálogo
   - **Cuando** llega el aviso
   - **Entonces** queda marcado "se compra afuera" y no es dispensable

3. **Escenario**: Reenvío
   - **Dada** la misma receta
   - **Cuando** llega otra vez
   - **Entonces** no se duplica

---

### Casos límite

- La receta se puede dispensar en cualquier sede de la clínica.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de receta emitida.
- **FR-002**: El sistema DEBE guardar la receta con mascota, tutor, veterinario, vencimiento e ítems, en estado «Pendiente».
- **FR-003**: El procesamiento DEBE ser idempotente por la receta.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Receta por dispensar**: Copia de la receta de M1 con lo pendiente de entregar.

### Reglas de negocio

- **BR-001**: M1 es el dueño de la receta; M4 guarda lo que necesita para dispensar.

### Integración con otros módulos

- **Reacciona** al aviso de receta emitida, que envía M1-011 (Emitir receta).

## Requisitos no funcionales

- **NFR-001**: El aviso se procesa de inmediato, sin que nadie tenga que esperar.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las recetas emitidas aparece en farmacia.
