# ARAMOL_ORDER_FLOW — Etapa 8: mesas y QR

## Contrato HTTP

Los seis endpoints administrativos deberán estar autenticados y autorizados antes
de exposición pública. Por ahora siguen la arquitectura de la etapa 7.

| Método | Ruta | Éxito | ¿Devuelve el token QR? |
|---|---|---|---|
| POST | /branches/:branchId/tables | 201, mesa creada | Sí |
| GET | /branches/:branchId/tables | 200, lista paginada de la sucursal | No |
| GET | /tables | 200, lista paginada | No |
| GET | /tables/:id | 200, mesa | No |
| PATCH | /tables/:id | 200, mesa actualizada | No |
| DELETE | /tables/:id | 204, sin contenido | No |
| GET | /tables/qr/:token | 200, contexto público de mesa | No |

Los endpoints administrativos de listado, consulta individual y actualización
devuelven solamente `dta_id`, `bra_id`, `dta_number`, `dta_capacity` y
`dta_status`. La selección general de Prisma (`tableSelect`) excluye
`dta_qr_code`, incluso en la consulta interna `requireTable()`.
Únicamente la creación usa `tableCreationSelect`, que añade `dta_qr_code`
para permitir la futura generación de la imagen del QR. Las listas usan
`{ data, meta: { page, limit, total, totalPages } }`.
No se exponen marcadores de eliminación ni relaciones completas.

- POST: `dta_number` obligatorio (texto no vacío, hasta 20 caracteres);
  `dta_capacity` opcional, entero positivo de hasta 2147483647 o null.
  El schema permite capacidad nula. El estado se omite al insertar para
  respetar el valor predeterminado 1 de PostgreSQL.
- PATCH: los mismos campos son opcionales y se puede enviar
  `dta_status` (1, 3 o 4). No se acepta el estado 2 manualmente.
  Las propiedades ajenas al DTO se rechazan; no se cambia QR, ID ni sucursal.
- IDs: enteros positivos hasta 2147483647. Validación global de NestJS
  con whitelist, forbidNonWhitelisted y transform.
- Listas: `page` (1 por defecto, máximo 1000000), `limit`
  (20 por defecto, máximo 100), `branchId`, `dta_status` (1–4),
  `name` (búsqueda parcial de número/nombre, insensible a mayúsculas),
  `sortBy` (dta_id, dta_number, dta_capacity, dta_status), `sortOrder`
  (asc/desc). Orden predeterminado por ID ascendente y desempate por ID.
  En la ruta anidada, branchId de consulta debe coincidir con la ruta.
- 400: entrada inválida; 404: recurso no disponible; 409: unicidad,
  restricciones de negocio o conflicto de transacción; 500: error inesperado,
  sin detalles de Prisma en la respuesta.

Los filtros exigen dta_mdel, bra_mdel y res_mdel iguales a 0.
Un valor nulo no se considera activo. No se modifican datos de los padres.
La unicidad del número dentro de la sucursal incluye mesas eliminadas
lógicamente, porque la restricción existente no es parcial.

## Estados

| Estado | Nombre | ¿QR identifica? | ¿Puede iniciar nueva cuenta? |
|---|---|---|---|
| 1 | AVAILABLE | Sí | Sí, si no hay cuenta bloqueante según etapa 9 |
| 2 | OCCUPIED | Sí | No |
| 3 | TEMPORARILY_UNAVAILABLE | Sí | No |
| 4 | OUT_OF_SERVICE | Sí | No |

PATCH permite transiciones entre 1, 3 y 4 sin cuentas sin cerrar.
No cambia una mesa ocupada de estado. Se permiten ediciones de número
y capacidad si no cambian el estado. Si un QR identifica una mesa
bloqueada, la API devuelve 200 y canStartNewAccount=false; no abre cuentas.

La etapa 9 confirmó el mapeo de aplicación: 1 ACTIVE, 2
ACCOUNTS_RECEIVABLE, 3 CLOSED y 4 CANCELLED. Para evitar liberar una
mesa por datos históricos inconsistentes, la regla compartida considera
bloqueante cualquier cuenta que no esté en 3 o 4, o que no tenga fecha
de cierre, incluso si está eliminada lógicamente. La apertura/cierre
de etapa 9 coordina las escrituras con las modificaciones de mesa.
El contrato HTTP de etapa 8 y la minimización del QR no cambian.
Los CHECK reales de PostgreSQL aún requieren verificación en el entorno destino.

