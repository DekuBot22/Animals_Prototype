# Especificación de funcionalidad: Consultar historia clínica

**Creado**: 2026-11-26  
**Feature**: M1-013 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 3  
**Caso de uso del diagrama**: «Consultar historia clínica» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Veterinario, Administrador de clínica  
**Pantalla**: Historia clínica  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md), [M1-011 Emitir receta](../../011-emitir-receta/1-functional/emitir_receta.md), [M1-012 Firmar consentimiento informado](../../012-firmar-consentimiento-informado/1-functional/firmar_consentimiento_informado.md)  

## Resumen

Vista cronológica de todo lo clínico de una mascota: atenciones finalizadas con sus adendas, vacunas, recetas, consentimientos y la curva de peso. Es de solo lectura y no la ve la recepción.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario revisa la historia antes de atender (Prioridad: P1)

Como veterinario, quiero ver la historia clínica completa y ordenada, para decidir con todos los antecedentes.

**Por qué esta prioridad**: Diagnosticar sin antecedentes es riesgoso.

**Prueba independiente**: Se puede finalizar dos atenciones y verlas en la historia en orden inverso con sus detalles.

**Escenarios de aceptación**:

1. **Escenario**: Línea de tiempo
   - **Dada** una mascota con 5 atenciones, 3 vacunas y 1 receta
   - **Cuando** se abre la historia
   - **Entonces** se ven en orden de más reciente a más antigua, filtrables por tipo y fechas

2. **Escenario**: Borradores
   - **Dado** un borrador de otro veterinario
   - **Cuando** se abre la historia
   - **Entonces** no aparece: solo se muestran atenciones finalizadas

3. **Escenario**: Recepción
   - **Dada** una recepcionista
   - **Cuando** intenta abrir la historia
   - **Entonces** se rechaza con el aviso «El rol del usuario no permite esta operación o el recurso no le corresponde»; ella usa el carnet (M1-015)

---

### Casos límite

- La historia de una mascota fallecida sigue disponible.
- La curva de peso usa el peso de cada atención finalizada.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE mostrar a veterinario y administrador de clínica las atenciones finalizadas, vacunas, recetas, consentimientos y adendas de una mascota, paginadas y de más reciente a más antigua.
- **FR-002**: El sistema DEBE permitir filtrar por tipo de registro y rango de fechas.
- **FR-003**: El sistema DEBE mostrar la curva de peso.
- **FR-004**: El sistema NO DEBE mostrar borradores ni permitir editar desde esta vista.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Historia clínica**: Proyección de solo lectura de los registros clínicos.

### Reglas de negocio

- **BR-001**: La historia sigue al animal aunque cambie de tutor.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la primera página de la historia se abre de forma inmediata aunque la mascota tenga muchas atenciones.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las atenciones finalizadas aparece en la historia.
- **SC-002**: El 0% de los borradores aparece.
