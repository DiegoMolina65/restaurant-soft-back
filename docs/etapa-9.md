# ARAMOL_ORDER_FLOW — Etapa 9: cuentas de mesa

## Alcance y flujo funcional

El cliente escanea el QR y la resolución existente de etapa 8 identifica la
mesa, sucursal y restaurante, sin escribir datos. Si la mesa está disponible,
una solicitud explícita de apertura crea una cuenta activa con subtotal y total
iguales a cero y fecha de apertura del servidor; cambia simultáneamente la
mesa a ocupada. Escaneos posteriores pueden consultar la cuenta vigente sin
crear nuevas cuentas. No se crean pedidos, pagos ni movimientos contables.

| `tac_status` | Significado | Mesa durante el estado |
|---|---|---|
| 1 | ACTIVE | 2 — OCCUPIED |
| 2 | ACCOUNTS_RECEIVABLE (CxC) | 2 — OCCUPIED |
| 3 | CLOSED | 1 — AVAILABLE, al liberar correctamente |
| 4 | CANCELLED | 1 — AVAILABLE, al liberar correctamente |

| Origen | Destino | Condición |
|---|---|---|
| 1 | 2 | Cuenta vigente, mesa ocupada, sin inconsistencias; no representa pago. |
| 2 | 3 | Cierre administrativo de cuenta vigente; no representa cobro. |
| 1 | 3 | Sin ningún pedido asociado y subtotal y total exactamente cero. |
| 1 | 4 | Sin ningún pedido asociado y subtotal y total exactamente cero. |

Los estados 3 y 4 son terminales: no se reabren, no se borran y conservan
la fecha de apertura, importes e historial. Una visita posterior abre una
cuenta nueva. Los pedidos eliminados lógicamente también bloquean el cierre
o anulación directa desde ACTIVE. Las cuentas en CxC no reciben pedidos;
la futura etapa de pedidos debe aplicar esta regla igualmente en SQL.

## Contrato HTTP

| Método | Ruta | Respuesta correcta |
|---|---|---|
| POST | `/tables/qr/:token/accounts` | 201, contexto público mínimo |
| GET | `/tables/qr/:token/accounts/current` | 200, contexto público mínimo |
| GET | `/tables/:tableId/accounts` | 200, historial paginado |
| GET | `/table-accounts/:id` | 200, cuenta administrativa |
| PATCH | `/table-accounts/:id/receivable` | 200, cuenta en CxC |
| PATCH | `/table-accounts/:id/close` | 200, cuenta cerrada |
| PATCH | `/table-accounts/:id/cancel` | 200, cuenta anulada |
| GET | `/branches/:branchId/table-account-alerts` | 200, alertas paginadas |

Las dos rutas públicas de cuentas devuelven exclusivamente:

```json
{"exists":true,"status":"ACTIVE","canReceiveOrders":true}
```

Para CxC, `status` es `ACCOUNTS_RECEIVABLE` y `canReceiveOrders` es `false`.
No se devuelven identificadores internos, importes, fechas, historial ni QR.
La apertura y la consulta vigente llevan `Cache-Control: no-store`.
No hay cuenta vigente: 404, salvo estado inconsistente de mesa ocupada (409).
Los POST/PATCH no aceptan campos en el cuerpo (ausente o `{}`).

La proyección administrativa de cuentas incluye `tac_id`, `dta_id`,
`tac_status`, `tac_subtotal`, `tac_total`, `tac_opened_at`, `tac_closed_at`.
Los importes Decimal se serializan como cadenas, sin conversiones flotantes.
No se exponen datos de relaciones completas ni el marcador de borrado.

Historial: `page=1` (máx. 1000000), `limit=20` (máx. 100), `sortOrder=asc|desc`,
`sortBy=tac_id|tac_opened_at|tac_closed_at|tac_status` (por defecto `tac_id`),
`tac_status=1|2|3|4` opcional. Desempate estable por ID ascendente.
Listas: `{data,meta:{page,limit,total,totalPages}}`. IDs enteros positivos
hasta 2147483647. Validación global y DTOs impiden parámetros no declarados.

Código 400: datos no válidos; 404: QR o recurso inexistente/inactivo;
409: disponibilidad, estado inconsistente, transición inválida o conflicto
concurrente. Errores inesperados se mantienen como 500 sin detalles Prisma
en la respuesta. Los seis endpoints administrativos requieren controles de
autenticación, roles y alcance por restaurante/sucursal antes de exposición
pública; dichos controles no forman parte de esta etapa.

## Revisión híbrida de cuentas sin pedidos

