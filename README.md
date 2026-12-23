# ARAMOL_ORDER_FLOW

Base de la API con NestJS, TypeScript y npm.

## Requisitos

- Node.js y npm.

## Instalación

```sh
npm ci
```

Para personalizar el entorno, copia `.env.example` a `.env` y ajusta los valores. El archivo `.env` es local y está excluido de Git.

## Ejecución

```sh
npm run start:dev
```

Para compilar y ejecutar la versión compilada

```sh
npm run build
npm run start:prod
```

La aplicación escucha en el puerto definido por `PORT`, con valor predeterminado 3000.

## Prisma y PostgreSQL

En `.env`, sustituye los valores de ejemplo de `DATABASE_URL` por los datos de tu instancia PostgreSQL. Si la contraseña contiene caracteres especiales, codifícalos para su uso en una URL. Mantén `.env` solo en tu equipo.

La configuración inicial está en `prisma.config.ts` y `prisma/schema.prisma`. El esquema aún no contiene modelos. La generación del cliente y la integración con los modelos existentes quedan pendientes de la introspección.
