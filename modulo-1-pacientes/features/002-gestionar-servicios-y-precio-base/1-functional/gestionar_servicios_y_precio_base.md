# Especificación de funcionalidad: Gestionar servicios y precio base

**Creado**: 2026-11-26  
**Feature**: M1-002 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar servicios y precio base» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Servicios y tarifas  

## Resumen

El administrador mantiene el catálogo de servicios clínicos: duración (para la agenda de M2), si requiere consentimiento, categoría de impuesto y precio base, opcionalmente distinto por tamaño de la mascota (pequeño, mediano, grande o gigante). M1 es el dueño de este precio; M3 lo recibe congelado en el aviso de atención finalizada.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador crea y edita servicios (Prioridad: P1)

Como administrador de clínica, quiero mantener los servicios con su precio base, duración y categoría de impuesto, para que la agenda, la atención y la facturación usen los mismos datos.

**Por qué esta prioridad**: Es el origen del precio de todo servicio clínico; sin él M3 no tiene qué cobrar.

**Prueba independiente**: Se puede crear un servicio, agendarlo en M2 y verlo cobrado en M3 con su precio base.

**Escenarios de aceptación**:

1. **Escenario**: Crear servicio
   - **Dado** un código que no existe
   - **Cuando** crea "Consulta general" de 30 minutos, precio 60.000, general, agendable
   - **Entonces** queda activo y aparece en el catálogo de servicios

2. **Escenario**: Precio por tamaño
   - **Dado** un servicio de baño con precios por tamaño
   - **Cuando** se registra una atención de un perro grande
   - **Entonces** la línea se congela con el precio de grande; si el tamaño no tiene precio propio, se usa el precio base

3. **Escenario**: Código repetido
   - **Dado** un servicio con el código CONS-GEN
   - **Cuando** se crea otro con ese código
   - **Entonces** se rechaza con el aviso «Ya existe un servicio con ese código»

---

### Historia de usuario 2 - Los cambios de precio quedan en el historial y no tocan lo ya atendido (Prioridad: P1)

Como administrador, quiero cambiar precios sin alterar atenciones ya cerradas, para mantener la facturación correcta.

**Por qué esta prioridad**: Un cambio de tarifa no puede reescribir cobros pasados.

**Prueba independiente**: Se puede cambiar un precio y verificar que una atención finalizada antes conserva el suyo.

**Escenarios de aceptación**:

1. **Escenario**: Cambio de precio
   - **Dado** un servicio con precio 60.000
   - **Cuando** se cambia a 65.000
   - **Entonces** queda una entrada de historial con ambos valores, quién y cuándo

2. **Escenario**: Atención en borrador
   - **Dada** una atención en borrador con ese servicio
   - **Cuando** se finaliza después del cambio
   - **Entonces** la línea se congela con 65.000

3. **Escenario**: Archivar
   - **Dado** un servicio usado en atenciones
   - **Cuando** se archiva
   - **Entonces** deja de ofrecerse en agenda y atención; el historial lo conserva

---

### Casos límite

- Las estancias de hospitalización no son servicios de M1: su tarifa es de las jaulas de M2 (M2-002).
- Un servicio de cirugía se crea marcado como «requiere consentimiento»; se puede cambiar.
- Un precio 0 es válido (por ejemplo, un control gratuito).
- Archivar un servicio es definitivo: no se vuelve a activar. Para volver a ofrecerlo se crea uno nuevo, igual que una jaula archivada en M2-002.
- El código de un servicio es único solo entre los servicios no archivados: se puede crear uno nuevo con el código de uno archivado.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica crear, editar y archivar servicios con código, nombre, categoría, duración, agendable, requiere consentimiento, precio base, precios por tamaño opcionales y categoría de impuesto.
- **FR-002**: El sistema DEBE validar código único entre los servicios no archivados, duración de 5 a 480 minutos en múltiplos de 5, precios >= 0 con máximo 2 decimales y una categoría de impuesto válida.
- **FR-003**: El sistema DEBE registrar en el historial cada cambio de precio con el valor anterior, el nuevo, quién y cuándo.
- **FR-004**: El sistema NO DEBE modificar líneas de atenciones finalizadas al cambiar un precio.
- **FR-005**: El precio que se congela en una atención DEBE ser el del tamaño de la mascota si existe, o el precio base si no.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Servicio clínico**: Lo que la clínica ofrece y cobra.
- **Historial de precio**: Auditoría de cambios de precio.

### Reglas de negocio

- **BR-001**: M1 es el único dueño del precio de los servicios clínicos.
- **BR-002**: Archivar nunca borra; un servicio archivado no se agenda ni se aplica.

## Requisitos no funcionales

- **NFR-001**: Auditabilidad de precios.
- **NFR-002**: Los importes se manejan como decimales exactos, nunca como coma flotante.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los cambios de precio queda en el historial.
- **SC-002**: El 0% de las atenciones finalizadas cambia de precio por una edición del catálogo.
