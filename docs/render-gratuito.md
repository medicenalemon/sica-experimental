# Backend SICA en Render gratuito

Render gratuito no conserva archivos locales ni permite discos persistentes. Para evitar depender del sistema de archivos, el servidor puede usar el bucket privado `sica-private` de Supabase para recuperar la clave de auditoría original y guardar respaldos.

## Variables del Web Service

Configurar en Render → **Environment**:

```text
SICA_DATABASE_DRIVER=postgres
SICA_DATABASE_URL=<URI de Supabase Connect → Session pooler, puerto 5432>
SICA_DATABASE_SSL_CA_FILE=/etc/secrets/supabase-ca.crt
SICA_STORAGE_PROVIDER=supabase
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=<clave privada del servidor>
SICA_BEARER_SESSIONS=true
SICA_HOST=0.0.0.0
SICA_SECURE_COOKIE=true
SICA_ORIGINS=https://<dominio-produccion-de-vercel>
```

Agregar `supabase-ca.crt` como **Secret File** de Render con la CA descargada desde Supabase. La `SUPABASE_SECRET_KEY` es sólo para el backend y no debe tener prefijo `VITE_` ni cargarse en Vercel.

No configurar `SICA_AUDIT_KEY_FILE` para esta modalidad. Al arrancar, SICA recupera `keys/sica.audit-key` desde el bucket privado. Si el objeto no existe para una empresa existente, el arranque falla; nunca genera una clave sustituta. Los respaldos se guardan en el mismo bucket y el respaldo diario se intenta tras la primera operación exitosa de cada día UTC.

## Frontend Vercel

Configurar en el proyecto Vercel:

```text
VITE_SICA_API_URL=https://<servicio>.onrender.com
```

Dejar `VITE_SICA_EDGE_REGION` sin definir. En Render, `SICA_ORIGINS` debe contener el dominio HTTPS exacto de Vercel, sin ruta ni barra final. La app debe publicarse con `npm run build:shared` y salida `dist`.

Render gratuito puede suspender el servicio cuando queda inactivo; la primera solicitud posterior puede tardar mientras vuelve a arrancar. PostgreSQL y Storage permanecen en Supabase.
