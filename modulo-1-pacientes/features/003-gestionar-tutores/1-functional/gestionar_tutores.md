# Especificación de funcionalidad: Gestionar tutores

**Creado**: 2026-11-26  
**Feature**: M1-003 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar tutores» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Recepcionista, Administrador de clínica, Veterinario  
**Pantalla**: Tutores  

## Resumen

La recepcionista registra y actualiza a los tutores: documento único en la clínica, contacto, datos de facturación y la autorización expresa para recibir recordatorios.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La recepcionista registra y busca tutores (Prioridad: P1)

Como recepcionista, quiero registrar y encontrar rápido a un tutor, para asociarle mascotas y agendar citas.

**Por qué esta prioridad**: Toda mascota necesita un tutor y M3 factura a nombre del tutor.

**Prueba independiente**: Se puede crear un tutor y encontrarlo por documento o nombre.

**Escenarios de aceptación**:

1. **Escenario**: Registro
   - **Dado** un documento que no existe en la clínica
   - **Cuando** registra al tutor con CC, nombres, teléfono y correo
   - **Entonces** queda guardado sin autorización de recordatorios salvo que lo marque

2. **Escenario**: Documento repetido
   - **Dado** un tutor con CC 1082345678
   - **Cuando** se registra otro con el mismo documento
   - **Entonces** se rechaza con el aviso «Ya existe un tutor con ese tipo y número de documento» y se ofrece abrir el existente

3. **Escenario**: Empresa como tutor
   - **Dado** un tutor con NIT
   - **Cuando** se registra
   - **Entonces** se pide razón social en lugar de nombres y apellidos

4. **Escenario**: Documento con formato inválido
   - **Dado** un tutor con tipo de documento CC
   - **Cuando** se registra con el número 12AB
   - **Entonces** se rechaza con el aviso «El número no corresponde al tipo de documento»

---

### Historia de usuario 2 - La recepcionista actualiza datos y autorizaciones (Prioridad: P2)

Como recepcionista, quiero actualizar el contacto y la autorización de recordatorios, para que los avisos lleguen a quien los aceptó y al correo vigente.

**Por qué esta prioridad**: M2 solo envía recordatorios a quien los autorizó (protección de datos personales, Ley 1581 de 2012).

**Prueba independiente**: Se puede quitar la autorización de recordatorios de un tutor y comprobar que M2 recibe el aviso de tutor actualizado con el cambio.

**Escenarios de aceptación**:

1. **Escenario**: Retirar autorización
   - **Dado** un tutor con dos mascotas y avisos pendientes que aceptaba recordatorios
   - **Cuando** se desmarca la autorización
   - **Entonces** se envía un aviso de tutor actualizado y M2 deja sin enviar los recordatorios y avisos pendientes de ese tutor (M2-018)

2. **Escenario**: Cambio de correo
   - **Dado** un tutor con un aviso de vacuna programado
   - **Cuando** se corrige su correo
   - **Entonces** M2 envía el aviso al correo nuevo

3. **Escenario**: Cambio sin efecto en contacto
   - **Dado** un tutor
   - **Cuando** se corrige solo su dirección
   - **Entonces** no se envía ningún aviso

4. **Escenario**: Edición concurrente
   - **Dadas** dos recepcionistas editando el mismo tutor
   - **Cuando** guarda la segunda con versión vieja
   - **Entonces** se rechaza con el aviso «Otra persona modificó el recurso; recárguelo y vuelva a intentar»

---

### Casos límite

- La búsqueda ignora tildes y mayúsculas.
- Un tutor no se borra; si ya no tiene mascotas activas simplemente deja de aparecer en las búsquedas por mascota.
- El veterinario puede buscar y ver tutores, pero no crearlos ni editarlos.
- Cambiar el documento de un tutor está permitido (error de digitación) y queda auditado; las facturas ya emitidas conservan el documento con el que se emitieron.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a recepcionista y administrador de clínica crear, buscar y editar tutores, y al veterinario solo buscarlos y consultarlos.
- **FR-002**: El sistema DEBE validar que el tipo y número de documento sean únicos en la clínica y coherentes (CC: 5 a 10 dígitos; NIT: 9 o 10 dígitos; CE, PASAPORTE, PPT: 4 a 20 alfanuméricos).
- **FR-003**: El sistema DEBE validar formato de correo y teléfono (7 a 15 dígitos).
- **FR-004**: El sistema DEBE registrar la autorización de recordatorios solo por acción explícita; mientras nadie la marque, el tutor queda sin autorización.
- **FR-005**: El sistema DEBE buscar por nombre, apellido o documento con al menos 2 caracteres.
- **FR-006**: El sistema DEBE auditar quién creó y modificó cada tutor.
- **FR-007**: Cuando cambian nombre, documento, correo, teléfono o la autorización de recordatorios, el sistema DEBE enviar un aviso de tutor actualizado con motivo datos de contacto junto con el cambio.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Tutor**: Responsable y pagador de una o más mascotas.

### Reglas de negocio

- **BR-001**: El tutor es quien recibe la factura (M3) y los recordatorios (M2).
- **BR-002**: Un tutor pertenece a una sola clínica; otra clínica puede registrar a la misma persona por separado.
- **BR-003**: M1 es el dueño de la autorización de recordatorios; M2 solo la copia y la actualiza con el aviso de tutor actualizado.

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de tutor actualizado) cuando: Cambian los datos de contacto o la autorización de recordatorios de un tutor (M1-003), o una mascota pasa a otro tutor (M1-004). Lo reciben M2-018 (Actualizar contacto del tutor).

## Requisitos no funcionales

- **NFR-001**: Privacidad: los datos personales solo se muestran a roles de la clínica; los logs no guardan documentos completos.
- **NFR-002**: La búsqueda de tutores responde de forma ágil aunque la clínica tenga muchos tutores registrados.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las clínicas tiene dos tutores con el mismo documento.
- **SC-002**: El 100% de los tutores creados sin marcar la autorización queda sin autorización de recordatorios.
