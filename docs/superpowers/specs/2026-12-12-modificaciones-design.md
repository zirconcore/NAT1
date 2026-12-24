# Grimorio: plan de modificaciones

Dec 12, 2026 · @Sebastian

## Resumen: orden de aplicación y cómo aprobar

El documento pide 29 cambios. Los ordené en 31 objetivos y 8 fases, de modo que nada se construya dos veces. Separé la seguridad de las imágenes como objetivo propio y agregué dos piezas que varios cambios necesitan: un motor de efectos temporales (lo usan pociones, habilidades y buffos) y una moneda de la mesa (la usan ventas y negocios).

Primero van las piezas que todo lo demás usa y las reglas de la mesa. Después, los turnos y los efectos, porque ítems, habilidades y buffos dependen de ellos. La hoja al estilo del Excel va al final, porque muestra todo lo anterior.

&#91;embedded content: orden de aplicación · 8 fases\]

| # | Objetivo | Fase |
| --- | --- | --- |
| 1 | Buscar escribiendo en las listas de ranura, modificador y habilidad | 1 |
| 2 | Editor de imágenes: mover, recortar, zoom y voltear, en todas las subidas | 1 |
| 3 | Subida segura: solo imágenes válidas, sin archivos corruptos ni dañinos | 1 |
| 4 | Selector de color con nombre, tipo Photoshop | 1 |
| 5 | Panel: clic en la tarjeta abre la hoja; se quita «Ver hoja» | 1 |
| 6 | Abrir y cerrar la mesa entre sesiones | 2 |
| 7 | Varios másteres y ceder el rol | 2 |
| 8 | Editar la configuración y las reglas después de crear la mesa | 2 |
| 9 | Historial de cambios por jugador, con editar y revertir | 2 |
| 10 | Abreviaturas en estadísticas principales y secundarias | 3 |
| 11 | Colores de recursos con nombre: 5 predeterminados y «Nuevo» | 3 |
| 12 | Tabla de modificadores completa en las dos opciones | 3 |
| 13 | Logo propio en las ranuras de equipo | 3 |
| 14 | Negocios fuera de la configuración inicial | 3 |
| 15 | Categorías de ítems, con categorías nuevas del máster | 3 |
| 16 | Estados alterados y moneda de la mesa | 3 |
| 17 | Motor de efectos temporales | 4 |
| 18 | Sistema de turnos con iniciativa d20 y dado virtual justo | 4 |
| 19 | Buffos temporales solo en manos del máster | 4 |
| 20 | Armor class editable por el máster en personajes y NPC | 4 |
| 21 | Formulario de ítem por categoría, sin «Efectos» y con consumibles | 5 |
| 22 | Inventario: solo el máster entrega, buscando en su glosario | 5 |
| 23 | Intercambios entre jugadores: regalo, venta y trueque | 5 |
| 24 | Formulario de habilidad: activa o pasiva, dado, mínimo, efectos y buffos | 6 |
| 25 | Evoluciones de habilidades en árbol | 6 |
| 26 | Buscar o crear una habilidad desde la lista | 6 |
| 27 | Botón «Usar habilidad», contador de 20 con + y −, bono al dado | 6 |
| 28 | Grupos con roles y permisos | 7 |
| 29 | Negocios durante el juego, con cobros realistas | 7 |
| 30 | Pestaña General como el Excel | 8 |
| 31 | Equipamiento como el Excel, con detalle al hacer clic | 8 |

**Estado.** Plan aprobado el 12 de diciembre de 2026, con las decisiones de la última sección ya incorporadas. Ningún dato que ya exista se pierde: cada cambio trae su migración.

## Fase 1 · Piezas compartidas

Son componentes que usan casi todas las fases siguientes. Hacerlos primero evita repetir trabajo en cada formulario.

### 1. Buscar escribiendo en las listas

- **Cómo se verá:** las listas de ranura, modificador y habilidad pasan a ser un campo donde escribes y la lista se filtra al instante. Se manejan con teclado: flechas para moverte y Enter para elegir. Los modificadores muestran nombre y abreviatura, por ejemplo «Fuerza (FUE)».
- **Dónde:** formulario de ítem (ranura, modificadores, habilidades que otorga), entregar ítems y habilidades, y todos los selectores nuevos de las fases 4 a 7.
- **Por dentro:** un solo componente accesible que reemplaza los selectores actuales.

