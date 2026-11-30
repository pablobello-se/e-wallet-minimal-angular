# Uso de IA

> Este documento empieza **antes de implementar**, con lo que pasó en el análisis y la toma de decisiones, y sigue con un registro por paso de la [implementación](#5-implementación).

**Herramienta:** Claude Code (Opus) dentro de VS Code, con acceso de lectura al repo.

**En una línea:** primero leí y analicé la consigna y la documentación de la API por mi cuenta. Con esa lectura le di contexto a la IA y le pedí analizar la documentación y el código. Todo lo que produjo pasó por una etapa de **revisión crítica** de mi parte, en la que decido, cuestiono y verifico contra la API real o con tests antes de aceptar.

---

## 1. Estrategia

### Cómo estructuré el trabajo

El orden fue siempre el mismo: **mi lectura → contexto → análisis de la IA → revisión crítica mía**.

| Fase | Qué hice yo | Qué le pedí a la IA |
|---|---|---|
| Lectura propia | Leer y analizar la consigna y el README de la API: alcance, prioridades y los puntos ambiguos | Nada: esta fase fue sin IA |
| Contexto | Pasarle mi lectura, las prioridades y las reglas de trabajo | — |
| Análisis | — | Analizar la documentación **y el código** de la API (`mock-api/index.ts`), y listar lo que encontrara |
| Revisión crítica | Revisar, descartar y refinar; verificar los hallazgos que cambiaban decisiones (ver [2](#2-multimoneda), [3](#3-estados-asincrónicos) y [4](#4-errores)) | — |
| Ambigüedades | Elegir, y rechazar o modificar la recomendación cuando no me convencía | Una por una: opciones posibles, trade-offs y una recomendación |
| Documentación | Revisar, corregir y reestructurar antes de commitear | Borradores de `DECISIONS.md` y `ARCHITECTURE.md` a partir de las decisiones cerradas |
| Implementación | Revisar el diff, probar y commitear cada paso | Código **por capa** (dominio → infraestructura → UI por feature), un paso a la vez |

### Qué contexto le di

- **Mi propia lectura de la consigna y de la API:** alcance, prioridades y los tres puntos ambiguos, como punto de partida del análisis.
- **Un documento de contexto vivo** (fuera del repo) con las reglas de trabajo, los hallazgos sobre la API, las decisiones tomadas y el plan. Cada sesión parte de ahí, no de la memoria de la conversación anterior.
- **[`CLAUDE.md`](../CLAUDE.md)** en el repo, con las reglas de arquitectura (qué capa puede importar qué) y de testing, para que el código generado las respete.
- **El MCP de Angular** (`ng mcp`, en [`.mcp.json`](../.mcp.json)), para que la IA consulte la documentación y las prácticas actuales de Angular 20 en lugar de depender de lo que recuerda.

### Reglas de trabajo con la IA

- **No hace ningún cambio en archivos sin que se lo pida explícitamente.** Leer y analizar, sí; proponer, en el chat.
- **La API es una caja negra:** no se modifica, aunque tenga bugs. Los problemas se documentan como propuestas para el backend.
- **Los commits y los push los hago yo**, después de revisar.
- **Un hallazgo no es un hecho hasta que se verifica.** Si la IA deduce algo del código, lo pruebo contra la API antes de tomar decisiones sobre eso.

---

## 2. Multimoneda

**El caso central de "¿la aceptaste tal cual o la cuestionaste?".**

| | |
|---|---|
| **Propuesta de la IA** | En transferencias a otro usuario, **advertir** si las monedas podían no coincidir y dejar que el usuario decida |
| **Lo que cuestioné** | Advertir es permitir la corrupción de datos con el consentimiento del usuario. El problema no es de UX, es de integridad: si salen 5.000 ARS, entran 5.000 USD. Con esta API, solo cabe bloquear o convertir |
| **Lo que precisó la IA** | Aceptó el argumento y agregó dos cosas: convertir no es imposible por arquitectura sino por el **contrato** de la API (un solo `amount`); y bloquear **todas** las transferencias a otro usuario incumpliría un requisito mínimo de la consigna |
| **Resultado: modificada** | Bloquear entre cuentas propias de distinta moneda; en transferencias a otro usuario, moneda declarada + bloqueo + detección después del envío; la solución de fondo, documentada para el backend |

Detalle en [DECISIONS: multimoneda](./DECISIONS.md#1-multimoneda).

---

## 3. Estados asincrónicos

| | |
|---|---|
| **Hallazgo de la IA** | Leyendo el código, dedujo que el saldo que valida el 422 solo cuenta movimientos `completed`. Si eso era cierto, dos transferencias seguidas dentro de la ventana de `pending` podían pasar las dos y dejar la cuenta en negativo. **El README no lo dice** |
| **Lo que hice** | No lo acepté como cierto. Lo verifiqué con el Collection Runner de Postman (2 iteraciones, sin delay): desde $855.000, dos transferencias de $500.000 devolvieron 201 y la cuenta quedó en −$145.000 |
| **Corrección de la lectura** | La IA lo había planteado como una condición de carrera. Se corrigió: no lo es (Node procesa cada request entero y SQLite es sincrónico). Es la ventana de `pending` sin reserva de fondos, y pasa igual con dos envíos secuenciales |
| **Resultado: verificado** | Cambió tres decisiones: el saldo **disponible** pasó a ser obligatorio, el bloqueo de doble envío pasó a ser crítico y apareció la diferencia entre saldo disponible y saldo contable como una ambigüedad más |

Este hallazgo une las ambigüedades 2 y 3. Detalle en [DECISIONS: fondos insuficientes](./DECISIONS.md#3-fondos-insuficientes-422).

---

## 4. Errores

- **README vs. código.** El README describe el 422 con un formato de error estructurado; el código devuelve otra cosa. Se detectó porque le pedí a la IA leer el código y no solo la documentación. Consecuencia: el adapter traduce los errores por status, sin depender del texto que manda la API.
- **`npm install` falló** al instalar la API (`better-sqlite3` en Node 24 / Windows). La IA diagnosticó a partir del log de npm y propuso usar Node 22 LTS **en lugar de modificar la API**, que es la regla.
- **Dudas que la IA marcó como dudas.** Sobre el builder de tests de Vitest en Angular 20.3 y sobre los comandos de IA del CLI, no respondió de memoria: se verificaron en `node_modules`. El builder de Vitest figura como `[EXPERIMENTAL]` y por eso se descartó (ver [DECISIONS: herramientas](./DECISIONS.md#herramientas)).

---

## 5. Implementación

> Un registro por paso: **qué se pidió → qué generó la IA → qué cuestioné o se corrigió → cómo se verificó.**
>
> El modo de trabajo fue el mismo en todos los pasos: la IA escribe primero el test y lo corre en rojo, después el código y lo corre en verde; yo reviso cada archivo, pregunto lo que no entiendo y commiteo. Un paso = una rama = un PR.

### Paso 1: dominio

**`money.ts` (value object `Money`)**

| | |
|---|---|
| **Qué se pidió** | El value object en unidades menores, con parseo es-AR estricto, formato con `Intl` y conversión con el `amount` de la API. Con TDD: primero los tests |
| **Qué generó la IA** | Tests y código. Los tests se corrieron primero en rojo y después en verde |
| **Corrección por test** | La IA asumió que `Intl` en es-AR formatea el euro como `€ 10,00`. El test mostró `EUR 10,00`, que es lo que define CLDR para es-AR. Se ajustó la expectativa al comportamiento real en lugar de forzar el símbolo |
| **Lo que cuestioné** | La IA afirmó que, con el parseo estricto, un usuario "nunca manda un monto distinto del que quiso". Le di un contraejemplo: alguien de UK escribe `10.050` queriendo decir 10,05, y es-AR lo lee como 10.050. La IA lo reconoció: el parseo estricto reduce las malas interpretaciones pero no elimina las ambiguas |
| **Resultado** | Se agregó una vista previa del monto interpretado debajo del campo, y se documentó como mejora futura el formato según la región del usuario (ver [DECISIONS: dinero](./DECISIONS.md#dinero-value-object-propio-en-unidades-menores) y [No implementado](./DECISIONS.md#no-implementado-y-por-qué)) |
| **Verificación** | 28 tests de `money`, en verde |

**Resto del dominio (`balance`, `transfer-policy`, `polling-policy`, `transaction`, `errors`)**

| | |
|---|---|
| **Qué se pidió** | Un archivo por vez, con TDD, y revisión de cada uno antes de seguir |
| **Qué generó la IA** | Tests y código de cada archivo, y una lista de diferencias con lo planificado (ver [DECISIONS: qué cambió al implementar](./DECISIONS.md#qué-cambió-al-implementar)) |
| **Lo que cuestioné** | • **Portabilidad de los tests:** pregunté por qué los specs dependían de Jasmine. La IA admitió que la afirmación de DECISIONS ("migrar sería casi solo configuración") no era del todo cierta, y desde ahí los specs usan solo lo común a Jasmine, Jest y Vitest. <br>• **`signedAmount`:** pregunté para qué servía si la API calcula los saldos. La IA reconoció que nadie la usaba y que lo que la lista necesita es solo saber si suma o resta: se reemplazó por `isCredit`. <br>• **Nombres:** pedí explicación de *unidades menores* y *ledger*; *ledger* se sumó al glosario |
| **Lo que encontré yo** | Preguntando si el saldo disponible contaba como el bonus *optimistic updates* (no cuenta: es conservador, no optimista), surgió el único lugar donde sí es seguro aplicarlo: la edición de categoría y descripción, que no toca dinero. Quedó como decisión (ver [DECISIONS: qué se puede editar](./DECISIONS.md#qué-se-puede-editar)) |
| **Verificación** | 107 tests en verde. El dominio no importa Angular ni RxJS (chequeado sobre los imports) |


### Paso 2: aplicación e infraestructura

| | |
|---|---|
| **Qué se pidió** | Los ports, los DTOs, los mappers y `mapApiError`; después los adapters (HTTP, sesión, reloj), el interceptor y el composition root; por último los casos de uso. En tres partes, cada una revisada antes de seguir |
| **Qué generó la IA** | Tests y código de cada parte. Propuso los ports como clases abstractas en lugar del `InjectionToken` planificado, y que los casos de uso devuelvan el resultado como dato en lugar de lanzar (ver [DECISIONS: qué cambió](./DECISIONS.md#aplicación-e-infraestructura)) |
| **Lo que cuestioné** | • **`for (;;)` en `TrackTransfer`:** pregunté si era un bug. La IA explicó que el loop termina porque `nextPollStep` siempre devuelve "terminado" o "agotado", pero reconoció que con una configuración inválida (intervalo o límite ≤ 0) nunca terminaría. Se agregó esa validación en el dominio, con tests. <br>• **Conceptos:** dónde quedan los *ports* y los *adapters* en la estructura, si el polling cuenta como caso de uso, y por qué la app no necesita un proxy (la API tiene CORS abierto). Las respuestas quedaron reflejadas en [ARCHITECTURE](./ARCHITECTURE.md#vocabulario) |
| **Correcciones** | Errores del código generado que encontraron el compilador o la revisión: un tipo de categoría que no estrechaba en los mappers, un test de paginación que necesitaba esperar una vuelta más del event loop y una expresión condicional sin sentido en un repositorio |
| **Verificación** | Las respuestas reales de la API, consultadas con `curl`, coinciden con los DTOs. Tests en verde |

### Paso 3: login y sesión

| | |
|---|---|
| **Qué se pidió** | Login, guards, sesión y barra superior |
| **Qué generó la IA** | Además de lo pedido, señaló tres riesgos y los resolvió con tests: un loop login ↔ inicio después de que el interceptor limpia la sesión por un 401 (los guards miran el token, no solo el usuario cargado); un *open redirect* con el `returnUrl` (`safeReturnUrl` acepta solo rutas internas); y qué hacer si validar la sesión falla por la red (se deja entrar) |
| **Lo que revisé** | Las tres decisiones; quedaron documentadas en [DECISIONS: sesión](./DECISIONS.md#sesión) |
| **Verificación** | Tests de guards, de la página de login y de `safeReturnUrl`, y prueba manual |

### Paso 4: cuentas

| | |
|---|---|
| **Qué se pidió** | La pantalla de cuentas con el disponible como número principal |
| **Qué generó la IA** | `AccountsStore` con refresco automático mientras hay pendientes, y la pantalla con estados de carga, error, vacío y "saldo negativo" |
| **Lo que cuestioné** | Qué es un *store*, si en Angular es un servicio. La explicación (es un servicio cuyo rol es el estado de pantalla, el *presenter* liviano de Clean) quedó en el [vocabulario de ARCHITECTURE](./ARCHITECTURE.md#vocabulario) |
| **Correcciones** | Dos tests mal planteados por la IA: uno no consideraba que el reloj falso avanza solo, y otro normalizaba también el espacio duro que pone `Intl` |
| **Verificación** | 208 tests en verde y prueba manual contra la API |

### Paso 5: movimientos

| | |
|---|---|
| **Qué se pidió** | El listado con filtros en la URL, búsqueda con debounce y paginación |
| **Qué generó la IA** | Los filtros como funciones puras (de la URL a la consulta y de vuelta), las filas armadas con las reglas del dominio y el store. Agregó estados que el plan no tenía: página inexistente y cuenta inexistente en la URL |
| **Correcciones** | Tres tests mal escritos por la IA, no del código: una expectativa que no consideraba un filtro activo, un espacio común en lugar del espacio duro de `Intl` y un test que no disparaba la detección de cambios después de navegar |
| **Pendiente que quedó abierto** | La IA marcó que el listado no se refrescaba solo con transferencias pendientes y propuso resolverlo en el paso 7, donde nacen. Se cerró ahí |
| **Verificación** | 248 tests en verde y prueba manual: recargar con filtros mantiene la vista |

### Paso 6: alta y edición de movimientos

| | |
|---|---|
| **Qué se pidió** | El alta de ingresos y gastos, y la edición optimista de categoría y descripción |
| **Qué generó la IA** | El diálogo de alta con la vista previa del monto, `categoriesFor` en el dominio (D13 estaba decidido pero no implementado) y la edición optimista con rollback |
| **Correcciones por test** | • **Accesibilidad:** el test mostró que `matInput` pisaba el `aria-invalid` del template, porque solo marca el campo si tiene un `FormControl`. Se agregó el control, solo para reflejar el error del dominio. <br>• **Un error que desaparecía:** al seguir escribiendo, el control se revalidaba y borraba el error aunque el mensaje no cambiara. La IA lo encontró al revisar su propio código y lo cubrió con un test |
| **Correcciones en la revisión** | Un aviso del compilador (NG8107) reveló un tipo que no admitía `null` cuando sí podía serlo; y la IA reemplazó una división con decimales en un template por el pipe de dinero antes de correr los tests |
| **Verificación** | 276 tests en verde y prueba manual: un gasto mayor al disponible no se envía y un doble click genera un solo `POST` |

### Paso 7: transferencia

| | |
|---|---|
| **Qué se pidió** | El flujo completo: formulario, confirmación, envío, seguimiento y resultado |
| **Qué generó la IA** | Reutilizó lo que ya existía con tests (`CreateTransfer`, `TrackTransfer`, `mergePending`, `isPossibleDuplicate`) y agregó el store con las fases del envío, el formulario con los errores por campo y la confirmación. Extrajo a un helper compartido el reflejo de errores del dominio en los controles, que ahora usan los dos formularios, y cerró el pendiente del paso 5 sin agregar otro timer |
| **Decisiones que tomó la IA y revisé** | No poner una moneda por defecto para otra persona; en la confirmación, "Cancelar" primero y con el foco; no afirmar "no se debitó dinero" en una transferencia fallida, porque la API nunca emite ese estado y no se puede verificar (ver [DECISIONS: qué cambió](./DECISIONS.md#transferencia)) |
| **Verificación** | 305 tests en verde, incluidos los tres caminos de la prueba manual del plan, y la prueba manual contra la API |

### Documentación

Durante la implementación decidí **no actualizar los documentos en cada paso**: la IA fue anotando los cambios a documentar, y al terminar se aplicaron todos juntos en una rama aparte. Los borradores los redactó la IA a partir de esas notas, del código y del historial de commits; la revisión final es mía.

---

## 6. Lo que no le delegué a la IA

- **La primera lectura.** El análisis de la consigna y de la API lo hice yo antes de usar la IA; ella partió de ese contexto.
- **Las decisiones de producto.** La IA presentó opciones y recomendó; la elección y su justificación son mías.
- **La verificación.** Ningún hallazgo sobre la API se usó sin probarlo, y ningún paso de código se commitea sin revisar el diff y probarlo.
- **Los criterios.** Por ejemplo, para elegir la librería de componentes fijé un criterio de eficiencia temporal y "baja polución del resultado"; la IA propuso Angular Material justificándolo con las decisiones que necesitan esos componentes y acotándolo a la capa de UI.
- **La forma de los documentos.** La IA redactó los borradores con una estructura y contenido iniciales, que luego pasaron por una fase final de análisis y corrección de mi parte.
- **La arquitectura.** La IA descartó en un principio Clean Architecture como incompatible con hexagonal; se corrigió: son compatibles, y la arquitectura final usa las dos (ver [ARCHITECTURE](./ARCHITECTURE.md#estilo-elegido)).