DELETE rechaza mesas ocupadas, cuentas bloqueantes y cualquier
pedido asociado, incluso histórico o eliminado. Una cuenta cerrada sin
pedidos no impide la eliminación lógica y conserva su FK. Se actualiza
exclusivamente dta_mdel=9. Las escrituras usan transacciones Serializable
y filtros de disponibilidad; las transacciones concurrentes rechazadas
se traducen a 409. No se implementa apertura o cierre de cuentas.

## QR

Se generan 32 bytes aleatorios mediante node:crypto y base64url
(256 bits, 43 caracteres). El token se conserva durante la vida de la
mesa; no contiene un ID ni se guarda como URL o imagen. La restricción
UNIQUE es la última garantía. Ante P2002 se verifica que el token
intentado existe, incluyendo registros eliminados; se intenta como máximo
3 veces. Otros conflictos no se reintentan.

GET /tables/qr/:token admite el formato base64url de 43 caracteres
generado en esta etapa. Token sin coincidencia, formato incorrecto
o contexto eliminado reciben el mismo 404. Si hubiera tokens heredados
de otro formato, deben inventariarse antes del despliegue; no se ha
consultado ni modificado la base de datos para hacerlo.

Ejemplo de respuesta:

```json
{
  "table": { "dta_number": "Mesa 13", "dta_status": 1, "status": "AVAILABLE" },
  "branch": { "bra_name": "Centro" },
  "restaurant": { "res_name": "ARAMOL", "res_image": null },
  "canStartNewAccount": true
}
```

No se devuelven IDs internos, tokens, cuentas, teléfonos ni datos de
administración en la resolución pública. El indicador de disponibilidad
es informativo, no una autorización ni reserva. Se usa Cache-Control:
no-store. Antes del despliegue debe configurarse limitación de solicitudes
por IP/cliente en el proxy o servidor, evitar registrar tokens completos
en logs de acceso, usar HTTPS y separar las rutas públicas/administrativas.
No se agregan dependencias ni un sistema de autenticación anticipado.

### Corrección de auditoría: minimización del token

Las consultas generales y PATCH no recuperan el token en la selección de
Prisma ni lo devuelven al cliente. No se oculta un campo previamente
recuperado por el servicio. La creación sigue devolviendo el token y la
resolución pública usa su propia selección; consultar por token no implica
devolverlo. El token permanece intacto durante las actualizaciones.
Esta separación reduce la exposición innecesaria y la posibilidad de
recopilar tokens masivamente; no sustituye la autorización por restaurante
y sucursal. Un QR visible en una mesa identifica su contexto, pero no
constituye por sí mismo autenticación ni autorización.

Si más adelante se necesita recuperar el código para volver a imprimirlo,
deberá evaluarse una operación administrativa específica con permisos
adecuados. No se implementa esa ruta ni regeneración, revocación o generación
de imágenes QR en esta corrección.

## Verificación

`npm run build` compila NestJS. `npm test` ejecuta las suites de
restaurant/branch y dining-table con Prisma simulado, sin conexión a
PostgreSQL. El adaptador de pruebas ejecuta las solicitudes HTTP en memoria
contra Express/Nest (sin puertos TCP ni dependencias nuevas).
Estas pruebas comprueban contratos HTTP, validación,
consultas y escrituras simuladas, no el comportamiento real de las
restricciones ni el aislamiento de transacciones sobre PostgreSQL.
No se ejecutan migraciones, introspecciones o cambios de esquema.
La prueba de auditoría comprueba tanto las selecciones efectivas enviadas a
Prisma simulado como las respuestas HTTP; verifica que el token se conserve,
que el QR original funcione después de actualizar número, capacidad y estado,
y que la eliminación lógica conserve el token almacenado sin permitir resolverlo.

Resultado de la corrección de auditoría: `npm run build` y `npm test`
finalizaron con código 0; Node reportó 16 pruebas aprobadas, 0 fallidas.