### 2. Editor de imágenes en todas las subidas

- **Cómo se verá:** al elegir una imagen se abre un editor donde la arrastras para acomodarla, haces zoom con un control deslizante o con los botones + y −, y la volteas en horizontal o vertical. Un marco muestra el recorte final y su forma depende del uso: cuadrado para avatar, logos e íconos, y vertical para retratos.
- **Dónde:** avatar, retrato del personaje, foto de NPC, imagen de raza, imagen de ítem y, en las fases siguientes, logos de ranura, íconos de grupo y logos de negocio.
- **Por dentro:** el editor dibuja el resultado en el navegador y sube una imagen nueva y limpia en WebP, con tamaño máximo fijo. Todo funciona igual con mouse, dedo y teclado.

### 3. Subida segura de imágenes

- **Qué se acepta:** solo PNG, JPEG y WebP de hasta 2 MB. Se rechazan SVG, GIF, PDF y cualquier archivo que diga ser imagen sin serlo.
- **En el navegador:** si el archivo no se puede abrir como imagen (corrupto o falso), el editor lo rechaza con un mensaje claro.
- **En el servidor:** hoy ya revisa los primeros bytes del archivo. Además decodificará la imagen completa y la volverá a guardar desde sus píxeles. Así se descarta todo lo que no sea imagen, incluidos datos ocultos o código pegado al archivo. Se sirve siempre con un tipo fijo y sin que el navegador pueda reinterpretarla.

### 4. Selector de color con nombre

- **Cómo se verá:** una paleta con los colores guardados de la mesa y la opción **Nuevo…**. Esa opción abre un selector como el de Photoshop, con un cuadro de saturación y brillo y una barra de tono, más un campo para escribir el código, por ejemplo `#7b4fd6`. Le pones nombre al color y queda guardado para reusarlo.
- **Accesibilidad:** el texto sobre cada color se elige solo, claro u oscuro, para que siempre se lea.
- **Dónde se usa:** colores de recursos (objetivo 11) y colores de tiers de ítems.

### 5. Panel: clic en la tarjeta

- **Cómo se verá:** toda la tarjeta de cada personaje es un enlace a su hoja, y desaparece el enlace «Ver hoja de…». Los botones que la tarjeta tiene dentro siguen funcionando aparte.
- **Accesibilidad:** la tarjeta se puede enfocar con el teclado y se abre con Enter.

## Fase 2 · Gobierno de la mesa

Esta fase va antes que todas las funciones nuevas por dos razones. El candado de mesa cerrada tiene que existir antes que las acciones que debe bloquear, y el historial tiene que registrar todo lo que venga después.

### 6. Abrir y cerrar la mesa

- **Cómo se verá:** en la cabecera de la mesa, los másteres tienen el botón **Cerrar mesa** o **Abrir mesa**. Mientras está cerrada, todos ven el aviso «La mesa está cerrada: solo puedes mirar», y los botones que cambian algo se ven desactivados.
- **Qué bloquea:** gastar recursos, mover o intercambiar objetos, usar habilidades, editar notas y crear o editar personajes. Ver la hoja, el glosario y el historial sigue disponible.
- **Los másteres pueden preparar:** con la mesa cerrada siguen creando y editando NPC, ítems, habilidades, razas, notas y misiones, pero no tocan personajes, inventarios ni recursos.
- **Por dentro:** el bloqueo vive en la base de datos, no solo en la pantalla, así que nadie lo puede saltar. Cada acción revisa si la mesa está abierta. Abrir y cerrar queda en los eventos de la mesa.

### 7. Varios másteres y ceder el rol

- **Cómo se verá:** en **Miembros**, el máster principal ve junto a cada jugador **Hacer máster** y, para los co-másteres, **Quitar como máster**. También tiene **Ceder mi rol de máster principal**, que pide confirmar escribiendo el nombre de la mesa.
- **Reglas:** la mesa siempre tiene al menos un máster. Los co-másteres tienen los mismos poderes de juego: aprobar, entregar, dar XP y manejar turnos. Solo el máster principal nombra o quita másteres y cede la mesa. Al ceder, queda como co-máster y después puede quitarse si prefiere jugar.
- **Por dentro:** la mesa tiene un máster principal, que es el dueño, y los demás másteres quedan como miembros con ese rol. Todas las reglas de permisos pasan de «el máster de la mesa» a «cualquier máster de la mesa».

