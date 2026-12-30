# Validaciones compartidas de las etapas 7 a 11

El acceso al menú tiene requisitos adicionales a los de identificación de una mesa. Las funciones comunes reciben el cliente Prisma de quien las llama y respetan su transacción, selección de campos y nivel de aislamiento.

| Archivo en src/common/database | Responsabilidad |
|---|---|
| table-account-rules.ts | Estados y nombres, filtros de actividad anidados, formato QR, condición de bloqueo y coherencia de una cuenta según su marcador y sus fechas |
| table-context.ts | requireActiveBranch, resolveTableByToken y findBlockingAccounts. El consumidor indica los campos requeridos. Se consultan como máximo dos bloqueos para detectar ambigüedad |
| menu-context.ts | resolveMenuContext exige una mesa ocupada y una única cuenta ACTIVE coherente, y obtiene el restaurante para el menú y los adicionales |

## Reglas que permanecen en cada servicio

- Restaurant y Branch comparten los filtros de actividad. Los valores escritos al crear o retirar siguen explícitos.
- DiningTable conserva la generación del token, el historial protegido, las transiciones manuales y la respuesta pública. Un QR válido puede identificar una mesa libre. Para decidir si se puede iniciar una cuenta basta detectar un bloqueo en la consulta de la mesa. Solo la creación administrativa devuelve el token.
- TableAccount conserva el reloj inyectado, la apertura, las transiciones, los bloqueos de concurrencia, las alertas y la respuesta pública. La consulta vigente admite ACTIVE y CxC. Solo ACTIVE admite pedidos. El listado de alertas mantiene la agrupación por mesas antes de paginar.
- El menú rechaza CxC y conserva las transacciones de lectura existentes. La consulta compartida de bloqueos sí detecta filas inconsistentes. Las cuentas terminales correctamente cerradas no bloquean.

## Verificación local

Compilación y git diff --check correctos. npm test pasó de 49 a 54 resultados aprobados sin cambiar las pruebas anteriores. test/shared-validations.test.cjs cubre filtros y estados, mesa libre y proyección QR, fechas con reloj suministrado, CxC y bloqueos inconsistentes. La comparación SHA-256 de los 117 archivos iniciales detectó solo los seis cambios autorizados. Las pruebas utilizan Prisma simulado. No se ejecutaron operaciones contra PostgreSQL real ni se implementó la etapa 12.
