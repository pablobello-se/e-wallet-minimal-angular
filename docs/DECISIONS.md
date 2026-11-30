# Decisiones y trade-offs

> Estas decisiones se tomaron **antes de implementar**, a partir de leer la consigna, el README y el código del `mock-api`, y de probar la API. La sección [Qué cambió al implementar](#qué-cambió-al-implementar) registra lo que se confirmó, se ajustó o se descartó. Al final de cada ambigüedad, "Dónde se implementa" indica los archivos reales del código. La arquitectura completa está en [`ARCHITECTURE.md`](./ARCHITECTURE.md).

---

## Resumen

El producto es una **wallet** o **billetera personal**. El criterio que guía todas las decisiones es la pregunta de la consigna: *¿se entiende lo que está pasando con tu dinero en todo momento?*

Las tres ambigüedades que plantea la consigna orientan el resto del documento:

| Ambigüedad | Decisión en una línea |
|---|---|
| [1. Multimoneda](#1-multimoneda) | Se **bloquea** toda transferencia entre monedas distintas; hacia otro usuario, según la moneda que declara. Advertir permitiría corromper los datos |
| [2. Estado `pending` → `completed`](#2-estado-asincrónico-pending--completed) | **Polling** hasta conocer el estado real; si no se sabe, se dice. Nada de updates optimistas ni de "Reintentar" sobre algo que pudo haberse ejecutado |
| [3. Fondos insuficientes](#3-fondos-insuficientes-422) | **Validar antes y manejar el 422.** La validación es contra un **saldo disponible** propio, porque la API permite un doble gasto (verificado) |

De resolverlas salen los [principios transversales](#principios-transversales) que se aplican al resto de las decisiones.

---

## Las tres ambigüedades de la consigna

### 1. Multimoneda

**Qué dice la consigna:** *"Si transferís entre cuentas de monedas distintas, la API no convierte nada — el monto queda registrado tal cual en cada lado. ¿Lo permitís, lo advertís, lo bloqueás, mostrás una conversión aproximada?"*

**Qué encontré**, leyendo el código del `POST /transfers` ([`index.ts:541-542`](../mock-api/index.ts#L541-L542)):

- La API registra cada transferencia como dos movimientos, uno por cuenta: sus dos **patas** (ver [Glosario](#glosario)). Cada pata se registra con la moneda de su cuenta y el **mismo `amount`**. Si salen 5.000 ARS, entran 5.000 USD: se crea valor de la nada y se rompe el invariante básico de una transferencia (lo que sale de un lado es lo que entra en el otro).
- No hay forma de conocer la moneda de una cuenta ajena antes de transferir. `GET /accounts/:id` de otro usuario devuelve 404 y no existe un endpoint de búsqueda.
- La respuesta del `POST` sí trae la pata destino, con su moneda.

**Opciones evaluadas:**

| Opción | Evaluación |
|---|---|
| Permitir | ❌ Corrompe los datos de los dos usuarios |
| Advertir | ❌ Es permitir la corrupción con el consentimiento del usuario. El problema no es de UX, es de integridad |
| Convertir en el cliente | ❌ No es posible por **contrato de la API**: `POST /transfers` recibe un solo `amount`, no hay forma de expresar "debitá X ARS y acreditá Y USD". Una conversión solo informativa no evita la corrupción |
| Bloquear | ✅ La única opción que protege los datos con esta API |

**Decisión:**

| Caso | Comportamiento |
|---|---|
| Entre cuentas propias, misma moneda | Se permite |
| Entre cuentas propias, distinta moneda | **Se bloquea** antes de enviar, explicándole al usuario por qué |
| Hacia otro usuario (P2P) | El usuario **declara la moneda** de la cuenta destino. Si no coincide con la de origen, se bloquea |
| P2P, después del envío | Si la moneda real de la pata destino (de la respuesta del `POST`) no coincide, se muestra un **aviso de incidente**. No se puede revertir: la API no tiene endpoint para eso |

**Por qué no bloqueo todas las P2P:** la consigna exige transferir "hacia la cuenta de otro usuario". Bloquearlas por no poder verificar la moneda incumpliría un requisito mínimo.

**Riesgo residual aceptado:** si el usuario declara mal la moneda en una P2P, la transferencia se registra mal. Se detecta y se informa, pero no se previene. La solución de fondo es del backend (ver [Propuestas para el backend](#propuestas-para-el-backend)).

**Preparado para el cambio:** hay un port `AccountDirectory` que hoy siempre responde "moneda desconocida". Si el backend agrega una búsqueda de destinatario, solo cambia el adapter y el dominio pasa a usar la moneda verificada.

**Dónde se implementa:**

- `domain/transfer-policy.ts`: `validateTransfer` (política de moneda) y `hasCurrencyIncident` (detección después del envío).
- `domain/money.ts`: `CurrencyMismatchError`. El propio tipo impide sumar monedas distintas.
- `application/use-cases/create-transfer.ts`: usa la moneda verificada si el `AccountDirectory` la conoce (hoy nunca) y detecta el incidente en la respuesta.
- `features/transfer/`: el bloqueo se muestra en el campo; para otra persona, la moneda se elige a mano (no hay valor por defecto) y el incidente se avisa en el resultado.

---

### 2. Estado asincrónico `pending` → `completed`

**Qué dice la consigna:** *"Una transferencia nace en estado `pending` y se liquida sola a `completed` un segundo y medio después. ¿Cómo te enterás de ese cambio en la UI?"*

**Qué encontré:**

- La liquidación es un `setTimeout` en memoria ([`index.ts:546`](../mock-api/index.ts#L546)). Si la API se reinicia en ese 1,5 s, la transferencia queda `pending` para siempre.
- El estado `failed` existe en el schema, pero la API nunca lo emite.
- Los ids se generan con `Date.now()` y no hay idempotencia: si un `POST` no responde, no hay forma de saber si se creó.
- `pending` aparece en tres lugares: justo después de crear la transferencia, en el listado de movimientos (incluidas las que **recibo** de otros usuarios) y en el saldo.

**Opciones evaluadas:** mostrar solo "procesando" (deja estado viejo en pantalla), refrescar al volver a la pantalla, polling, push (la API no lo ofrece) y optimista (mostrar `completed` antes de tiempo).

**Decisión:**

- **Polling** de `GET /transfers/:id` cada ~500 ms, hasta ~15 s. El intervalo no depende del 1,5 s de la API: la política es genérica.
- **Refresco mientras haya pendientes:** las cuentas se refrescan solas cada 2 s mientras haya transferencias en proceso (hasta 16 s, por si la API se reinició y la pendiente quedó colgada) y al volver a la pestaña. El listado de movimientos se recarga cuando una pata que muestra "En proceso" deja de estar pendiente, sin un timer propio.
- **Si se agota el tiempo:** *"Sigue en proceso. Se va a completar sola: la vas a ver en tus movimientos."* No es un error, porque fue aceptada. **Nunca se ofrece "Reintentar"**: reintentar algo que se ejecutó duplicaría la transferencia.
- **Si el `POST` no responde** (error de red, timeout de 15 s o un 5xx): *"No recibimos respuesta y no sabemos si se realizó. Revisá tus movimientos antes de volver a intentarlo."* Es un tercer resultado, **desconocido**, distinto de aceptada y de rechazada.
- **Un error de red durante el polling** no significa que la transferencia falló: se sigue consultando hasta el límite.
- **`failed` está contemplado** aunque hoy no ocurra: *"Falló. Revisá tus movimientos para ver el estado de tus cuentas."*

**Por qué no optimista:** mostrar `completed` antes de que lo sea es mentirle al usuario sobre su dinero. Lo que sí cambia de inmediato es el saldo disponible, y no es optimista: la transferencia pendiente existe de verdad en la API (ver ambigüedad 3).

**Dónde se implementa:**

- `domain/polling-policy.ts`: `nextPollStep(observación, tiempo transcurrido, config) → esperar | terminado | agotado`, una función pura que se testea sin timers reales.
- `domain/errors.ts`: `SendOutcome` (aceptada / rechazada / desconocida) y `sendOutcomeFromError`.
- `application/use-cases/track-transfer.ts`: el loop de consultas, cancelable con un `AbortSignal`. El timer real está detrás del port `Scheduler` (`BrowserScheduler`), que en los tests se reemplaza por uno falso.
- `features/transfer/transfer.store.ts`: las fases del envío (enviando, procesando, terminada, desconocida), que la pantalla anuncia con `aria-live`.
- `features/accounts/accounts.store.ts` y `features/transactions/transactions.store.ts`: los refrescos mientras hay pendientes.

---

### 3. Fondos insuficientes (422)

**Qué dice la consigna:** *"Si una transferencia supera el **saldo disponible**, la API devuelve un error 422. ¿Validás antes de enviar o dejás que falle y mostrás el error?"*

**Qué encontré:** acá estuvo el hallazgo más importante.

- La API calcula el saldo sumando solo movimientos `completed` ([`index.ts:194`](../mock-api/index.ts#L194)), y el 422 compara contra ese saldo ([`index.ts:522-525`](../mock-api/index.ts#L522-L525)). **No descuenta las transferencias `pending`.**
- **Lo verifiqué con Postman** (Collection Runner, 2 iteraciones, sin delay): partiendo de $855.000, dos transferencias de $500.000 devolvieron **201 las dos**, y la cuenta quedó en **−$145.000**.
- No es una condición de carrera: Node procesa cada request de punta a punta y SQLite es sincrónico. Es la ventana de `pending`, sin reserva de fondos. Pasa igual con dos envíos secuenciales dentro de ese 1,5 s.
- Por eso la consigna habla de "saldo disponible", pero la API usa el **saldo contable**. Tomo esa diferencia como una ambigüedad más.
- Además, `POST /transactions` **no valida fondos**: un gasto mayor al saldo se acepta y deja la cuenta en negativo.

**Decisión: validar antes Y manejar el 422.** Ninguna de las dos alcanza sola. El cliente no conoce lo que pasa en otra pestaña u otro dispositivo, y el backend deja pasar el doble gasto.

1. **Saldo disponible** = saldo contable − transferencias **salientes** `pending`.
   - Las entrantes pendientes no suman, porque es plata que todavía no llegó.
   - Las `failed` no restan, porque no debitan.
2. **Validación en línea** contra el disponible, con el disponible visible junto al campo. Un monto **igual** al disponible se permite, porque es la misma regla que aplica la API.
3. **El mensaje dice el disponible:** *"Supera tu disponible de $ 355.000,00."* El detalle de la diferencia (saldo, en proceso y por acreditar) se ve en Cuentas.
4. **Si igual llega un 422:**
   - se refrescan saldos y pendientes;
   - se **conservan los datos del formulario**;
   - se muestra el disponible actualizado;
   - se permite reintentar, porque un 422 garantiza que la transferencia no se creó.
5. **Los gastos también se bloquean** si superan el disponible. En una billetera no tiene sentido gastar plata que no tenés, y la regla de fondos es una sola para transferencias y gastos.
6. **Si el saldo queda negativo por algo ocurrido fuera de la app,** se muestra en rojo con el texto "Saldo negativo" y se bloquea todo débito.
7. **Orden de las consultas:** primero las pendientes y después los saldos. Si una transferencia se liquida entre los dos requests, con este orden el disponible queda **subestimado**, que es el error conservador. Con el orden inverso quedaría sobreestimado. Ante la duda, el error tiene que caer del lado del usuario.

**Dónde se implementa:**

- `domain/balance.ts`: `summarizeBalance` (saldo, disponible, en proceso y por acreditar), `pendingLegOf` y `mergePending`. Son funciones puras.
- `domain/transfer-policy.ts`: `checkFunds`, la regla de fondos única, que usan `validateTransfer` y `validateTransaction`.
- `application/use-cases/list-accounts.ts`: el orden de las consultas (primero pendientes, después cuentas).
- `infrastructure/http/api-error.mapper.ts`: traduce el 422 a `insufficient-funds`, sin depender del texto que manda la API.
- `features/accounts/accounts.store.ts`: `addPending` suma la pata que devuelve el `POST`, así el disponible baja al instante.

---

## Principios transversales

Son las conclusiones de resolver las tres ambigüedades. Se aplican a todas las decisiones que siguen:

1. **El saldo de la API no es lo que el usuario puede usar.** La API permite un doble gasto, y lo verifiqué: el chequeo de fondos ignora las transferencias `pending`. Si se ejecutan dos transferencias seguidas de $500.000 a partir de una cuenta con $855.000, pasan las dos y la cuenta queda con un saldo negativo de −$145.000. Por eso la app calcula un **saldo disponible** (saldo − transferencias salientes en proceso) y valida contra ese número, no contra el que devuelve la API. *(Ambigüedad 3)*
2. **Ante la duda, el error tiene que caer del lado del usuario.** Es preferible subestimar el disponible que sobreestimarlo, y decir "no sabemos" que suponer un resultado. *(Ambigüedades 2 y 3)*
3. **El estado de una transferencia nunca se inventa.** No hay updates optimistas sobre el estado: se hace polling hasta saber, y si no se sabe, se dice *"no sabemos"*. Nunca se ofrece "Reintentar" sobre algo que pudo haberse ejecutado. *(Ambigüedad 2)*
4. **La integridad de los datos está por encima de la comodidad.** Se bloquea lo que corrompe datos (monedas distintas) y se advierte lo que puede ser legítimo (un posible duplicado). *(Ambigüedad 1)*
5. **El dinero se maneja en enteros** (centavos), nunca en `number` decimal. Es la base para comparar saldos y montos sin errores de redondeo. *(Ambigüedades 1 y 3)*
6. **Las tres ambigüedades viven en el dominio**, en TypeScript puro y con tests, no repartidas por los componentes. Ver [`ARCHITECTURE.md`](./ARCHITECTURE.md).

---

## Otros trade-offs

### Dinero: value object propio en unidades menores

- `Money { minor: entero, currency }`. Nunca `number` decimal, porque `0.1 + 0.2 !== 0.3`.
- La API guarda `amount` como `REAL` y acepta montos con más de 2 decimales. La conversión se hace **solo en el borde**, en el adapter HTTP.
- **Descartado:** usar una librería (`dinero.js`, `big.js`). Es una dependencia para cinco operaciones (sumar, restar, comparar, negativo, cero). Tampoco `bigint`, que no serializa a JSON.
- **El input del usuario se parsea en formato es-AR estricto:** `"1.234,56"` → $1.234,56, y `"1.234"` es mil doscientos treinta y cuatro. **Nunca se redondea en silencio:** `"10,005"` es un error, *"Máximo 2 decimales"*. El campo es `type="text" inputmode="decimal"`, no `type="number"` (por la rueda del mouse, `1e5` y el separador según el navegador).
- **La salida se formatea con `Intl` es-AR:** `$ 1.234,56`, `US$ 440,00` y `EUR 10,00`. Las monedas se distinguen solas.
- **Debajo del campo se muestra el monto interpretado** (`$ 10.050,00`) mientras el usuario escribe. El formato estricto rechaza lo que es inválido en es-AR (`1.23`, `1,234.56`), pero no puede detectar una entrada válida en dos formatos con significados distintos: `10.050` es diez mil cincuenta en es-AR y diez con cinco centavos en inglés. La vista previa hace visible esa diferencia antes de confirmar.

### Doble envío

La API no es idempotente y genera los ids con `Date.now()`. Un doble click crea dos transferencias, y con el doble gasto de arriba, las dos pasan.

- **Defensa principal:** *single-flight* en el **caso de uso**. Si hay un envío en curso, el segundo se ignora. Es TS puro, testeable e independiente del template.
- **Botón deshabilitado** mientras se envía: necesario, pero no suficiente.
- **Confirmación** antes de transferir, con origen, destino, monto, moneda y **disponible después de la operación**. Ingresos y gastos no la llevan: el riesgo es menor y alcanza con las dos defensas anteriores.
- **Después del éxito,** el formulario no queda cargado, así que no se puede reenviar por accidente.
- **Aviso de posible duplicado** en la confirmación, si hay una transferencia igual (origen, destino y monto) en los últimos ~2 minutos. Acá **advertir sí es correcto**, a diferencia de la multimoneda: un duplicado puede ser legítimo y no corrompe datos. Recuerda solo las transferencias hechas en esta sesión.
- **En la confirmación, "Cancelar" va primero y tiene el foco:** un Enter de más no puede confirmar una transferencia.
- **Nunca se reintenta un `POST` automáticamente**, ni en el adapter ni en un interceptor.
- **No simulo un `Idempotency-Key`:** mandar un header que la API ignora daría una falsa sensación de protección.

### Transferencias entre cuentas propias en el listado

Una transferencia entre cuentas propias genera dos filas. En "todas las cuentas" se ven las dos.

- **Decisión:** dos filas vinculadas, con la etiqueta "Entre tus cuentas" y el nombre de la otra cuenta.
- **Descartado:** agruparlas en una sola fila. Rompe la paginación, porque la API pagina por filas y las dos patas pueden caer en páginas distintas: el orden de la API no tiene desempate.
- Las transferencias internas **no cuentan** como ingreso ni como gasto.

### Qué se puede editar

- Solo **categoría y descripción**, y solo de **ingresos y gastos**. El monto es inmutable y las transferencias no se editan.
- La regla vive en el dominio (`canEdit`), con tests. La UI no ofrece editar una transferencia, en lugar de dejar que falle con un 400.
- **La edición es optimista:** la lista muestra el cambio al instante y, si el `PATCH` falla, restaura el valor anterior y avisa *"No pudimos guardar el cambio"*. Es el único lugar de la app con optimistic updates, porque es el único donde equivocarse no afecta al dinero: lo peor que puede pasar es que una etiqueta se vea mal por un instante. Nunca se aplica a montos, saldos ni estados de transferencias.

### Errores de la API

La API devuelve errores con **formatos inconsistentes**:

- `400` con `{ errors: [{ field, message }] }` o con `{ error }`, según el caso;
- `404` y `422` con `{ error }`;
- `500` como HTML.

**Un único `mapApiError`**, en el adapter, los traduce a errores de dominio. El resto de la app nunca ve un formato de la API.

| Error | Qué ve el usuario |
|---|---|
| 400 de validación | En la transferencia, el mensaje en el campo correspondiente (según `field`). En el alta de movimientos y en lo que no corresponde a un campo, un mensaje general |
| 401 | Se cierra la sesión y se redirige al login, guardando a dónde iba |
| 404 de cuenta destino | *"La cuenta destino no existe"*, en el campo |
| 422 | Fondos insuficientes (ver ambigüedad 3) |
| Red / 500 | *"Sin conexión"* o *"Ocurrió un error"*. **"Reintentar" solo en lecturas**, nunca en un envío |

Los mensajes son propios, en español. El texto de la API no se muestra al usuario.

### Estado: Signals, con la lógica fuera del framework

- Los **casos de uso son TypeScript puro**, y los ports devuelven `Promise`. El núcleo no depende de Angular ni de RxJS.
- **Signals** solo en *stores* finos de cada feature. Para cambiar de librería de estado, o de framework, hay que reescribir los stores y los componentes, no la lógica.
- **RxJS** solo en infraestructura: HTTP y el timer del polling.
- **NgRx descartado:** es excesivo para el tamaño de la app.

### Sesión

- El token va en `sessionStorage`, detrás de un port, así que cambiarlo a cookie o a memoria solo toca el adapter.
- Al cargar la app, se valida con `GET /auth/me`. **Si no hay conexión**, se deja entrar y se conserva el token: cerrar la sesión por un corte de red obligaría a loguearse de nuevo sin motivo. Si el token es inválido, la primera llamada con 401 cierra la sesión.
- **Después del login se vuelve a donde iba el usuario**, pero solo si es una ruta interna (`safeReturnUrl`): un `returnUrl` armado a mano no puede redirigir a otro sitio.
- **Limitación:** el token de la API es falso y no expira.

### Filtros y paginación

- Los **filtros viven en la URL**: se pueden compartir, sobreviven al refresh y "atrás" funciona. Los parámetros son los de la API (`accountId`, `type`, `category`, `status`, `search`, `page`, `pageSize`); los valores por defecto no aparecen, y un valor inválido se descarta en lugar de mandarlo a la API.
- La búsqueda tiene un debounce de 300 ms y **reemplaza** la entrada del historial en lugar de agregar una: si no, "atrás" iría letra por letra. Cambiar un filtro o el tamaño de página vuelve a la página 1.
- Hay dos estados vacíos distintos: *"Todavía no tenés movimientos"* y *"No hay resultados para estos filtros"*. Y uno más para un link viejo: *"Esta página no existe"*, con un botón a la primera.
- Un link con una cuenta que no existe (404) ofrece *"Ver todos los movimientos"* en lugar de "Reintentar", que daría lo mismo.

### Categorías

- **Lista fija en el dominio**, con etiquetas en español, en lugar de pedirla a `/categories`: la API la define fija en su código.
- **Por tipo** (decisión de producto; la API no lo exige): los ingresos se cargan como Sueldo, Freelance u Otros, y los gastos con el resto. "Otros" vale para los dos. La regla está en el dominio (`categoriesFor`) y la usan el alta y la edición.
- La categoría `transfer` no se ofrece al cargar un ingreso o un gasto, pero sí se puede usar como filtro.

### Herramientas

- **TypeScript estricto**, con Angular 20 standalone.
- **Tests con Karma + Jasmine.** Evalué Vitest, pero en Angular 20.3 su builder está marcado como `[EXPERIMENTAL]`, y no quise apoyar un entregable en eso. Los tests del dominio son TS puro, así que migrar después sería casi solo configuración.
- **Angular Material**, porque es lo más económico: las decisiones de arriba necesitan dialog, snackbar, paginador y errores por campo accesibles, y Material los trae resueltos. Se usa **solo en la capa de UI**: el dominio no lo conoce.
- **Node 22 LTS** para el `mock-api`: `better-sqlite3` no compila en Node 24 sobre Windows. Lo resolví con la versión de Node, sin tocar la API.

---

## Glosario

La UI usa siempre estos términos, y solo estos:

| Término | Significado |
|---|---|
| **Disponible** | Lo que podés usar: saldo − transferencias salientes en proceso. Es el número principal |
| **Saldo** | Lo que devuelve la API: suma de los movimientos completados |
| **En proceso** | Transferencias salientes `pending` |
| **Por acreditar** | Transferencias entrantes `pending`: todavía no suman |

Términos que se usan en este documento (no en la UI):

| Término | Significado |
|---|---|
| **Pata** (*leg*) | Cada uno de los dos movimientos con que la API registra una transferencia: la **pata de salida** (débito en la cuenta origen: fila `{transferId}-out`, `direction: "out"`, campo `from` de la respuesta) y la **pata de entrada** (crédito en la cuenta destino: fila `{transferId}-in`, `direction: "in"`, campo `to`). Están vinculadas por el mismo `transferId`. No es la persona que envía o recibe: en una transferencia entre cuentas propias, las dos patas son del mismo usuario |
| **Saldo contable** (*ledger*) | Sinónimo de "Saldo" cuando hace falta distinguirlo del disponible. En banca, *ledger balance* (lo asentado) frente a *available balance* (lo que se puede usar). En el código es el campo `ledger` |
| **P2P** | Transferencia hacia una cuenta de otro usuario |

---

## No implementado y por qué

| Qué | Por qué |
|---|---|
| Conversión real de moneda (bonus) | El contrato de la API acepta un solo `amount` por transferencia: no hay forma de debitar X y acreditar Y. Ver ambigüedad 1 |
| Optimistic updates sobre dinero (bonus) | A propósito: mostrar un estado que todavía no es cierto es mentir sobre el dinero. Ver ambigüedad 2. El bonus sí está implementado donde no hay riesgo: la edición de categoría y descripción (ver [Qué se puede editar](#qué-se-puede-editar)) |
| Crear y renombrar cuentas | No es requisito. Es la única forma de tener una cuenta en EUR, que el seed no trae. La política de moneda ya contempla EUR |
| Sincronización entre pestañas | Riesgo residual, mitigado con el refresco al volver a la pestaña y con el 422 |
| Aviso de duplicado con historial completo | Hoy recuerda solo las transferencias de la sesión. Para cubrir otras pestañas o dispositivos habría que consultar las transferencias recientes de la API antes de confirmar |
| Seguimiento al salir de la pantalla | Al salir de Transferir se deja de consultar esa transferencia. Las cuentas siguen refrescándose solas, así que el disponible se corrige igual; lo que no hay es un aviso global de "completada" |
| `Idempotency-Key` | La API no lo soporta. Simularlo daría una falsa sensación de protección |
| Formato numérico según la región del usuario | Hoy entrada y salida son es-AR, porque la app es para usuarios en Argentina. La mejora es tomar el locale de una preferencia del usuario (o de `navigator.language` por defecto) en lugar de fijarlo. El dominio ya está preparado: el locale pasa a ser un parámetro de `parseMoney` y `formatMoney`, y `Intl.NumberFormat(locale).formatToParts` da los separadores de cada formato. Alternativa para móvil: ingreso tipo caja registradora, que elimina los separadores y con ellos la ambigüedad |

---

## Preguntas abiertas

Son las preguntas que le haría a producto o backend si pudiera, con el supuesto que tomé mientras tanto:

| Pregunta | Supuesto |
|---|---|
| ¿El 422 debería considerar las transferencias pendientes? ¿"Saldo disponible" es el contable? | Disponible = saldo − salientes en proceso |
| ¿Existe una forma de conocer titular y moneda de una cuenta ajena (como un alias o un CBU)? | No: el usuario declara la moneda y se verifica después del envío |
| ¿Cuándo puede una transferencia pasar a `failed`? | Se contempla aunque hoy no ocurra |
| ¿Los gastos deberían validar fondos? | Sí, en el cliente |
| ¿Qué pasa con una transferencia `pending` si el servidor se reinicia? | Puede quedar pendiente para siempre: por eso el timeout muestra "en proceso" |

## Propuestas para el backend

El `mock-api` no se modifica, pero estas son las correcciones de fondo que propondría:

1. **Reservar fondos** al crear una transferencia, o descontar las pendientes en el chequeo del 422. Cierra el doble gasto.
2. **Rechazar transferencias entre monedas distintas**, o exponer una búsqueda de destinatario con titular y moneda.
3. **`Idempotency-Key`** en los `POST`.
4. **Un 422 estructurado:** `{ code, available, requested }`.
5. **Liquidación persistente** (cola o job) en lugar de un `setTimeout` en memoria.
6. **Chequeo de fondos también en los gastos.**
7. **Desempate en el orden** de los movimientos: `ORDER BY createdAt DESC, id`.
8. **Errores 500 en JSON**, no en HTML.

---

## Qué cambió al implementar

### Dominio

| Qué | Antes (planificado) | Después (implementado) | Por qué |
|---|---|---|---|
| Validación de movimientos | `validateExpense` | `validateTransaction`, para ingresos y gastos | Los ingresos también validan monto y descripción; solo los gastos aplican la regla de fondos |
| Seguimiento de transferencias | `nextPollStep(estado, intento, tiempo)` | `nextPollStep(observación, tiempo)` | Con intervalo fijo alcanza el tiempo transcurrido. Si se agrega backoff, vuelve el intento |
| Errores de dominio | Sin un caso para la red | Se agregó `network`, distinto de `unexpected` | Los mensajes son distintos: *"Sin conexión"* frente a *"Ocurrió un error"* |
| Resultado de un envío | Desconocido si el `POST` no responde | Desconocido también ante un 5xx | El servidor pudo crear la operación antes de fallar |
| Formato del euro | `€ 10,00` | `EUR 10,00` | Es lo que define CLDR para es-AR; lo mostró un test |
| Signo de los movimientos | Sin definir | `isCredit` en el dominio | Decidir si un movimiento suma o resta es una regla de negocio; no queda en el template |
| Edición de categoría y descripción | Sin optimistic updates | Optimista, con rollback | Es la única operación donde equivocarse no afecta al dinero |
| Categorías | Iguales para ingresos y gastos (menos `transfer`) | `categoriesFor(tipo)`, también en la validación de la edición | Aplica D13: un gasto "Sueldo" no tiene sentido |
| `pendingLegOf` | En los mappers | En el dominio (`balance.ts`) | Qué cuenta como pata pendiente es una regla de negocio |

### Aplicación e infraestructura

| Qué | Antes (planificado) | Después (implementado) | Por qué |
|---|---|---|---|
| Ports | Interfaces + `InjectionToken` | Clases abstractas | Son tipo y token de inyección a la vez, con una pieza menos, y `application/` sigue sin importar Angular |
| Resultados de los casos de uso | Sin definir | Devuelven el resultado como dato (`Result`, `SubmitResult`), no lanzan | El store decide qué mostrar sin `try/catch`, y todos los casos quedan a la vista en el tipo |
| `SessionStore` | Asincrónico, como el resto de los ports | Sincrónico | `sessionStorage` es sincrónico; así el interceptor y los guards leen el token sin esperar |
| Timeout de los requests | Sin definir | 15 s, tratado como error de red | Sin timeout, un request colgado deja la pantalla esperando para siempre. En un envío, el resultado es desconocido |
| Pendientes de todas las cuentas | Una consulta | Recorre todas las páginas (hasta 20 de 50) y falla si hay más | Una pendiente que falta sobreestima el disponible: es preferible un error a un número incorrecto |

### Sesión y cuentas

| Qué | Antes (planificado) | Después (implementado) | Por qué |
|---|---|---|---|
| Volver a donde iba después del login | Sin validar | `safeReturnUrl`: solo rutas internas | Evita que un link armado redirija a otro sitio |
| Validación de la sesión sin conexión | Sin definir | Se deja entrar y se conserva el token | Un corte de red no es una sesión inválida |
| Refresco de las cuentas | Al entrar a la pantalla | También cada 2 s mientras haya pendientes (hasta 16 s) y al volver a la pestaña | Para que "En proceso" pase a "Saldo" sin recargar |

### Movimientos

| Qué | Antes (planificado) | Después (implementado) | Por qué |
|---|---|---|---|
| Refresco del listado con pendientes | Polling propio | Se recarga cuando una pata que muestra "En proceso" deja de estar pendiente en las cuentas | Las cuentas ya se refrescan mientras hay pendientes: un segundo timer era redundante |
| Búsqueda | Debounce | Debounce de 300 ms y `replaceUrl` | Para que "atrás" no vaya letra por letra |
| Página inexistente o cuenta inexistente en la URL | Sin definir | Estados propios, con una salida ("Ir a la primera página", "Ver todos los movimientos") | Un link viejo o editado a mano no debería terminar en un "Reintentar" que da lo mismo |
| Transferencias fallidas en el listado | Sin definir | El monto se tacha y la fila dice "Falló" | No movieron plata; el texto lo explica sin depender del color |

### Alta y edición de movimientos

| Qué | Antes (planificado) | Después (implementado) | Por qué |
|---|---|---|---|
| Alta | Formulario | Diálogo desde el listado, sin confirmación | No mueve plata entre personas y se ve en la lista al instante |
| Errores en los campos | Sin definir | Formato inválido al salir del campo; fondos al instante | No marcar error mientras se escribe, pero avisar el bloqueo apenas existe |
| Resultado desconocido en el alta | Sin definir | Se cierra el diálogo, se avisa sin "Reintentar" y se refresca la lista | Un segundo envío podría duplicarlo; el usuario ve en la lista si quedó registrado |
| Edición | Optimista, con rollback | El rollback solo deshace si la fila sigue siendo la optimista | Si la lista se recargó mientras tanto, sus datos son más nuevos y no se pisan |
| 400 en el alta | En el campo (según `field`) | Mensaje general | Se priorizó la transferencia, donde sí está por campo. Con la validación previa del dominio, es un caso raro; queda como mejora |

### Transferencia

| Qué | Antes (planificado) | Después (implementado) | Por qué |
|---|---|---|---|
| Mensaje de fondos insuficientes | Con el detalle de las transferencias en proceso | Solo el disponible; el detalle está en Cuentas | La regla de fondos recibe el disponible, no las pendientes. Sumar el detalle es una mejora chica |
| Mensaje de `failed` | *"No se debitó dinero de tu cuenta"* | *"Revisá tus movimientos para ver el estado de tus cuentas"* | La API nunca emite `failed`, así que no hay forma de saber qué implica. No se afirma algo que no se puede verificar |
| Moneda declarada | La de origen por defecto | Sin valor por defecto: se elige a mano | Un valor por defecto se acepta sin pensar, y es justo el dato que no se puede verificar |
| Disponible después de aceptar | En el próximo refresco | Al instante, con la pata de salida que devuelve el `POST` (`mergePending`) | No es optimista: la transferencia ya existe en la API |
| Después de un resultado | El formulario no queda cargado | Además, el store no acepta otro envío hasta "Nueva transferencia" | Defensa en el store, no solo en el template |