### 8. Editar la configuración y las reglas

- **Cómo se verá:** la pantalla **Reglas** deja de bloquearse al aprobar el primer personaje. Los másteres la editan con el mismo asistente. Al guardar, si el cambio afecta a personajes, primero aparece un resumen de impacto, por ejemplo: «3 personajes cambian de nivel · se recalculan todas las hojas · 1 ítem se desequipa porque su ranura ya no existe». Solo después se confirma.
- **Cambios sin impacto** (nombres, abreviaturas, colores, logos, tiers, módulos nuevos): se aplican al instante.
- **Cambios con impacto** (tabla de XP o de modificadores, competencia, armor class, quitar una estadística, un recurso o una ranura, cambiar los puntos de creación): el resumen dice qué pasa con cada personaje. Si se quita una estadística o cambian los puntos de creación, los personajes conservan sus puntos y quedan marcados «por ajustar» hasta que el máster los revise.
- **Por dentro:** se quita el candado actual de reglas fijas. Cada guardado queda en el historial con el antes y el después, así que se puede revertir.

### 9. Historial de cambios por jugador

- **Cómo se verá:** una sección nueva, **Historial**, solo para másteres. Muestra una línea por cambio, por ejemplo «Ana · Mordecai gastó 3 de Maná (20 → 17) · hace 5 min» o «Ana movió Poción de vida al baúl». Se filtra por jugador, por tipo de cambio y por fecha.
- **Acciones por cambio:** **Editar** abre el valor y deja corregirlo. **Revertir** deja todo como estaba antes de ese cambio. Si algo cambió después sobre lo mismo, avisa y muestra el conflicto antes de hacer nada.
- **Por dentro:** una tabla de auditoría que llena la base de datos sola cada vez que alguien cambia un personaje, su inventario, habilidades, notas o intercambios, con quién, cuándo, antes y después. Las tablas nuevas de las fases siguientes se suman automáticamente. Editar y revertir también quedan registrados.

## Fase 3 · Asistente de la mesa

Cambios a lo que el máster define al crear o editar la mesa. Las mesas que ya existen reciben valores por defecto y nadie tiene que rehacerlas.

### 10. Abreviaturas en todas las estadísticas

- **Cómo se verá:** cada estadística secundaria (Estamina, Balance, Musculatura…) suma un campo **Abreviatura** de hasta 4 letras, como ya tienen las principales.
- **Dónde se usan:** en las tablas de la hoja, en los modificadores de ítems, en los buffos de habilidades y en pantallas angostas, donde el nombre completo no cabe.
- **Mesas existentes:** se generan solas con las primeras letras (Estamina → EST) y el máster las puede cambiar.

### 11. Colores de recursos con nombre

- **Cómo se verá:** el campo **Color** de cada recurso deja de ofrecer «Vida, Maná, Cordura, Otro». Ahora muestra muestras de color con nombre: **Rojo, Azul, Verde, Amarillo y Morado**, más **Nuevo…**, que abre el selector del objetivo 4. Los colores nuevos quedan guardados en la paleta de la mesa.
- **Mesas existentes:** cada recurso conserva el color que tiene hoy, ya con su nombre.

### 12. Tabla de modificadores completa en las dos opciones

- **Cómo se verá:** debajo de la opción elegida aparece siempre la tabla completa, de 1 a 30 puntos, con el bonificador de cada valor. Con «D&D: (puntos − 10) ÷ 2» la tabla se calcula sola y es de solo lectura. Con «Rangos personalizados» la tabla se actualiza mientras editas los rangos y marca en rojo los valores que ningún rango cubre.

### 13. Logo propio en las ranuras de equipo

- **Cómo se verá:** cada ranura puede usar un ícono de la lista, como hoy, o **Subir logo**. Ese botón abre el editor del objetivo 2 con recorte cuadrado y pasa por la subida segura del objetivo 3. El logo aparece en el Equipamiento de cada hoja.

