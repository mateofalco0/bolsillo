# Bolsillo

App web de finanzas personales en español. Funciona en el navegador y se puede desplegar como sitio estático en Vercel.

## Instalar en el celular

Bolsillo es una PWA: después de abrirla una vez, guarda la interfaz para usarla sin conexión. En iPhone, abrir la URL publicada en Safari y elegir **Compartir → Agregar a pantalla de inicio**. En Android, usar **Instalar app** desde el menú del navegador cuando esté disponible. La instalación desde otro dispositivo requiere HTTPS, por ejemplo la URL de Vercel; `localhost` solo cuenta como origen seguro en el dispositivo donde se abre.

## Levantar con Docker

Desde este directorio:

```bash
docker compose up -d
```

Abrir **http://localhost:3000**. Sin configurar Supabase solo está disponible **Explorar demo local**; esa demo no guarda datos. Para usar una cuenta real, seguir la sección siguiente y reconstruir la imagen:

```bash
docker compose up -d --build
```

Vite incluye estas variables durante el build, por lo que cambiar `.env` o el código requiere reconstruir. Para detenerlo: `docker compose down`. Si el puerto 3000 está ocupado, agregar `PORT=3001` al archivo `.env` y abrir `http://localhost:3001`.

## Configurar Supabase para usar tu cuenta

1. En [Supabase](https://supabase.com/dashboard), crear un proyecto nuevo y esperar a que termine la preparación.
2. En el proyecto, abrir **Connect** y copiar **Project URL** y **Publishable key** (`sb_publishable_...`). No copiar la clave secreta.
3. En **SQL Editor → New query**, pegar el contenido completo de [`supabase/schema.sql`](supabase/schema.sql) y ejecutar **Run**. Esto crea la caja cifrada y permite que cada usuario acceda solo a su fila.
4. En **Authentication → URL Configuration**, poner `http://localhost:3000` como **Site URL** mientras probás con Docker y agregar `http://localhost:3000/**` a **Redirect URLs**. Cuando publiques en Vercel, poner la URL de producción como Site URL y agregar `https://TU_DOMINIO/**` a Redirect URLs; mantener `localhost` para desarrollo. El enlace de recuperación vuelve a `/?recovery=1` en el mismo dominio desde donde se solicitó.
5. Crear un archivo `.env` en la raíz del proyecto:

   ```env
   VITE_SUPABASE_URL=https://TU_PROYECTO.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_TU_CLAVE
   ```

6. Ejecutar `docker compose up -d --build`, abrir `http://localhost:3000`, elegir **Crear cuenta**, confirmar el correo y después iniciar sesión.

El correo incluido de Supabase solo envía confirmaciones y enlaces de recuperación a miembros de la organización. Para probar con otro correo, configurá **Authentication → SMTP** con un proveedor propio. Desactivar temporalmente **Confirm Email** en **Authentication → Sign In / Providers → Email** también permite probar el registro, pero volvé a activarlo antes de publicar la app para otras personas.

En la pantalla de acceso, **¿Olvidaste tu contraseña?** envía un enlace por correo. Al abrirlo, se puede crear una contraseña nueva para la cuenta. La caja de datos sigue cifrada con la contraseña anterior. La app permite volver a cifrarla si recordás esa contraseña, restaurar un respaldo JSON descargado previamente o, con confirmación explícita, crear una caja vacía. Sin la contraseña anterior ni un respaldo, los datos cifrados no se pueden recuperar. Nunca se sobrescribe la caja antigua automáticamente durante el restablecimiento.

## Funciones

- Presupuestos independientes en UYU, USD y EUR, fijos o basados en los ingresos de cada moneda; saldo disponible y gasto diario sugerido por moneda.
- Gastos, ingresos, ahorro neto e inversiones separados por moneda; categorías, estadísticas, cierre mensual y vista Global con acumulado anual y mes actual. Para una caja de ahorro importada, el ahorro neto suma depósitos y resta retiros.
- Importación de CSV, XLS, XLSX, OFX y PDF con texto seleccionable. Se elige la moneda de la cuenta como respaldo, se corrigen moneda y categoría por fila en la vista previa, se confirma la importación y se abre automáticamente el mes correspondiente. Los movimientos existentes pueden editarse.
- Atajo de iPhone para abrir un gasto precargado tras una transacción de Wallet. La guía está en **Importar**.
- Metas, wishlist, gastos fijos, cuotas, gastos compartidos y recordatorios de pago con fecha de inicio y vencimiento.
- Consultas locales en castellano sobre los datos del mes. Es un asistente de respuestas guiadas, sin IA externa.
- Cuenta con correo y contraseña mediante Supabase, cifrado de datos en el navegador, acceso a la copia local sin conexión tras el primer inicio y sincronización al volver la conexión. PIN opcional para bloquear la pantalla abierta.

## Desarrollo

```bash
npm install
cp .env.example .env.local
npm run dev
```

Para desarrollo sin Docker, usar `.env.local` con las mismas dos variables de la sección anterior.

## Vercel

Importar este directorio en Vercel. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`. Agregar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` como variables de entorno. Nunca usar `sb_secret_...` ni la clave `service_role` en el frontend. [`vercel.json`](vercel.json) habilita las rutas de la app.

La navegación usa rutas como `/configuracion` y `/movimientos`. Vercel y Docker están configurados para servir la app en esas rutas al recargar o abrir un enlace directo.

## Alcance y límites

- El disparador **Transacción** de Atajos existe en iPhone, pero las variables disponibles dependen de iOS, tarjeta y región. Bolsillo abre el formulario; el pago se guarda cuando la persona confirma. Una web no puede leer por sí sola el historial de Apple Pay. FinanceKit requiere una app nativa, autorización de Apple y cuentas elegibles.
- Los archivos PDF escaneados no tienen texto legible y necesitan OCR. Los formatos bancarios varían; la vista previa permite revisar importes y categorías. Para Itaú se recomienda exportar CSV, XLS o XLSX. El detector de duplicados compara identificador OFX si existe y, si no, fecha, comercio, importe y moneda. Dos compras idénticas del mismo día pueden requerir revisión manual.
- Los recordatorios y gastos fijos aparecen **dentro de la app** al abrirla. No se envían notificaciones cuando la app está cerrada.
- La cotización proviene de Frankfurter cuando hay conexión y se muestra como referencia. No se usa para mezclar presupuestos, gastos o ahorros de distintas monedas.
- La categoría **Inversión** registra el importe invertido aparte: no reduce el presupuesto de gastos ni se cuenta como consumo. Se puede asignar al importar o editar un movimiento. La vista Global muestra el total invertido por moneda; no calcula el valor actual ni las ganancias o pérdidas de las inversiones.
- El registro acepta nombre y apellido opcionales. Una cuenta existente puede definirlo en Configuración para cambiar el saludo.
- Los datos sincronizados están cifrados con una clave derivada de la contraseña de la cuenta. Supabase almacena el texto cifrado y aplica RLS por usuario. La contraseña es necesaria para abrir la caja en cada sesión; si se pierde o se cambia sin migrar la caja, los datos no se pueden descifrar. La exportación JSON no está cifrada: guardarla en un lugar privado. El PIN opcional bloquea la pantalla al dejar la app abierta en segundo plano; no reemplaza la contraseña ni el cifrado.
- La demo local sirve para explorar la interfaz. No persiste ni sincroniza los datos.
