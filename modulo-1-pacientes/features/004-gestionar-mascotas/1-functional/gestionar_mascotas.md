# Especificación de funcionalidad: Gestionar mascotas

**Creado**: 2026-11-26  
**Feature**: M1-004 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar mascotas» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Recepcionista, Veterinario, Administrador de clínica  
**Pantalla**: Ficha de la mascota  
**Depende de**: [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md), [M1-003 Gestionar tutores](../../003-gestionar-tutores/1-functional/gestionar_tutores.md)  

## Resumen

La recepcionista registra mascotas con número de historia consecutivo, especie, raza, tamaño, peso y alertas (alergias, condiciones, comportamiento). También permite cambiar el tutor responsable con auditoría.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La recepcionista registra una mascota (Prioridad: P1)

Como recepcionista, quiero registrar una mascota asociada a su tutor, para poder agendarla y atenderla.

**Por qué esta prioridad**: Es el paciente: sin él no hay citas, atenciones ni cobros.

**Prueba independiente**: Se puede registrar una mascota y verla con su número de historia en la búsqueda de pacientes.

**Escenarios de aceptación**:

1. **Escenario**: Registro
   - **Dado** un tutor existente y la especie Canino
   - **Cuando** registra a Luna, hembra, mediana, 12 kg
   - **Entonces** queda «Activa» con el siguiente número de historia

2. **Escenario**: Raza de otra especie
   - **Dada** la raza Persa (Felino)
   - **Cuando** se registra un Canino con esa raza
   - **Entonces** se rechaza con el aviso «La raza no pertenece a la especie»

3. **Escenario**: Microchip repetido
   - **Dada** una mascota con microchip 985112003456789
   - **Cuando** se registra otra con el mismo
   - **Entonces** se rechaza con el aviso «Ya existe una mascota con ese microchip»

---

### Historia de usuario 2 - La ficha se mantiene al día y muestra alertas (Prioridad: P1)

Como recepcionista o veterinario, quiero actualizar los datos y alertas de la mascota, para que todos vean lo importante antes de atenderla.

**Por qué esta prioridad**: Una alergia o un comportamiento agresivo no vistos pueden causar daño.

**Prueba independiente**: Se puede agregar una alergia y verla en la ficha de la mascota que consulta M2.

**Escenarios de aceptación**:

1. **Escenario**: Alerta visible
   - **Dada** una mascota sin alertas
   - **Cuando** se registra la alergia a penicilina
   - **Entonces** aparece como alerta en todas las pantallas que muestran la mascota

2. **Escenario**: Mascota fallecida
   - **Dada** una mascota «Fallecida»
   - **Cuando** se intenta editar
   - **Entonces** se rechaza con el aviso «La mascota está registrada como fallecida»

---

### Historia de usuario 3 - Se cambia el tutor responsable (Prioridad: P3)

Como recepcionista, quiero transferir una mascota a otro tutor, para reflejar un cambio de dueño.

**Por qué esta prioridad**: Las mascotas cambian de hogar; la historia debe seguir con el animal.

**Prueba independiente**: Se puede cambiar el tutor y ver el cambio en el historial.

**Escenarios de aceptación**:

1. **Escenario**: Transferencia
   - **Dado** Luna con tutor Ana
   - **Cuando** se transfiere a Carlos
   - **Entonces** el tutor queda Carlos, el historial guarda el cambio, las atenciones pasadas conservan el tutor de su momento y se envía el aviso de tutor actualizado (motivo cambio de tutor) para que M2 avise a Carlos y no a Ana

---

### Casos límite

- La edad se calcula desde la fecha de nacimiento; si es estimada se muestra "aprox.".
- El peso de la ficha se actualiza también al finalizar una atención con peso (M1-009).
- El número de historia nunca se reutiliza, ni siquiera si la mascota fallece.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a recepcionista, veterinario y administrador de clínica registrar y editar mascotas de un tutor existente.
- **FR-002**: El sistema DEBE asignar un número de historia consecutivo por clínica, sin huecos ni duplicados.
- **FR-003**: El sistema DEBE validar especie activa, raza de esa especie, fecha de nacimiento no futura, microchip de 15 dígitos único y peso entre 0,01 y 999,99 kg.
- **FR-004**: El sistema DEBE guardar alergias, condiciones crónicas y alerta de comportamiento como alertas del paciente.
- **FR-005**: El sistema DEBE impedir editar una mascota «Fallecida».
- **FR-006**: El sistema DEBE permitir cambiar el tutor responsable, registrar el cambio en un historial y enviar el aviso de tutor actualizado con motivo cambio de tutor, la mascota y los datos del tutor nuevo, junto con el cambio.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Mascota**: Paciente con número de historia, datos, tamaño, peso, alertas y estado.
- **Historial de tutor**: Cambios de responsable.

### Reglas de negocio

- **BR-001**: La historia clínica sigue al animal, no al tutor.
- **BR-002**: El tamaño de la mascota decide el precio de los servicios con precio por tamaño (M1-002).

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de tutor actualizado) cuando: Cambian los datos de contacto o la autorización de recordatorios de un tutor (M1-003), o una mascota pasa a otro tutor (M1-004). Lo reciben M2-018 (Actualizar contacto del tutor).

## Requisitos no funcionales

- **NFR-001**: El consecutivo se asigna con un contador transaccional, nunca con una secuencia nativa.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de los números de historia se repite o queda con huecos.
- **SC-002**: El 100% de las alertas registradas aparece en la ficha de la mascota que consulta M2.