### 14. Negocios fuera de la configuración inicial

- **Cómo se verá:** el asistente ya no pregunta por «Negocio (ventas con comisión)». Los negocios pasan a una sección propia que se usa durante el juego (objetivo 29).
- **Datos existentes:** las ventas ya registradas se pasan a un negocio a nombre de cada personaje, sin perder nada.

### 15. Categorías de ítems

- **Predeterminadas:** Arma, Armadura, Escudo, Ropa, Accesorio, Poción, Pergamino, Libro, Grimorio, Mapa, Herramienta, Munición, Comida y bebida, Material, Llave, Objeto mágico, Tesoro y Otro.
- **Categorías nuevas:** el máster puede crearlas en **Reglas** o directo desde el formulario de ítem, con **Nueva categoría**.
- **Tipo de formulario:** cada categoría tiene uno de cuatro tipos (equipable, consumible, documento o común), que decide qué campos pide el formulario de ítem (objetivo 21).

### 16. Estados alterados y moneda de la mesa

- **Estados alterados:** una lista de la mesa que usan pociones y habilidades para aplicar o quitar estados. Trae por defecto Envenenado, Aturdido, Cegado, Asustado, Paralizado, Dormido, Sangrando, Quemado, Congelado y Encantado. Cada uno tiene nombre, descripción, color y, si quieres, un daño por turno (por ejemplo, Envenenado: −2 de Vida por turno).
- **Moneda en varias denominaciones:** el máster define las de su mesa, con nombre, abreviatura y equivalencia; por ejemplo, 1 oro = 10 plata = 100 cobre. Cada personaje y NPC tiene un saldo, visible en Inventario y desglosado por denominación, y el máster da o quita dinero como hoy da XP. Al pagar, el cambio se da solo: si pagas 3 plata con 1 oro, te quedan 7 plata. La usan las ventas (objetivo 23) y los negocios (objetivo 29).
- **Por dentro:** el saldo se guarda en la denominación más pequeña, así que nunca hay redondeos.

## Fase 4 · Turnos y efectos temporales

Esta fase crea el motor que harán funcionar las pociones, las habilidades y los buffos. Por eso va antes que ítems y habilidades.

### 17. Motor de efectos temporales

- **Qué es un efecto:** tiene un origen (habilidad, ítem o máster) y un destino (personaje o NPC). Puede subir o bajar una estadística, recuperar o restar un recurso, o aplicar o quitar un estado. La cantidad es fija o sale de un dado, por ejemplo 1d6, y en ese caso la persona escribe lo que sacó. Dura N turnos, hasta el fin del combate o hasta que el máster lo quite.
- **Cómo se verá:** en la hoja aparece una franja **Efectos activos** con etiquetas como «FUE +2 · 2 turnos · por Furia». La columna «Bonificador por buff» de la hoja suma los efectos activos.
- **Por dentro:** una tabla de efectos con sus permisos, avisos en tiempo real y registro en el historial.

### 18. Sistema de turnos

- **Iniciar:** el máster abre **Turnos**, pulsa **Iniciar combate** y elige a los participantes, personajes y NPC.
- **Tiradas:** cada jugador escribe en su pantalla lo que sacó en su d20 o, si no tiene dados, pulsa el dado virtual. Para los NPC, el máster escribe cada valor o pulsa **Tirar d20 para los NPC**, y los valores se llenan solos.
- **Orden:** de mayor a menor. Si hay empate, entre jugadores, entre NPC o mezclado, los empatados tiran otro d20 solo para desempatar, y se repite si vuelven a empatar.
- **Dado justo:** el dado virtual tira en el servidor con un generador criptográfico. Cada cara tiene exactamente 1 de 20 de probabilidad, como un dado real bien hecho, y nadie puede alterar el resultado desde el navegador. Cada tirada virtual queda en los eventos de la mesa.
- **Durante el combate:** solo el máster pulsa **Siguiente turno**. Al pasar el turno se descuentan las duraciones, se quitan los efectos que llegan a 0 y se aplican los efectos por turno, como el veneno. El máster puede sumar o sacar participantes y reordenar. **Terminar** pregunta qué hacer con los efectos que siguen activos.
- **Duración:** los efectos cuentan los turnos del afectado. «FUE +2 por 2 turnos» dura dos turnos de quien lo recibe.

