# Administración y alta de socios

La administración se abre desde una opción de la navegación de socios, visible únicamente para administradores activos. La pantalla y las API mantienen sus controles de autorización. Las direcciones antiguas `/administracio` y `/administracio/adhesions` conducen a `/socis?section=administration`, conservando el idioma. El acceso antiguo `section=members` también redirige a esa sección.

El resumen utiliza el censo unificado y conteos completos, sin depender de los ocho registros de muestra. La migración recupera las cuentas existentes y enlaza su perfil con el socio. Los cambios de estado se sincronizan con el acceso web; un socio histórico solo puede recuperar acceso tras verificar su correo. Las cuentas de administrador quedan protegidas frente a desactivaciones desde el censo.

**Socios** permite buscar y filtrar por estado, documentos y cuotas. Cada ficha reúne datos personales, documentos privados del alta y adjuntos manuales (PDF/JPG/PNG, hasta 3 MB), cuotas e invitación. Documentos y Cuotas dejan de ser secciones independientes. El importe pendiente distingue una cuota cobrada de un mandato SEPA recibido: aprobar un mandato no registra un cobro.

## Bajas y conservación de justificantes

En **Administración → Socios → ficha → Gestionar la baja** se puede eliminar un registro de prueba o tramitar una baja con conservación. Para una baja real, registra la fecha en el libro de socios del club. El portal gestiona el acceso y el censo operativo.

El Código civil de Cataluña exige llevar el registro de socios y la contabilidad que corresponda a la entidad. Conserva los apuntes y justificantes que acrediten operaciones reales. Para los mandatos SEPA utilizados, comprueba con el banco el plazo aplicable y si el original debe seguir disponible. Valida los plazos fiscales y mercantiles con la asesoría según el documento y la actividad del club. [Código civil de Cataluña, arts. 313-2 y 313-3](https://www.boe.es/buscar/act.php?id=BOE-A-2008-9293#a3133) · [Ley General Tributaria, arts. 66–70](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186#a66) · [Código de Comercio, art. 30](https://www.boe.es/buscar/act.php?id=BOE-A-1885-6627#a30)

**Baja con conservación** requiere indicar el motivo y la fecha, y seleccionar los justificantes o apuntes imprescindibles. La operación retira la ficha y el acceso web. El archivo guarda una referencia interna, el motivo, la fecha y los elementos seleccionados. Los apuntes se limitan al identificador, el importe, el vencimiento, el estado y la temporada. Los adjuntos se conservan íntegros y quedan bloqueados para las cuentas del portal, incluidas las de administración. **Eliminación sin conservación** elimina también los documentos y cuotas de la ficha.

La persona responsable del club debe limitar el acceso de proyecto a quienes estén autorizados a gestionar el archivo. Para una revisión autorizada, la tabla `private.member_retention` contiene las referencias de los objetos privados de Storage. El plazo se revisa manualmente. Esta consulta muestra solo los identificadores de los expedientes que ya han pasado su fecha de conservación:

```sql
select r.member_id, r.basis, r.retain_until
from private.member_retention r
where r.retain_until < (now() at time zone 'Europe/Madrid')::date
  and not exists (select 1 from public.club_members m where m.id = r.member_id)
order by r.retain_until;
```

Si procede el expurgo, la persona autorizada elimina primero los objetos por la API o el panel de Storage y después su entrada de la tabla. Si queda una obligación de conservación o una reclamación abierta, documenta la revisión y actualiza la fecha. Los respaldos y copias externas siguen su propio calendario de supresión.

**Nuevo socio** permite guardar una invitación pendiente o incorporar un socio existente. La importación CSV incluye plantilla, vista previa y confirmación; admite hasta 500 filas con correo o referencia histórica, conserva campos vacíos y evita duplicados. No envía correos automáticamente. La exportación respeta los filtros y pagina para superar el límite de respuesta de la API.

El SMTP sigue pendiente. El envío queda desactivado por defecto: configurar SMTP en Supabase y después establecer `MEMBER_INVITATIONS_ENABLED=true` en el entorno del servidor para habilitarlo. No hacen falta claves de servicio. El enlace de correo verifica la cuenta y lleva a completar nombre, teléfono y contraseña; los datos históricos se recuperan por correo verificado. Los errores conservan el socio y no se anuncian como envío realizado.

## Alta y seguimiento

El formulario conserva las cuotas, temporada, banco, IBAN y enlace al documento configurados por el club. Permite elegir categoría y forma de pago; requiere formulario firmado y, para transferencias, justificante. Para SEPA el justificante adicional es opcional, como en el proceso anterior.

Después del envío se muestra una pantalla específica con referencia de solicitud, fecha, modalidad, cuota registrada y documentos recibidos. El importe mostrado procede de la solicitud guardada, aunque cambien las cuotas posteriormente. Los documentos se abren mediante las URL temporales de la API privada existente.

El seguimiento distingue recepción de documentos de validación del pago: una subida de archivos no acredita un cobro. Los pasos siguientes son revisión, activación como socio y habilitación de reservas. No se promete un plazo fijo de aprobación ni se asigna un número de socio desde la interfaz.

Las referencias visuales se adaptan al funcionamiento real: no hay QR, carnet, apertura ni encendido automático. Los focos se pagan aparte por uso y se gestionan en el club. La aplicación no habilita reservas iniciadas por no socios; se conserva la posibilidad existente de incluir invitados en un partido reservado por un socio activo.

## Verificación

`npm run test:membership-ui` ejecuta Chromium a 1440 y 390 px con API simuladas. Comprueba visibilidad del menú, alta por transferencia y SEPA, resumen, documentos, correcciones, aprobación, edición y búsqueda del censo, activación/desactivación web e idiomas CA/ES/EN. Guarda capturas en `artifacts/membership-design/` y elimina la ruta temporal al terminar.

La migracion `20261102155717_unify_member_register.sql` enlaza perfiles y socios, sincroniza estados, incorpora documentos por socio y cuotas por temporada. `npm run test:member-register` verifica recuperacion, duplicados, permisos, importacion y activacion tras verificar correo en una base aislada. Las pruebas visuales usan API simuladas y no crean cuentas ni envian correos reales.

### Invitacions als socis existents

Amb SMTP disponible, configura a Supabase Auth la plantilla Magic Link de
`supabase/templates/member-magic-link.html` amb el títol «Club Tennis Agramunt · Accés al nou web».
Mantén el Site URL a l’origen de producció i permet aquest mateix origen a les
redireccions d’Auth. Activa `MEMBER_INVITATIONS_ENABLED=true` a Vercel després de
verificar el recorregut amb una adreça de prova. Amb l’enviament desactivat es
poden donar d’alta els socis existents i preparar les seves fitxes.
