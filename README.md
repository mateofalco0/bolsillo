# Finanzas

Web adaptable al celular para registrar gastos, ingresos, ahorros e inversiones en UYU, USD y EUR. La interfaz se publica en Vercel; las funciones `/api/finanzas` hacen el acceso a Supabase del lado del servidor.

## Levantar con Docker

1. Crear `.env` a partir de `.env.example` y completar la URL y la clave **publishable** de Supabase. Si ya tenías un `.env` anterior, renombrar las variables quitando el prefijo `VITE_`.
2. Ejecutar `docker compose up -d --build` y abrir `http://localhost:3000`.

Docker levanta la web y un servicio API sin puerto público. Si cambiás `.env`, reiniciá con `docker compose up -d --force-recreate`; si cambiás el código, reconstruí con `--build`.

## Configurar Supabase

1. En [Supabase](https://supabase.com/dashboard), crear un proyecto.
2. En **Connect**, copiar **Project URL** y **Publishable key** (`sb_publishable_...`). La clave publishable se guarda en el servidor de Finanzas. No usar `sb_secret_...` ni `service_role`.
3. En **SQL Editor → New query**, ejecutar [`supabase/schema.sql`](supabase/schema.sql). La tabla `vaults` guarda solo texto cifrado y tiene RLS por usuario.
4. En **Authentication → URL Configuration**, poner la URL de producción como **Site URL** y agregar esa URL y su ruta de recuperación a **Redirect URLs**. Para desarrollo, agregar `http://localhost:3000/**`. La recuperación vuelve a `/?recovery=1`.
5. Configurar SMTP propio si Supabase no envía confirmaciones o recuperaciones a tus usuarios.

`.env` local:

```env
SUPABASE_URL=https://TU_PROYECTO.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_TU_CLAVE
```

## Publicar en Vercel

1. Importar el repositorio en Vercel con **Framework Preset: Vite**, **Build Command: `npm run build`**, **Output Directory: `dist`**.
2. En **Settings → Environment Variables**, agregar `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` para **Production** como variables de tipo **Secret**. No usar el prefijo `VITE_`: esas variables se incluirían en el JavaScript del navegador.
3. Desplegar o volver a desplegar. Las funciones de Vercel usan las variables solo en el servidor. Borrar las variables antiguas `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_SUPABASE_ANON_KEY` del proyecto Vercel.
4. En Supabase, actualizar **Site URL** y **Redirect URLs** con el dominio publicado. Si el sitio ya estaba publicado, abrirlo de nuevo después del despliegue para que la versión nueva retire el service worker anterior.

La sesión se guarda en una cookie HttpOnly, Secure en HTTPS y SameSite=Strict; la URL y la clave de Supabase no van en el bundle. Los enlaces de confirmación y recuperación traen tokens transitorios en la URL; la web los entrega a la función y los borra de la barra. La contraseña pasa por la función para autenticar, y el cifrado de la caja ocurre en el navegador antes de sincronizar. Por eso la función podría conocer la contraseña durante el inicio de sesión: el cifrado no debe describirse como inaccesible para quien opera el servidor.

## Desarrollo sin Docker

```bash
npm install
npm run dev:api
npm run dev
```

Crear `.env` primero. `dev:api` escucha en el puerto 8080 y Vite envía `/api` a ese puerto. Abrir la URL de Vite. Agregarla también a las Redirect URLs de Supabase si se prueban correos de confirmación o recuperación.

## Funciones

- Presupuestos separados en UYU, USD y EUR, con saldo restante y gasto diario sugerido.
- Importación de CSV, XLS, XLSX, OFX y PDF con texto seleccionable. Vista previa para corregir categoría, tipo y moneda. Deduplicación por identificador OFX o huella de fecha, comercio, importe y moneda.
- Movimientos editables. **Inversión** es una categoría de gasto separada del consumo: aparece en Global y no reduce el presupuesto de gastos. En **Movimientos → Inversión** se puede crear directamente; el lápiz permite reclasificar un movimiento ya importado.
- Global muestra acumulado del año y mes actual por moneda, con inversión y ahorro neto por separado.
- Metas, wishlist, cuotas, gastos compartidos, gastos fijos y recordatorios de pago dentro de la web.
- Registro con nombre opcional, recuperación de contraseña y PIN opcional para bloquear la pantalla abierta.
- Asistente local de respuestas guiadas; no usa un modelo de IA externo.

## Límites

- El disparador **Transacción** de Atajos puede abrir la web con un gasto precargado; las variables disponibles dependen de iOS, tarjeta y región. La web no puede leer por sí sola el historial de Apple Pay.
- La caja cifrada depende de la contraseña anterior. Si se restablece, hace falta esa contraseña o un respaldo JSON para recuperar los movimientos. El respaldo JSON descargado no está cifrado.
- La demo es temporal y no sincroniza datos. Los recordatorios aparecen al entrar a la web; no envían notificaciones con la página cerrada.
- La cotización de Frankfurter es informativa. No mezcla presupuestos de distintas monedas. La inversión registrada representa el importe aportado, no su valor actual ni su ganancia.
