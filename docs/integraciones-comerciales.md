# Integraciones comerciales de SICA

El modo compartido lee `SICA_INTEGRATIONS_JSON` del entorno del servidor. Las claves del JSON son los identificadores de empresa que usa SICA. Configurá solo los canales y tiendas que correspondan a cada empresa.

```json
{
  "sica": {
    "statements": {
      "email": {"token": "TOKEN_RESEND", "from": "SICA <cuentas@example.com>"},
      "whatsapp": {
        "token": "TOKEN_META",
        "phoneNumberId": "ID_NUMERICO",
        "apiVersion": "v24.0",
        "template": "estado_de_cuenta_sica",
        "invoiceTemplate": "comprobante_sica",
        "language": "es_AR"
      }
    },
    "marketplace": {
      "pollMinutes": 5,
      "mercadoLibre": {
        "account": "ID_VENDEDOR",
        "clientId": "ID_APP",
        "clientSecret": "SECRETO_APP",
        "refreshToken": "REFRESH_TOKEN_INICIAL",
        "branchId": "central",
        "depositId": "principal",
        "customerId": "ID_CLIENTE_SICA",
        "ordersSince": "2026-12-10",
        "publishPrices": true,
        "publishStock": true,
        "priceMode": "standard"
      },
      "tiendanube": {
        "account": "ID_TIENDA",
        "accessToken": "TOKEN_APP",
        "userAgent": "SICA Integración (soporte@example.com)",
        "branchId": "central",
        "depositId": "principal",
        "customerId": "ID_CLIENTE_SICA",
        "ordersSince": "2026-12-10",
        "publishPrices": true,
        "publishStock": true
      }
    }
  }
}
```

Los valores del ejemplo son ilustrativos. Guardá las credenciales como secretos de Render o Supabase. Usá la versión de Graph habilitada para tu aplicación de Meta.

## Estados de cuenta

- Resend necesita un remitente habilitado. SICA genera el XLSX en el servidor y lo adjunta al email registrado para el cliente.
- Para mensajes iniciados por la empresa en WhatsApp, configurá una plantilla de utilidad aprobada con texto fijo y un único botón URL dinámico en la posición 0. El botón debe terminar en `/api/company/<empresa>/statement-files/{{1}}`. Incluí el prefijo completo de la Edge Function si ése es el backend. Por ejemplo, para el JSON de arriba, usá `https://sica.example.com/api/company/sica/statement-files/{{1}}`.
- El botón de WhatsApp abre el XLSX exacto que generó SICA al enviar. El enlace vence a los siete días. Cuando se configura WhatsApp sin plantilla, SICA envía el XLSX como documento dentro de la ventana de atención habilitada por WhatsApp. El destinatario tiene que estar habilitado para recibir mensajes de la empresa.
- Al reenviar un resultado sin confirmación, verificá primero el historial del proveedor. SICA reutiliza el resultado si se repite el mismo identificador de envío.