&#91;embedded content: pantalla de Turnos · boceto\]

### 19. Buffos temporales solo del máster

- **Jugadores:** ya no tienen el panel «Buffs y efectos temporales» para editar. Ven sus efectos activos, de dónde vienen y cuántos turnos les quedan, pero no los cambian. Reciben buffos solo al usar una habilidad o un ítem, o cuando la habilidad de otro los alcanza.
- **Máster:** tiene **Aplicar efecto** en cada hoja y en el Panel, con el mismo formulario del motor de efectos.
- **Datos existentes:** los buffos que ya están puestos se convierten en efectos del máster sin duración.

### 20. Armor class editable por el máster

- **Cómo se verá:** en la tabla de Armor class (Bloqueo, Esquivar y las demás), el máster puede cambiar la base de cada personaje o NPC y sumar un **Ajuste del máster**, positivo o negativo, con un motivo. El jugador lo ve como una columna más y el total se recalcula.
- **NPC:** tienen la misma tabla de armor class, con los mismos campos editables.
- **Por dentro:** cada ajuste queda en el historial.

## Fase 5 · Ítems, inventario e intercambios

Con las categorías, la moneda y el motor de efectos listos, los ítems pueden hacer cosas de verdad al usarse.

### 21. Formulario de ítem por categoría

- **Se quita** el campo «Efectos», que era texto libre sin función.
- **Campos comunes:** imagen (con el editor), nombre, categoría (con buscador y **Nueva categoría**), tier, peso, **Valor** (precio de referencia en las monedas de la mesa) y descripción.
- **Campos según el tipo de la categoría:**

| Tipo | Categorías de ejemplo | Campos que suma |
| --- | --- | --- |
| Equipable | Arma, Armadura, Escudo, Ropa, Accesorio | Ranura, modificadores (estadística y valor) y habilidades que otorga, todo con buscador |
| Consumible | Poción, Comida y bebida, Pergamino | Usos (1 por defecto o N cargas) y efectos al usarlo: recuperar o restar un recurso con cantidad fija o con dado (por ejemplo 2d4 + 2), quitar uno o varios estados, aplicar un estado o un buffo por N turnos |
| Documento | Mapa, Libro, Grimorio | Contenido (texto o imagen que el portador puede leer) y, si el máster quiere, habilidades que enseña al leerlo |
| Común | Herramienta, Material, Llave, Tesoro, Munición | Solo los campos comunes |

- **Usar un consumible:** en el Inventario, los consumibles tienen **Usar**. Si un efecto lleva dado, se pide lo que salió. Los efectos se aplican con el motor del objetivo 17, el ítem descuenta un uso y, al agotarse, desaparece. Todo queda en el historial.
- **Conjuntos de equipo:** el máster define un conjunto, como «Set Supervivencia», con sus piezas (overall, botas y guantes) y su bono, por ejemplo +2 CON, +2 RES y +2 SAL. El bono se suma a la hoja cuando todas las piezas están equipadas.
- **Ítems existentes:** el texto que tengan en «Efectos» se mueve al final de la descripción, para no perderlo. Cada ítem recibe una categoría según su ranura: los que tienen ranura quedan como equipables y los demás, como comunes.

### 22. Inventario: solo el máster entrega

- **Jugadores:** ya no tienen **Agregar objeto**. Pueden mover entre inventario, baúl y equipo, usar consumibles e intercambiar.
- **Máster:** en el inventario de cada personaje o NPC tiene **Entregar ítem**, un buscador de su glosario. La primera opción de la lista siempre es **Crear «lo que escribiste»**, que abre el formulario de ítem ya con ese nombre y, al guardar, lo entrega.
- **Objetos escritos a mano:** los que ya existen siguen visibles. El máster puede convertir cada uno en ítem del glosario con un botón.

### 23. Intercambios entre jugadores

