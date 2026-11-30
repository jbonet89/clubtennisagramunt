# Tarifas de socio y permisos de reserva

La temporada se determina por el año natural de la fecha de juego, en la zona horaria de Agramunt. Un partido en enero reservado en diciembre requiere una tarifa válida para el año de enero.

| Modalidad | Permisos de pista |
| --- | --- |
| Kids | Debe figurar un socio adulto con una tarifa Adult o Veterano vigente. Puede jugar o quedar inscrito aparte como acompañante. Su presencia se verifica en la pista. |
| Junior | La junta comprueba el consentimiento escrito de padre, madre o tutor antes de aprobar el alta. El consentimiento queda registrado con la cuota de esa temporada. |
| Adult y Veterano | Reservas y participación con la tarifa vigente, sujetas a horarios y disponibilidad. |
| Soci simpatitzant | Cuatro partidos por año natural en cualquier momento. Cada partido consume una unidad si el socio lo reserva o si otro socio lo añade como jugador. Una cancelación antes del inicio devuelve la unidad. |
| Amic del CTA | Puede acceder a su cuenta. La modalidad bloquea la creación de reservas y el alta como jugador identificado. |

## Gestión anual

La solicitud de alta conserva la modalidad, la fecha de nacimiento declarada, el importe y la temporada. La ficha de socio contiene la última modalidad y temporada gestionadas. La cuota anual conserva el tipo de tarifa de su propio ejercicio, aunque se renueve la ficha para otro año.

Para registrar una renovación desde administración, indica en la ficha la modalidad y el año de cuatro cifras. Crea o actualiza la cuota de ese mismo año y márcala como pagada una vez confirmado el cobro. Para Junior, marca el consentimiento escrito en la cuota tras comprobarlo. Si el cobro está pendiente o devuelto, el permiso de reservas queda suspendido para ese ejercicio. Una solicitud aprobada de importe cero habilita la tarifa aunque carezca de un cobro asociado.

Las cuentas activas que carecían de tarifa anual completa al migrar conservan acceso provisional para partidos hasta el 31 de diciembre de 2026. A partir del 1 de enero de 2027 necesitan la cuota de la nueva temporada. Las reservas existentes y el acceso al historial se conservan.

## Comprobaciones al reservar

- La base de datos verifica la tarifa de quien reserva, de cada socio añadido y del acompañante identificado si corresponde. Se retira la ruta antigua que aceptaba toda la lista como texto.
- El cupo se guarda en la misma transacción de la reserva. Cada simpatizante tiene cuatro posiciones por año. La restricción de unicidad impide que dos reservas simultáneas consuman la última plaza disponible.
- Los invitados siguen introduciéndose por nombre. Si coincide con un socio activo, se pide seleccionarlo mediante el buscador. El club sigue verificando la identidad y la presencia de invitados en la pista.
- El área de socios muestra la temporada y la modalidad, y explica cuándo falta validar el acceso o se ha agotado el cupo. Los demás jugadores reciben un aviso general si un participante no cumple las condiciones.