[API de email y adjuntos de Resend](https://resend.com/docs/api-reference/emails/send-email) · [Documentos en WhatsApp Cloud API](https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/messages/document/) · [Formatos admitidos en plantillas multimedia](https://help.twilio.com/articles/30691359630107)

## Facturas de venta

- En Ventas, **Enviar por Email** y **Enviar por WhatsApp** adjuntan el PDF al contacto registrado. Compartí la copia interna al guardar o el comprobante fiscal desde **Ver**, una vez autorizado en producción.
- Para enviar automáticamente al guardar, agregá `"autoSendInvoices": true` en `statements` de esa empresa. Abarca facturas de venta y notas de crédito o débito. Usa los canales configurados y los contactos válidos de la ficha del cliente. El adjunto es la copia interna sin validez fiscal. La factura queda registrada si el proveedor rechaza el envío. La pantalla muestra el resultado por canal.
- Si falta configurar un canal, **Abrir Email** o **Abrir WhatsApp** descarga el PDF y abre un borrador para adjuntarlo manualmente.
- Para iniciar conversaciones por WhatsApp, `invoiceTemplate` admite una plantilla de utilidad aprobada con encabezado de documento y texto de cuerpo fijo. Usá un texto que cubra tanto comprobantes fiscales como copias internas. Sin esa plantilla, WhatsApp recibe el PDF como documento dentro de la ventana de atención. [Plantillas de WhatsApp](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm/)

### Guardado de PDF en la computadora

Si abrís SICA en la misma computadora que ejecuta el servidor Node, configurá `SICA_LOCAL_PDF_DIRECTORY` con la ruta absoluta a la carpeta Descargas existente. El servidor debe escuchar en localhost. **Descargar PDF** guarda el archivo en esa carpeta y agrega un número si el nombre ya existe. En un despliegue remoto la descarga usa la carpeta configurada en el navegador. Una página de Ventas ya abierta puede generar copias internas con sus recursos cargados aunque se corte la conexión.

## Mercado Libre y Tiendanube

- En **Integraciones por SKU**, vinculá el producto de SICA con el ID de publicación. Agregá el ID de variante si la publicación tiene varias. El SKU externo permite vincular una publicación que usa un código diferente al interno.
- Configurá una sucursal, un depósito de esa sucursal y el cliente de SICA que recibirá los pedidos del canal. La sincronización consulta publicaciones vinculadas, importa pedidos pagados con un identificador externo único y registra cancelaciones. Un pedido cancelado deja de reservar stock. Si ya existe un remito, SICA conserva el movimiento y lo señala para revisión.
- La pantalla de la tienda indica si hay que corregir la sucursal, el depósito, el cliente o la lista de precios. SICA valida esas referencias por empresa antes de consultar o publicar en la tienda.
- Al activar `publishPrices`, SICA publica el precio base con el IVA que corresponda en la empresa. Podés indicar `priceList` con el ID de una lista de SICA. Para Mercado Libre, `priceMode: "standard"` usa la API de precios estándar para artículos sin variantes. El modo predeterminado actualiza la publicación tradicional. Usá una cuenta y publicaciones de Argentina.
- Al activar `publishStock`, SICA publica las existencias del depósito asignado menos los pedidos pendientes de remitir en esa sucursal. Si la tienda tiene varias ubicaciones, indicá `locationId` con el ID del local en Tiendanube o de la tienda de Mercado Libre. En Mercado Libre el stock de Full se administra en la plataforma. SICA difiere la publicación de stock mientras falten pedidos por importar del mismo depósito.
- Mercado Libre admite OAuth renovable con `clientId`, `clientSecret` y `refreshToken`, o un `accessToken` de prueba. Los tokens renovados se cifran con la clave de la empresa en el servidor. Al restaurar una copia lógica en otra instalación, volvé a autorizar la aplicación si hace falta.
- `ordersSince` fija desde cuándo se consultan actualizaciones de pedidos. SICA recorre el historial pendiente y después consulta las novedades con un solapamiento de diez minutos. Los pedidos sin vínculo informan qué publicación hay que corregir.
- El servidor Node ejecuta la sincronización según `pollMinutes`. El Administrador General puede iniciarla desde Integraciones por SKU. Para usar solo el inicio manual, agregá `"automatic": false` en `marketplace`.
- En Edge, ejecutá la migración de PostgreSQL con el procedimiento existente de `supabase:prepare` antes de habilitar estos servicios. Para el inicio periódico en Edge, llamá al `POST /api/marketplace/cron` de la función desde el programador del backend usando `Authorization: Bearer <SICA_MARKETPLACE_CRON_SECRET>`. El servidor aplica el intervalo configurado por empresa.

[Órdenes de Mercado Libre](https://developers.mercadolibre.com.ar/es_ar/gestiona-ventas) · [Precios estándar y canales](https://developers.mercadolivre.com.br/devcenter/api-de-precos) · [Stock multiorigen](https://developers.mercadolibre.com.mx/es_ar/stock-multiwarehouse) · [API de productos de Tiendanube](https://tiendanube.dev/docs-api/resources/2025-03/product) · [API de pedidos de Tiendanube](https://tiendanube.dev/docs-api/resources/2025-03/order)