- **Cómo se verá:** en el Inventario, **Intercambiar** abre un formulario de dos columnas. A la izquierda, lo que das (ítems con cantidad y dinero). A la derecha, lo que pides al otro jugador (ítems de su inventario, dinero o nada).
- **Tres casos con el mismo flujo:**
  - **regalo:** no pides nada;
  - **venta:** pides dinero;
  - **trueque:** pides uno o varios ítems.
- **Responder:** el otro jugador recibe un aviso en tiempo real y puede **Aceptar**, **Rechazar** o **Contraofertar**. La contraoferta vuelve a quien ofreció, que también acepta, rechaza o contraoferta, hasta que uno acepte o rechace. Mientras nadie acepte, quien hizo la última oferta puede cancelarla.
- **Por dentro:** al aceptar, todo se mueve en una sola operación de la base de datos. Antes revisa que los dos sigan teniendo lo ofrecido y el dinero, así que nunca queda un intercambio a medias. Para ofrecer un objeto equipado, primero hay que desequiparlo. Los másteres ven todos los intercambios y cada uno queda en el historial.

## Fase 6 · Habilidades

Las habilidades pasan de ser texto a tener reglas que la app aplica: un dado para activarlas, efectos según el resultado y un botón para usarlas.

### 24. Formulario de habilidad

- **Tipo:** **Activa**, se usa con el botón, o **Pasiva**, siempre encendida mientras el personaje la tenga. Una pasiva, como «DES +1», se suma sola a la hoja.
- **Costo:** recurso y cantidad, como hoy.
- **Activación:** dado (d4, d6, d8, d10, d12, d20 o d100; **d20** por defecto) y **mínimo para activarla**. A la tirada se suma el bono al dado de la habilidad (objetivo 27).
- **A quién afecta:** a uno mismo, a otro personaje o NPC, a varios o a todo un grupo.
- **Efectos:** una o varias estadísticas que mejora (con buscador y abreviatura), cada una con su cantidad. La cantidad puede ser fija o salir de un dado que eliges, por ejemplo 1d6. La duración en turnos también puede ser fija o de un dado. También puede recuperar recursos o aplicar y quitar estados, con el motor de efectos.
- **Efectos según el resultado:** una tabla opcional con valores sueltos o intervalos. Por ejemplo, para «Furia» (d20, mínimo 10, cuesta 3 de Maná):

| Resultado | Efecto |
| --- | --- |
| 10 a 14 | FUE +2 por 2 turnos |
| 15 a 19 | FUE +1d4 + 2 por 3 turnos |
| 20 | FUE +6 por 3 turnos y quita Asustado |

### 25. Evoluciones en árbol

- **Cómo se verá:** en el formulario, el campo **Evoluciona de** acepta una o varias habilidades, con buscador. Así una habilidad puede tener varias evoluciones, y una evolución puede venir de varias habilidades básicas.
- **Vista de árbol:** en el glosario de Habilidades, la pestaña **Árbol** dibuja las ramas, de las básicas a sus evoluciones.
- **Evolucionar:** en la hoja, el máster tiene **Evolucionar** en la tarjeta de una habilidad y elige entre sus evoluciones. No hay requisito fijo: el máster decide cuándo.
- **Por dentro:** una relación de muchas a muchas entre habilidades que no permite ciclos, de modo que una habilidad nunca puede terminar evolucionando de sí misma.

### 26. Buscar o crear una habilidad

- **Cómo se verá:** el glosario de Habilidades empieza con **Crear habilidad** y un buscador, antes de la lista. Si la búsqueda no encuentra nada, aparece **Crear «lo que escribiste»**. Lo mismo pasa en los selectores de habilidades de ítems y de entregas.

### 27. Botón «Usar habilidad», contador de 20 y bono al dado

- **Usar:** cada tarjeta de habilidad activa en la hoja tiene **Usar**, que abre un paso a paso:
  1. elige a quién afecta, si no es solo a uno mismo;
  2. escribe lo que sacó en el dado de activación, o pulsa el dado virtual; la app suma el bono y compara con el mínimo;
  3. si algún efecto lleva dado, escribe lo que salió;
  4. confirma: la app descuenta el costo, aplica los efectos de la fila que corresponde y avisa en tiempo real al máster y a los afectados.
