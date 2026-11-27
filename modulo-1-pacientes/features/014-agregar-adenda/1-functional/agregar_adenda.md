# Especificación de funcionalidad: Agregar adenda

**Creado**: 2026-11-26  
**Feature**: M1-014 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 3  
**Caso de uso del diagrama**: «Agregar adenda» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M1-013 Consultar historia clínica](../../013-consultar-historia-clinica/1-functional/consultar_historia_clinica.md)  
**Actores**: Veterinario  
**Pantalla**: Atención finalizada · Adenda  
**Depende de**: [M1-013 Consultar historia clínica](../../013-consultar-historia-clinica/1-functional/consultar_historia_clinica.md)  

## Resumen

Extiende la historia clínica cuando hay que corregir o complementar una atención finalizada: se agrega una adenda con autor y hora; la atención original nunca cambia.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario corrige con una adenda (Prioridad: P1)

Como veterinario, quiero agregar una aclaración a una atención cerrada, para corregir sin borrar lo que se registró.

**Por qué esta prioridad**: La historia clínica no se reescribe: se complementa.

**Prueba independiente**: Se puede agregar una adenda y verla debajo de la atención en la historia.

**Escenarios de aceptación**:

1. **Escenario**: Adenda
   - **Dada** una atención finalizada
   - **Cuando** un veterinario agrega "El peso correcto es 12,8 kg"
   - **Entonces** la adenda queda con su autor y su hora debajo de la atención

2. **Escenario**: Borrador
   - **Dada** una atención en borrador
   - **Cuando** se intenta agregar una adenda
   - **Entonces** se rechaza con el aviso «Solo se agregan adendas a atenciones finalizadas»: el borrador se edita directamente

3. **Escenario**: Texto corto
   - **Dado** un texto de 5 caracteres
   - **Cuando** se envía
   - **Entonces** se rechaza con el aviso de que uno o más campos no cumplen las reglas

4. **Escenario**: Adenda inmutable
   - **Dada** una adenda ya guardada
   - **Cuando** alguien intenta editarla o borrarla
   - **Entonces** no se permite y la adenda queda tal como se guardó

---

### Casos límite

- Cualquier veterinario de la clínica puede agregar una adenda (no solo el autor original).
- Una adenda no cambia cargos ni insumos ya informados a M3 y M4; un error de cobro se corrige en M3 (M3-014).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a veterinario agregar adendas de 10 a 2000 caracteres solo a atenciones finalizadas.
- **FR-002**: El sistema DEBE guardar autor y hora de la base de datos.
- **FR-003**: El sistema NO DEBE permitir editar ni borrar adendas.
- **FR-004**: El sistema NO DEBE enviar avisos por una adenda.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Adenda**: Texto, autor y hora.

### Reglas de negocio

- **BR-001**: La atención original nunca se modifica.

## Requisitos no funcionales

- **NFR-001**: Auditabilidad completa.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las adendas aparece con autor y hora en la historia.
