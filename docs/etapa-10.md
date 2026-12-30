# ARAMOL_ORDER_FLOW — Etapa 10, versión 2

## 1. Alcance y separación por etapas

Se implementan categorías, productos y consultas públicas del menú. Todas las
modificaciones de código se limitan a `src/modules/category/` y
`src/modules/product/`. Las utilidades y DTOs nuevos están dentro de estos
módulos. Se reutilizan los componentes existentes como dependencias de lectura
o importaciones, sin editar sus archivos. Las únicas adiciones fuera de esos
directorios en el backend son `test/catalog.test.cjs` y este documento.

El esquema vigente establece `restaurant → category → product`. Las sucursales
de un restaurante comparten su catálogo y precios. No se añaden columnas de
inventario, agotamiento temporal, orden de producto, moneda ni otros campos.
La baja lógica no representa agotamiento. No se implementa restauración,
adicionales, pedidos, pagos, comunicación en tiempo real ni frontend.

## 2. Contrato HTTP

| Método | Ruta administrativa | Éxito |
|---|---|---|
| POST | `/restaurants/:restaurantId/categories` | 201, categoría |
| GET | `/restaurants/:restaurantId/categories` | 200, lista paginada |
| GET | `/restaurants/:restaurantId/categories/:categoryId` | 200, categoría |
| PATCH | `/restaurants/:restaurantId/categories/:categoryId` | 200, categoría |
| DELETE | `/restaurants/:restaurantId/categories/:categoryId` | 204 |
| POST | `/restaurants/:restaurantId/categories/:categoryId/products` | 201, producto |
| GET | `/restaurants/:restaurantId/products` | 200, lista paginada |
| GET | `/restaurants/:restaurantId/products/:productId` | 200, producto |
| PATCH | `/restaurants/:restaurantId/products/:productId` | 200, producto |
| DELETE | `/restaurants/:restaurantId/products/:productId` | 204 |

| Método | Ruta pública | Éxito |
|---|---|---|
| GET | `/tables/qr/:token/menu/categories` | 200, lista paginada |
| GET | `/tables/qr/:token/menu/categories/:categoryId/products` | 200, lista paginada |
| GET | `/tables/qr/:token/menu/products/:productId` | 200, detalle |

Las tres rutas públicas incluyen `Cache-Control: no-store`. Identificadores
enteros positivos hasta 2147483647. Se rechazan campos no declarados,
parámetros de consulta desconocidos y PATCH sin campos modificables.
Los códigos de error son 400 (entrada o filtro inválido), 404 (recurso o QR
inexistente, inactivo o ajeno al contexto), 409 (conflicto de unicidad,
integridad, concurrencia o contexto de atención incompatible), y 500 para
fallos inesperados sin devolver detalles internos de Prisma. Los listados
vacíos con padre válido devuelven 200.

## 3. Categorías

- `cat_name`: obligatorio al crear, no vacío tras recortar espacios, máximo
  100 caracteres; `cat_description`: opcional, máximo 255 o null;
  `cat_display_order`: opcional, entero de 0 a 2147483647 o null.
- El restaurante se obtiene de la ruta y debe tener `res_mdel=0`.
  Creación asigna `cat_mdel=0`. PATCH sólo admite los tres campos anteriores.
  No se permite transferir categorías a otro restaurante.
- La unicidad `(res_id, cat_name)` se aplica según la restricción vigente,
  incluso cuando el nombre está reservado por una categoría dada de baja.
  No se introduce una restricción de unicidad adicional.
- DELETE únicamente asigna `cat_mdel=9` y exige que no existan productos
  asociados con `pro_mdel=0`. No hay eliminación física ni cascadas.
- Proyección administrativa: `cat_id`, `res_id`, `cat_name`, `cat_description`,
  `cat_display_order`. La proyección pública omite `res_id`.

## 4. Productos

- Obligatorios al crear: `pro_name` (150), `pro_short_description` (255),
  `pro_image` (500) y `pro_price`. Nombre y descripción corta no vacíos.
- Opcionales con null permitido: `pro_long_description` (500),
  `pro_preparation_time` (40), `pro_servings` (60).
- Precio: cadena decimal no negativa de hasta ocho dígitos enteros y dos
  decimales. Rango `0.00` a `99999999.99`. Se rechazan valores JSON numéricos,
  negativos, notación científica, espacios, exceso de decimales y valores
  fuera del rango. `Prisma.Decimal` se usa para persistencia, filtros y
  respuesta mediante `toFixed(2)`. Ejemplo de respuesta: `"35.00"`.
- Imagen: referencia URL HTTP/HTTPS sin credenciales incorporadas, hasta
  500 caracteres. No se descargan imágenes ni se admiten Base64 u otros protocolos.
- Se crea con `pro_mdel=0` y categoría indicada por la ruta. PATCH permite
  modificar los campos comerciales y `cat_id` dentro del mismo restaurante,
  hacia una categoría activa. No admite `pro_id` ni `pro_mdel` directamente.
- DELETE sólo cambia `pro_mdel=9`. Los pedidos, adicionales y precios
  históricos permanecen intactos aunque se actualice el precio o se dé de
  baja el producto. No se inventa unicidad de nombres de productos.
- Listado público: `pro_id`, `cat_id`, `pro_name`, `pro_short_description`,
  `pro_image`, `pro_price`. Detalle público y consultas administrativas
  añaden `pro_long_description`, `pro_preparation_time`, `pro_servings`.
  No se seleccionan marcadores de eliminación ni relaciones completas.

## 5. Filtros y orden

