# ARAMOL_ORDER_FLOW · Etapa 11 V2

## Alcance y estructura

El catálogo de cada restaurante se comparte entre sus sucursales. Un adicional pertenece a un solo producto. La cadena de consulta exige restaurante, categoría, producto y adicional con sus respectivos indicadores de baja en 0. Se excluyen también los valores nulos. No hay inventario, restauración ni agotamiento temporal. El precio DECIMAL(10,2) y las relaciones existentes se conservan.

AdditionModule conecta los controladores administrativos y públicos con AdditionService y AdditionMenuService. El primero aplica las reglas comerciales y selecciona los campos. El segundo resuelve el restaurante del QR antes de listar. Los DTO de ruta, cuerpo y filtros están agrupados en dto/addition.dto.ts. Se reutilizan la validación decimal del catálogo, los parámetros de producto, la paginación y los auxiliares de transacciones.

## Contrato HTTP

La base administrativa es `/restaurants/:restaurantId/products/:productId/additions`.

| Método | Ruta respecto de la base | Éxito |
|---|---|---|
| POST | Base | 201 con adicional |
| GET | Base | 200 con página |
| GET | /:additionId | 200 con adicional |
| PATCH | /:additionId | 200 con adicional actualizado |
| DELETE | /:additionId | 204 sin cuerpo |

Para crear un adicional en el producto 10 del restaurante 1 se envía POST a `/restaurants/1/products/10/additions` con este cuerpo.

```json
{"add_name":"Queso extra","add_price":"5.00"}
```

La respuesta administrativa incluye el producto asociado.

```json
{"add_id":1,"pro_id":10,"add_name":"Queso extra","add_price":"5.00"}
```

PATCH acepta uno o ambos campos comerciales, por ejemplo `{"add_price":"6.00"}`. Los identificadores positivos hasta 2147483647 se reciben en la ruta. No se permite trasladar el adicional, asignar marcadores de baja ni proporcionar campos desconocidos.

El nombre se recorta, requiere de 1 a 120 caracteres y no puede repetirse entre adicionales activos del mismo producto sin distinguir mayúsculas. Un nombre retirado queda disponible. El precio es una cadena decimal positiva entre 0.01 y 99999999.99, con hasta ocho dígitos enteros y dos decimales. Se rechazan números JSON, cero, negativos, espacios, exponentes y exceso de precisión. Prisma.Decimal conserva la precisión y la respuesta incluye dos decimales. DELETE solo cambia add_mdel a 9. La repetición devuelve 404.

### Consulta pública

GET `/tables/qr/:token/menu/products/:productId/additions` devuelve 200 con Cache-Control: no-store y una proyección comercial.

```json
{"data":[{"add_id":1,"add_name":"Queso extra","add_price":"6.00"}],"meta":{"page":1,"limit":20,"total":1,"totalPages":1}}
```

Ambos listados admiten page (1 a 1000000), limit (1 a 100) y name (búsqueda parcial, hasta 120 caracteres). Los valores iniciales son página 1 y límite 20. El orden público es add_name ascendente, con empate por add_id ascendente. El listado administrativo añade minPrice y maxPrice inclusivos desde cero, sortBy (add_id, add_name o add_price) y sortOrder (asc o desc). Se rechazan rangos invertidos. Producto válido sin resultados devuelve 200 con data vacía y total 0.

El componente compartido resolveMenuContext valida el formato QR, mesa, sucursal y restaurante activos, mesa ocupada y exactamente una cuenta bloqueante ACTIVE vigente, no eliminada, sin cierre y con apertura válida no futura. Consulta hasta dos cuentas bloqueantes para detectar conflictos. Respeta cuentas terminales cerradas y rechaza CxC e inconsistencias. El restaurante se deduce del QR dentro de la misma transacción. La respuesta omite token, contexto, marcadores e historial. No se crean cuentas ni pedidos, ni se alteran mesas, temporizadores o alertas.

## Integridad histórica y cambios de etapa 10

CategoryService detecta cualquier detalle relacionado a través de productos de la categoría, incluidos los retirados. Impide cambiar el nombre o darla de baja. Mantiene el bloqueo por productos activos. ProductService impide renombrar, trasladar o retirar productos con detalles. MenuService delega en la función compartida conservando el contrato. Las pruebas de catálogo distinguen los casos con historial de los que aún permiten traslado y baja.

AdditionService protege el nombre y la baja si hay cualquier order_detail_addition. No se filtran estados ni bajas del historial. Se aceptan valores de identidad sin cambios efectivos. Una solicitud mixta prohibida se rechaza completa. Se permiten descripción y orden de categoría, campos descriptivos, imagen, duración, porciones y precio del producto, y precio del adicional. No se reescriben ord_unit_price, ord_subtotal, oda_applied_price ni cus_subtotal. Las excepciones requieren contacto con soporte. No existe ruta para eludir los bloqueos.

## Errores, transacciones y pruebas

- 400 por entrada inválida, 404 por recurso ausente, inactivo o ajeno, o QR inválido.
- 409 por historial protegido, duplicado, contexto incompatible o conflicto concurrente P2034. Los fallos inesperados devuelven 500 sin detalles internos.
- Las lecturas compuestas usan RepeatableRead. Las escrituras usan Serializable con filtros condicionados. Prisma realiza filtros, proyecciones, orden, paginación y conteos. Las consultas de historial comprueban existencia sin descargar colecciones.
- npm test compila y ejecuta las pruebas HTTP en memoria. catalog.test.cjs y addition.test.cjs comparten el simulador de datos. Se cubren pertenencia, filtros, precios, cambios de identidad, historial retirado, coherencia de acceso QR, ausencia de escrituras, concurrencia simulada y reversión tras una escritura.

## Límites y etapa 12

La unicidad de nombres activos se comprueba en la aplicación. No hay índice único nuevo. Validar en PostgreSQL de ensayo colación, caracteres especiales, planes de ejecución, índices, aislamiento y escrituras simultáneas. Asegurar autenticación y autorización por restaurante antes de exponer la administración. La categoría original de ventas anteriores a traslados previos no se puede reconstruir con este esquema. Los atributos descriptivos editables pueden reflejar su valor actual.

La etapa 12 deberá coordinar transaccionalmente los pedidos con las modificaciones del catálogo, volver a validar pertenencia y precios y registrar importes desde el servidor. En una solicitud solo se agruparán unidades del mismo producto con idénticos adicionales, observaciones normalizadas y precios aplicados. Cada adicional se aplica una vez por unidad de la línea, respetando la unicidad de (ord_id, add_id). Dos hamburguesas de Bs 35, una con queso de Bs 5 y otra sin él, sumarán Bs 75 en un pedido con dos detalles y un solo registro de adicional. Esta etapa no crea pedidos.
