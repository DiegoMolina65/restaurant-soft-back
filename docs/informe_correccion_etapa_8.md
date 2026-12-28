# ARAMOL_ORDER_FLOW — Cierre de la corrección de auditoría de etapa 8

## 1. Resultado

La corrección solicitada está implementada. Los siete endpoints conservan su
contrato funcional, excepto la eliminación intencional del token en las
respuestas generales y de actualización. Compilación y pruebas aprobadas.

## 2. Hallazgo y solución

Antes, `tableSelect` incluía `dta_qr_code: true` y se reutilizaba en creación,
listados, consulta individual, actualización y consultas internas.
Ahora `tableSelect` contiene solo `dta_id`, `bra_id`, `dta_number`,
`dta_capacity` y `dta_status`. La selección `tableCreationSelect` extiende
la anterior con `dta_qr_code: true` y se utiliza únicamente en la creación.
Esto evita recuperar innecesariamente el token incluso en `requireTable()`.
La resolución pública conserva su selección específica; usa el token como
criterio de búsqueda, no como campo devuelto. La consulta de colisión sigue
seleccionando solo el ID. No se cambió la generación ni el almacenamiento.

| Endpoint | Token antes | Token después |
|---|---|---|
| POST /branches/:branchId/tables | Sí | Sí |
| GET /branches/:branchId/tables | Sí | No |
| GET /tables | Sí | No |
| GET /tables/:id | Sí | No |
| PATCH /tables/:id | Sí | No |
| DELETE /tables/:id | No | No |
| GET /tables/qr/:token | No | No |

Ejemplo de consulta individual anterior (token ilustrativo):

```json
{"dta_id":13,"bra_id":2,"dta_number":"Mesa 13","dta_capacity":4,"dta_status":1,"dta_qr_code":"<token>"}
```

Respuesta nueva:

```json
{"dta_id":13,"bra_id":2,"dta_number":"Mesa 13","dta_capacity":4,"dta_status":1}
```

## 3. Archivos de la corrección

Modificados en el backend:

- `src/modules/dining-table/dining-table.service.ts`: dos selecciones
  explícitas y aplicación de la selección exclusiva de creación.
- `test/dining-table.test.cjs`: registro de las selecciones reales enviadas a
  Prisma simulado, actualización de una afirmación del contrato anterior y
  nueva prueba de auditoría.
- `docs/etapa-8.md`: nuevo contrato HTTP, justificación, recuperación futura
  de QR, condiciones de seguridad y resultados.

Creado: `docs/informe_correccion_etapa_8.md` (este informe).

Se conservaron el controlador, módulo, DTOs, pruebas de restaurant/branch,
adaptador HTTP en memoria, configuración, dependencias, esquema y reglas de
negocio. No hubo cambios funcionales fuera del alcance.

## 4. Verificación automatizada

| Comando | Resultado |
|---|---|
| npm run build | Código de salida 0 |
| npm test | Código de salida 0: 16 aprobadas, 0 fallidas, 0 omitidas |
| git diff --check | Sin errores |

Se conservaron las 15 pruebas reportadas anteriormente por Node y se agregó
una nueva subprueba de auditoría. El total de 16 incluye los dos tests
contenedores y sus 14 subpruebas. La nueva prueba valida los siete endpoints:

- La creación devuelve el token generado y este coincide con el almacenado.
- Ambos listados y la consulta individual usan las selecciones exactas sin QR.
- PATCH no selecciona ni devuelve el token, y el dato almacenado no cambia al
  editar número, capacidad y estado. Se rechaza la edición directa del token.
- El QR original identifica la mesa actualizada, incluso al cambiar de
  estado; la respuesta pública no devuelve el token ni otro dato interno.
- DELETE mantiene el token almacenado al eliminar lógicamente la mesa y el
  QR deja de resolverse.
- Se mantienen las pruebas anteriores de colisiones, paginación, aislamiento,
  eliminación lógica, transiciones de estado, cuentas y pedidos históricos.

## 5. Restricciones respetadas

El archivo `prisma/schema.prisma` conservó el mismo SHA-256 anterior y posterior:

```text
212D0E7D23F1C1593CEF2FBE5DBDEE93FE3CDAA9AAF7C82CAA47AB2AD3299C59
```

No se conectó a PostgreSQL, no se modificaron registros, tablas, relaciones ni
restricciones; no se ejecutaron migraciones, db push, db pull ni introspecciones.
No se modificó .env, el frontend o los endpoints. No se añadieron dependencias.
No se inició la etapa 9.

## 6. Alcance de la aprobación y pendientes de producción

La corrección está completada y verificada con las pruebas autorizadas.
Las pruebas HTTP se ejecutaron en memoria con Prisma simulado; no constituyen
una prueba de integración contra PostgreSQL real. Se mantiene pendiente la
verificación aislada de la BD y el mapeo de estados de cuentas durante la
etapa 9. La autorización por restaurante/sucursal, protección de rutas
administrativas, límites de solicitudes y redacción de tokens en registros
siguen siendo requisitos previos a producción. La posible recuperación del
token para reimpresión se evaluará posteriormente mediante una operación
administrativa con permisos, sin implementar un endpoint adicional ahora.

## 7. Paquete de revisión

En la carpeta del proyecto `proyecto_propio/revision_etapa_8` y su copia
comprimida `revision_etapa_8.zip` se incluyen fuentes TypeScript originales
(módulos, DTOs, utilidades comunes, configuración y cliente generado de Prisma),
pruebas, adaptador HTTP, esquema, documentación, manifests y configuración de
compilación. No se incluyen .env, .git, node_modules ni dist.

Estado: **corrección de auditoría completada; etapa 8 lista para revisión y
aprobación antes de iniciar la etapa 9.**