Estructura de listados: `{data,meta:{page,limit,total,totalPages}}`. `page=1`
(máximo 1000000), `limit=20` (máximo 100). Búsqueda parcial `name` sin
distinguir mayúsculas/minúsculas, con longitud limitada (100 en categorías
administrativas, 150 en productos y búsquedas públicas).

- Categorías administrativas: `sortBy=cat_display_order|cat_name|cat_id`,
  `sortOrder=asc|desc`. Por defecto orden de visualización ascendente,
  null al final en ambos sentidos, empate por `cat_id asc`.
- Productos administrativos: `categoryId` opcional de categoría activa
  del mismo restaurante, `minPrice`, `maxPrice` inclusivos, validados como
  cadenas decimales, `minPrice <= maxPrice`. `sortBy=pro_id|pro_name|pro_price`,
  `sortOrder=asc|desc`. Predeterminado `pro_name asc`, empate `pro_id asc`.
- Menú público: `page`, `limit`, `name`; orden fijo de categorías por orden
  ascendente con null al final y desempate por ID, y productos por nombre
  ascendente con desempate por ID. No se acepta un filtro de restaurante.

Los filtros y paginación se aplican en Prisma, con `RepeatableRead` para
mantener listados y conteos en la misma instantánea.

## 6. MenúService: contexto de consulta sin intervenir en etapa 9

`MenuController` sólo recibe parámetros y delega a `MenuService` (módulo
Product). Este resuelve el contexto de la consulta y retorna el menú dentro
de una sola transacción de lectura RepeatableRead. El servicio importa las
constantes y condiciones públicas `AccountStatus`, `TableStatus`,
`activeTable`, `accountBlocksTable` e `isQrToken` sin alterar sus archivos.

1. Valida el formato QR y busca la mesa con relaciones activas. Selecciona
   únicamente ID, estado de mesa y el ID de restaurante a través de sucursal.
2. Exige mesa OCCUPIED y recupera como máximo dos cuentas bloqueantes, sin
   ocultar estados desconocidos ni cuentas eliminadas inconsistentes. Debe
   existir exactamente una, ACTIVE, con `tac_mdel=0`, fecha de apertura válida
   y no futura, y `tac_closed_at=null`.
3. Deriva internamente el restaurante y ejecuta la consulta acotada de
   categoría o producto con las relaciones activas, en la misma transacción.

No se utiliza `TableAccountService` ni sus métodos privados en producción
desde el menú. La definición de acceso al menú se mantiene en etapa 10;
la etapa 9 sigue siendo responsable de la apertura, cierre, anulación,
transición a CxC y alertas. El test de compatibilidad compara el método
público de cuenta vigente y las rutas de menú, incluyendo el caso CxC que
es vigente en etapa 9 pero no autoriza el menú. Una cuenta histórica terminal
y cerrada no impide el acceso si existe una única cuenta ACTIVE válida.
Si en etapas futuras cambian las reglas de cuenta, las pruebas permitirán
detectar divergencias de acceso para revisar mediante el procedimiento acordado.

La apertura/reutilización al escanear QR se coordinará desde el frontend en
etapa 15 con los endpoints existentes. Ningún GET de menú abre cuentas,
modifica mesas, altera fechas, reinicia alertas, registra pedidos o escribe
datos. No se devuelven token, identificadores de mesa, sucursal, cuenta o
restaurante, marcadores de baja, pedidos ni adicionales.

## 7. Integridad y transacciones

Los auxiliares de etapa 10 se ubican en `category/internal/` y los DTOs
correspondientes. Se reutiliza `withPrismaErrors` original. Todas las
escrituras usan Serializable. Las operaciones de producto coordinan una
escritura condicionada `cat_mdel=0` sobre la fila de cada categoría activa
afectada para contender con su eliminación lógica. Las transferencias
coordinan origen y destino en orden ascendente de ID. Se verifica la
categoría original del producto al efectuar su modificación. La baja de
categoría se condiciona a ausencia de productos activos. Conflictos
P2034 se traducen a 409, P2002 se maneja con el auxiliar existente.
No se introducen índices ni SQL directo, y se evita la recuperación
indiscriminada de relaciones y consultas N+1.

La existencia de la condición por restaurante no sustituye la futura
autenticación y autorización. Las rutas administrativas requieren esa capa
antes de exposición pública; QR identifica mesa, no persona.

## 8. Verificación y restricciones

`test/catalog.test.cjs` es el único archivo de pruebas nuevo. Usa HTTP en
memoria y Prisma simulado, incluyendo el módulo original de cuentas como
dependencia independiente del ambiente de pruebas para comprobar compatibilidad
con los contratos previos. Los borradores de transacción y la cola del mock
simulan conflictos y rollback, sin ejecutar escrituras reales en PostgreSQL.
Se comprobaron los 26 resultados previos antes de implementar y se ejecutan
de nuevo en la verificación final. La integridad de los archivos protegidos
versionados se verifica mediante la referencia Git inicial y los hashes del
paquete de revisión de etapa 9; el informe detalla el alcance de la comparación.

No se modifica `.env` (existente al inicio), Prisma, dependencias, módulos
previos, configuraciones, archivos comunes ni frontend. No se realizan
migraciones, `db push`, `db pull` ni consultas contra la base configurada.
Las pruebas simuladas no certifican los CHECK, índices, colación, planes de
consulta, tiempos de respuesta ni concurrencia de PostgreSQL real. Quedan
pendientes pruebas de integración en entorno de ensayo y controles de
seguridad para producción. La etapa 11 queda fuera del alcance.