- **Si no alcanza:** si falta recurso para pagar el costo, no deja usarla y lo dice. Si la tirada no llega al mínimo, la habilidad no se activa, pero el costo se cobra igual.
- **Contador de 20:** se suma solo cuando la tirada de activación es un 20 natural. Además, jugador y máster tienen botones **+** y **−** para corregir errores, y cada corrección queda en el historial.
- **Bono al dado:** el formulario **Mejorar** del máster mantiene el campo «Bono al dado» junto al de encantamiento, y ese bono se suma desde ahora a cada tirada de activación.

## Fase 7 · Grupos y negocios

Los grupos van antes que los negocios porque un grupo puede ser socio de un negocio. Los dos necesitan la moneda y los ítems de las fases anteriores.

### 28. Grupos

- **Dónde:** una sección nueva, **Grupos**, en el menú de la mesa, para todos. La vista actual «Grupo», que muestra a los compañeros de mesa, pasa a llamarse **Compañeros** para no confundirlas.
- **Cada grupo tiene:** ícono (con el editor de imágenes), nombre, descripción e integrantes con rol: **Líder** (uno), **Colíder** (ninguno o varios) e **Integrante**. Según sus miembros es de jugadores, mixto o solo de NPC.
- **Quién puede hacer qué:**

| Quién | Puede |
| --- | --- |
| Máster | Crear cualquier grupo, también los de solo NPC; editar, borrar y cambiar roles en todos; sacar NPC de a uno o varios en una sola acción |
| Cualquier jugador | Crear un grupo de jugadores o mixto; queda como líder |
| Líder | Editar nombre, descripción, ícono y roles; invitar y expulsar; borrar el grupo |
| Colíder | Lo mismo que un integrante; si el líder se va, pasa a ser líder |
| Integrante | Ver el grupo y salirse cuando quiera |

- **Entrar a un grupo:** un jugador invitado acepta o rechaza; nadie queda dentro sin su consentimiento. Un NPC entra cuando el líder lo propone y el máster acepta por él.
- **Salidas:** si el líder se va, lo reemplaza el colíder más antiguo o, si no hay, el integrante más antiguo. Si en el grupo solo quedan NPC, pasa a manos del máster. Por los NPC decide el máster: los marca y pulsa **Sacar del grupo**.

### 29. Negocios durante el juego

El modelo toma como base lo que hace realista un negocio en D&D. La Guía del Dungeon Master de 5e lo maneja con un costo de mantenimiento y una tirada por periodo, que decide si el negocio pierde, cubre sus gastos o gana. A eso se suman socios con participación y cobros configurables.

- **Quién los maneja:** el máster crea, edita y borra negocios. Un jugador puede proponer uno, que espera la aprobación del máster. Los involucrados ven su negocio y registran ventas.
- **Datos:** nombre, tipo (Tienda, Taller, Taberna o posada, Gremio, Ruta comercial, Servicios u Otro), descripción, logo y estado: activo, pausado o cerrado.
- **Involucrados:** personajes, NPC y grupos, cada uno con su rol: dueño, socio, empleado, proveedor o cliente fijo. Dueños y socios tienen un porcentaje de participación que suma 100 %.
- **Cobros:** uno o varios, y cada uno dice:
  - **qué se cobra:** dinero, ítems del glosario con su cantidad o un servicio descrito; se pueden combinar;
  - **cuánto:** un monto fijo, un porcentaje (de las ventas del periodo o de cada transacción) o una tirada;
  - **cada cuánto:** por transacción, por sesión, o cada día, semana o mes del juego;
  - **quién paga y quién recibe**, por ejemplo, un cliente fijo al negocio o el negocio a un NPC que cobra impuestos.
