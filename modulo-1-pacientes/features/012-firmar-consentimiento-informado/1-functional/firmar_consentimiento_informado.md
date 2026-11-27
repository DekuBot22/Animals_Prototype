# Especificación de funcionalidad: Firmar consentimiento informado

**Creado**: 2026-11-26  
**Feature**: M1-012 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 2  
**Caso de uso del diagrama**: «Firmar consentimiento» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md)  
**Actores**: Veterinario  
**Pantalla**: Atención clínica · Consentimiento  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md)  

## Resumen

Extiende la atención cuando la atención incluye un servicio que requiere consentimiento (por ejemplo cirugía, anestesia o eutanasia): firma en pantalla el tutor o la persona que él autorice en ese momento, con nombre y documento y, si no es el tutor, su parentesco o relación con él. Si algún servicio de la atención lo requiere, la atención no se puede finalizar sin el consentimiento.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El tutor firma el consentimiento (Prioridad: P1)

Como veterinario, quiero registrar el consentimiento firmado por el tutor antes de un procedimiento riesgoso, para respaldar la decisión.

**Por qué esta prioridad**: Una cirugía sin consentimiento no se debe realizar ni registrar como completa.

**Prueba independiente**: Se puede agregar una cirugía, intentar finalizar sin firma (rechazo), firmar y finalizar.

**Escenarios de aceptación**:

1. **Escenario**: Bloqueo sin firma
   - **Dada** una atención con un servicio que requiere consentimiento
   - **Cuando** se intenta finalizar
   - **Entonces** se rechaza con el aviso «Un servicio de la atención requiere consentimiento firmado»

2. **Escenario**: Firma
   - **Dado** el tutor presente
   - **Cuando** firma en la tableta el texto de cirugía
   - **Entonces** se guarda el texto aceptado, la firma, el firmante y la hora; ya se puede finalizar

3. **Escenario**: Firma inválida
   - **Dada** una imagen de 500 KB
   - **Cuando** se envía
   - **Entonces** se rechaza con el aviso «La firma debe ser un PNG de hasta 200 KB»

---

### Casos límite

- Un consentimiento firmado no se edita ni se borra; si hubo un error se registra otro.
- Puede firmar el tutor o la persona que él autorice en el momento; se guardan su nombre y su documento, si firma el tutor o una persona autorizada y, en este último caso, su parentesco o relación con el tutor, escrito libremente.
- El texto de cada tipo de consentimiento es fijo en esta versión (la clínica no lo configura) y el veterinario puede completarlo antes de la firma; queda copiado tal como se aceptó.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir registrar consentimientos de tipo cirugía, anestesia, eutanasia u otro en una atención en borrador, con texto, firmante (nombre, documento, si es el tutor o una persona autorizada y, de ser autorizada, su relación con el tutor) y firma PNG <= 200 KB.
- **FR-002**: El sistema DEBE impedir finalizar una atención con algún servicio que requiere consentimiento si no tiene al menos un consentimiento registrado.
- **FR-003**: El sistema NO DEBE permitir modificar ni borrar un consentimiento registrado.
- **FR-004**: El sistema DEBE ofrecer el consentimiento para impresión.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Consentimiento informado**: Texto aceptado, firmante y firma.

### Reglas de negocio

- **BR-001**: El consentimiento se exige por servicio (requiere consentimiento en M1-002), no por tipo de atención.

## Requisitos no funcionales

- **NFR-001**: Integridad: el texto y la firma se guardan tal cual se aceptaron.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las atenciones con servicios que requieren consentimiento se finaliza sin él.