La configuración de aplicación admite `TABLE_ACCOUNT_REVIEW_MINUTES` (30)
y `TABLE_ACCOUNT_ALERT_ADVANCE_MINUTES` (10). No se ha modificado `.env`.
Se validan valores enteros positivos y un aviso anterior al plazo total.
La consulta de alertas no cambia ninguna fila, no ejecuta temporizadores
en memoria, tareas programadas, envío push, ni cierre automático.

| Tiempo desde apertura | Acción |
|---|---|
| Menos de 20 min | No se genera alerta. |
| Desde 20 hasta antes de 30 min | PREVENTIVE_REVIEW: verificar si hay clientes. |
| Desde 30 min | PRIORITY_REVIEW: requiere revisión manual. |

En los dos casos se mantiene ACTIVE y OCCUPIED. La decisión corresponde al
encargado: puede esperar si todavía hay clientes sin realizar el pedido.
Si confirma que no hubo consumo y no hay pedidos, puede cerrar o anular
manualmente según corresponda. El primer pedido elimina la elegibilidad
para alerta de revisión por inactividad inicial. No existe un plazo fatal.

La ruta devuelve sólo cuentas ACTIVE de la sucursal y relaciones activas,
mesa OCCUPIED, sin pedidos (incluidos históricos), sin saldo, fecha de
apertura alcanzando el umbral, sin fecha de cierre y sin otros bloqueantes.
Se excluyen duplicidades antes de paginar; no se filtran resultados ya
paginados. `page`, `limit`, `sortOrder` se validan; el orden principal es
fecha de apertura, con desempate por ID. `Cache-Control: no-store`.

Campos de alerta: `alertKey`, `accountId`, `tableId`, `tableNumber`,
`openedAt`, `elapsedMinutes` (entero truncado), `reviewMinutes`, `alertType`,
`alertStartsAt`, `requiresManualReview` (true). La clave permanece estable
por cuenta y tipo; cambia cuando el nivel pasa de preventivo a prioritario.
El futuro panel podrá consultar periódicamente esta ruta y deduplicar
visualizaciones con la clave. La notificación visual, confirmación,
asignación a un empleado específico y persistencia de acuses no se implementan.

## Integridad y preparación para producción

- `table-account-rules.ts` centraliza estados, relaciones activas y formato QR.
  Los estados desconocidos/no terminales o ausencia de fecha de cierre
  bloquean reutilización, incluso si la cuenta fue eliminada lógicamente.
- `TableAccountService` usa transacciones `Serializable` para escrituras,
  actualización condicionada de la misma fila de mesa antes de crear o
  cambiar cuenta y rollback de ambas escrituras ante error. Los conflictos
  P2034 regresan 409. Se conservan las relaciones y nunca se borran cuentas.
- Lecturas múltiples usan una instantánea `RepeatableRead`: historia y
  alertas tienen datos y conteos consistentes, y la cuenta actual no mezcla
  estados de dos instantes. Consultas usan `select`, filtros SQL, límites
  y orden estable; la consulta de alertas agrupa sólo mesas de la sucursal.
- `TableAccountClock` da la hora de servidor y permite pruebas deterministas.
- `DiningTableService` de etapa 8 usa la misma condición de bloqueo para
  resolución QR, cambios de estado y eliminación, sin alterar sus siete rutas
  ni el contrato de minimización del token. Solo creación de mesa lo devuelve.
- No se cambió `schema.prisma`, PostgreSQL, `.env`, dependencias ni frontend.
  No se ejecutaron migraciones, `db push`, `db pull` ni operaciones de DB.

## Verificación y pendientes

`npm run build`: código 0. `npm test`: código 0, 26 aprobadas, 0 fallidas,
0 omitidas. Se conservan las 16 pruebas previas y se añaden 10 resultados
de prueba (suite de etapa 9, ocho subpruebas y validación de configuración).
Se ejercitan rutas Nest/Express en memoria, DTO, proyecciones, restricciones,
concurrencia y rollback simulados, umbrales exactos y ausencia de escrituras
al consultar alertas. Los mocks no prueban la serialización real de PostgreSQL.

No hay URL de PostgreSQL disponible en el entorno de ejecución. Antes de
desplegar es necesario verificar CHECK, índices, datos existentes y planes
de consultas reales, ejecutar pruebas de concurrencia/rollback en una base
de ensayo y validar permisos administrativos y medidas contra abuso de QR.
La agrupación de cuentas bloqueantes y los índices para relaciones/estados
y fechas deben evaluarse con volumen real. No se añade ni altera ningún
índice en esta etapa. Tampoco se certifica la seguridad de exposición pública
sin la capa de autorización prevista en el roadmap.