- **Comisión por transacción:** el porcentaje que el negocio se queda de cada venta registrada. Es lo que hoy hace el módulo de negocio.
- **Mantenimiento:** costo por periodo, que cubre sueldos, local o impuestos.
- **Rendimiento opcional, como en la Guía del Dungeon Master:** al cerrar el periodo se tira d100 y se suman los días trabajados. Según el resultado, el negocio paga una parte de su mantenimiento, lo cubre o lo cubre y gana una tirada extra en la moneda de la mesa.
- **Libro de movimientos:** los involucrados registran ventas y cobros, y la comisión se descuenta sola.
- **Cerrar periodo:** el máster pulsa **Cerrar periodo** y ve el cálculo: ingresos, menos mantenimiento, más o menos el rendimiento. El reparto es por participación. Al confirmar, el dinero llega a los saldos y los ítems a los inventarios, con aviso a cada uno.
- **Ejemplo:** Taberna El Grifo. Mordecai tiene el 60 % y el grupo Los Cuervos el 40 %; el mantenimiento es de 10 de oro por semana y la comisión, de 5 % por venta. Cada semana del juego, el máster cierra el periodo y la ganancia se reparte 60 a 40.

## Fase 8 · Hoja del personaje como el Excel

Va al final porque estas pantallas muestran todo lo anterior: abreviaturas, bonificadores de equipo y de buff, ajustes del máster y efectos activos.

### 30. Pestaña General como el Excel

- **Tablas de estadísticas:** una por grupo, igual que en tu Excel (principales y los dos grupos de secundarias). Tienen las columnas Puntos base, Bonificador, Bonificador por competencia, Bonificador por equipo, Bonificador por buff y **Suma al dado**.
- **Al centro:** el retrato con el título y el subtítulo del personaje y, debajo, los recursos que no tienen bloque propio, como el Maná (usado y total).
- **A la derecha:** nombre, apodo, nivel, edad y altura; bonificador por competencia y experiencia; Armor class con sus columnas (base, estadística, ítems, buff y el ajuste del máster); Vida (base, daño sufrido y total); Ataque (estadística, ítem, habilidad, buff y total) y Cordura.
- **Se adapta a la mesa:** las estadísticas, los recursos y las filas de armor class salen de las reglas de cada mesa, así que en otra mesa la misma pantalla muestra otras filas.
- **Celular y tablet:** los bloques se apilan y las tablas usan las abreviaturas, sin desplazamiento horizontal.

&#91;embedded content: pestaña General en escritorio · boceto basado en tu Excel\]

### 31. Equipamiento como el Excel, con detalle

- **Tarjetas:** una por ranura, como en tu segunda imagen. A la izquierda, el logo o ícono de la ranura. Al lado, el título «Ranura: Ítem», por ejemplo «Set Supervivencia: Overall», la descripción y un resumen de lo que suma, por ejemplo «+2 CON, +2 RES, +2 SAL». Las ranuras vacías muestran su logo atenuado.
- **Detalle al hacer clic:** se abre una ventana con toda la información del ítem: imagen, categoría, tier, peso, valor, descripción, modificadores, habilidades que otorga y el bono de su conjunto, con cuántas piezas lleva equipadas. Desde ahí se puede desequipar o mover al inventario.

## Decisiones confirmadas

Las respondiste el 12 de diciembre y el plan ya las incorpora.

| # | Tema | Decisión |
| --- | --- | --- |
| 1 | Mesa cerrada | Los másteres pueden preparar NPC, ítems, habilidades y demás contenido, sin tocar personajes |
| 2 | Administrar másteres | Solo el máster principal nombra o quita másteres y cede la mesa |
| 3 | Ceder el rol | Quien cede queda como co-máster |
| 4 | Editar reglas con personajes | Conservan sus puntos y quedan marcados «por ajustar» |
| 5 | Duración de efectos | Cuentan los turnos del afectado |
| 6 | Dados de los jugadores | Dado físico, con dado virtual opcional |
| 7 | Habilidades | Evolucionar lo decide el máster; una tirada fallida cobra el costo igual; jugador y máster corrigen el contador de 20 |
| 8 | Moneda | Varias denominaciones que define el máster, con cambio automático |
| 9 | Valor de los ítems | Sí, como precio de referencia |
| 10 | Conjuntos de equipo | Sí, con bono al tener todas las piezas equipadas |
| 11 | NPC en grupos de jugadores | El líder lo propone y el máster acepta por el NPC |
| 12 | Negocios | Los maneja el máster; los jugadores pueden proponer uno |
| 13 | Contraofertas | Sí |
| 14 | Antivirus | No: cada imagen se vuelve a guardar desde sus píxeles |
| 15 | Entrega | Todo junto al final, con un FASES.md para verificar cada fase |
