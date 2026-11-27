# Especificación de funcionalidad: Emitir receta

**Creado**: 2026-11-26  
**Feature**: M1-011 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 2  
**Caso de uso del diagrama**: «Emitir receta» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md)  
**Actores**: Veterinario  
**Pantalla**: Atención clínica · Receta  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-008 Consultar productos y existencias (M4)](../../008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md)  

## Resumen

Extiende la atención cuando hay tratamiento para la casa: el veterinario arma la receta (medicamentos del catálogo de M4 o texto libre). Al finalizar la atención la receta recibe su consecutivo, queda emitida e inmutable y se envía el aviso de receta emitida para que M4 la dispense.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario emite una receta (Prioridad: P1)

Como veterinario, quiero dejar una receta con medicamentos e indicaciones, para que el tutor la reciba en farmacia o la compre afuera.

**Por qué esta prioridad**: La dispensación de M4 y su cobro en M3 parten de la receta.

**Prueba independiente**: Se puede armar una receta en el borrador, finalizar y verla como pendiente en M4.

**Escenarios de aceptación**:

1. **Escenario**: Receta emitida
   - **Dado** un borrador con receta de amoxicilina 14 tabletas
   - **Cuando** se finaliza la atención
   - **Entonces** la receta recibe RX-000045, queda «Emitida», vence en 30 días y se envía el aviso de receta emitida

2. **Escenario**: Medicamento externo
   - **Dado** un ítem sin el producto del catálogo
   - **Cuando** se emite
   - **Entonces** M4 lo muestra como "no disponible en farmacia" y no lo dispensa

3. **Escenario**: Receta vacía
   - **Dada** una receta sin ítems
   - **Cuando** se finaliza la atención
   - **Entonces** se rechaza con el aviso «La receta necesita al menos un medicamento»

4. **Escenario**: Vencimiento fuera de rango
   - **Dada** una receta en borrador
   - **Cuando** se pide que venza en 120 días
   - **Entonces** se rechaza con el aviso «La receta vence entre 1 y 90 días después de emitirse»

---

### Historia de usuario 2 - La receta se imprime y no cambia (Prioridad: P2)

Como veterinario, quiero imprimir la receta emitida, para entregarla al tutor con mis datos profesionales.

**Por qué esta prioridad**: El tutor puede comprar afuera los medicamentos que la clínica no tiene.

**Prueba independiente**: Se puede consultar la receta emitida e imprimirla.

**Escenarios de aceptación**:

1. **Escenario**: Impresión
   - **Dada** una receta emitida
   - **Cuando** se abre la vista de impresión
   - **Entonces** muestra consecutivo, mascota, tutor, medicamentos, indicaciones, vencimiento y tarjeta profesional

2. **Escenario**: Inmutable
   - **Dada** una receta emitida
   - **Cuando** se intenta modificar
   - **Entonces** se rechaza con el aviso «La atención ya está finalizada; use una adenda»

---

### Casos límite

- Una atención tiene como máximo una receta.
- La receta en borrador desaparece si se descarta el borrador de la atención.
- El vencimiento se elige entre 1 y 90 días; por defecto 30.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al autor crear o reemplazar la receta de una atención en borrador con al menos un ítem (descripción, cantidad > 0, unidad e indicaciones; el producto del catálogo opcional).
- **FR-002**: El sistema DEBE validar el vencimiento entre 1 y 90 días.
- **FR-003**: Al finalizar la atención, el sistema DEBE asignar a la receta su número consecutivo (por ejemplo RX-000045), marcarla «Emitida» y enviar el aviso de receta emitida junto con el cambio.
- **FR-004**: El sistema NO DEBE permitir modificar una receta emitida.
- **FR-005**: El sistema DEBE ofrecer la receta para impresión con la tarjeta profesional del veterinario.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Receta**: Medicamentos para la casa con consecutivo y vencimiento.
- **Ítem de receta**: Medicamento, cantidad e indicaciones.

### Reglas de negocio

- **BR-001**: La receta solo existe ligada a una atención.
- **BR-002**: M4 dispensa solo ítems con el producto del catálogo y antes del vencimiento.

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de receta emitida) cuando: Al finalizar una atención que tiene receta; la receta queda emitida y no se edita. Lo reciben M4-008 (Registrar receta por dispensar).

## Requisitos no funcionales

- **NFR-001**: El consecutivo de recetas no tiene huecos (contador transaccional).

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las recetas emitidas envía un aviso de receta emitida.
- **SC-002**: El 0% de las recetas emitidas cambia después.
