# Arquitectura

> Diseño definido **antes de implementar** y actualizado al terminar: los nombres de carpetas, archivos y funciones son los reales. Lo que cambió respecto del plan está en [DECISIONS: qué cambió al implementar](./DECISIONS.md#qué-cambió-al-implementar). Las decisiones de producto que esta arquitectura encapsula están en [`DECISIONS.md`](./DECISIONS.md).

---

## Objetivo

La consigna valora que la lógica de negocio sea:

- **Desacoplada:** que no dependa del framework de UI ni de los detalles de la API;
- **Testeable:** que se pueda probar sin levantar la UI ni la API real;
- **Mantenible:** que se pueda cambiar sin romper todo.

Y que las decisiones sobre los tres puntos ambiguos estén en un solo lugar, no repartidas por los componentes.

En una app de dinero esto tiene además un motivo propio: las reglas que protegen el saldo del usuario (disponible, monedas, doble envío) son las que más importa poder testear de forma aislada y las que menos deberían depender de un componente.

---

## Estilo elegido

**Ports & Adapters (arquitectura hexagonal)**, organizada con las capas de Clean Architecture, **sin toda su ceremonia**: no hay presenters ni un boundary por caso de uso.

La regla central es una sola: **las dependencias apuntan hacia adentro.** El dominio está aislado: no conoce Angular, ni HTTP, ni la API; la UI y la API son detalles que se conectan desde afuera.

**Alternativas descartadas:**

| Alternativa | Por qué se descartó |
|---|---|
| Servicios Angular clásicos (componentes + servicios con `HttpClient`) | Es lo más rápido, pero mezcla las reglas de dinero con HTTP y con el framework. No se podría testear la lógica sin Angular ni cambiar de framework sin reescribirla |
| Clean Architecture completa | Overkill: presenters, view models y un boundary por caso de uso son demasiada ceremonia para el tamaño de la app |
| Feature-Sliced Design | Organiza bien por feature, pero no impone por sí solo que la lógica de negocio sea independiente del framework, que es lo que pide la consigna |

---

## Vocabulario

| Término | Qué es en este proyecto |
|---|---|
| **Dominio** | Reglas de negocio en TypeScript puro: dinero, saldo disponible, políticas de transferencia y de polling, errores. Sin imports de Angular, RxJS ni HTTP |
| **Caso de uso** | Una acción del usuario (`CreateTransfer`, `ListAccounts`…). Orquesta las reglas del dominio y los ports. También es TS puro |
| **Aplicación** | La capa `application/` (casos de uso y ports), no la app entera. La app completa es la suma de todas las capas |
| **Port** | Un contrato que define lo que la aplicación necesita del exterior (`TransfersRepository`, `Scheduler`…). Es una **clase abstracta**: así sirve también como token de inyección de Angular sin que `application/` importe nada de Angular. No sabe cómo se implementa |
| **Adapter** | La implementación concreta de un port: `HttpTransfersRepository` habla con la API; un fake en memoria lo reemplaza en los tests |
| **Store** | Estado de UI de una feature, con Signals: un servicio de Angular (`providedIn: 'root'`) cuyo rol es guardar y exponer el estado de pantalla. Llama a los casos de uso y expone lo que muestran los componentes. No contiene reglas de negocio. Cumple el rol de *presenter* o *view model* de Clean, en versión liviana |
| **Composition root** | El único lugar donde se decide qué adapter implementa cada port: `app.config.ts` |

---

## Capas y dependencias

```mermaid
flowchart LR
  subgraph UI["features/ + shared/ui/ (Angular, Material, Signals)"]
    C[Componentes] --> S[Stores]
  end
  subgraph APP["application/ (TS puro)"]
    UC[Casos de uso]
    P[Ports]
  end
  subgraph DOM["domain/ (TS puro)"]
    D[Money, balance, políticas, errores]
  end
  subgraph INF["infrastructure/ (Angular, HttpClient, RxJS)"]
    A[Adapters HTTP, mappers, interceptor, session store, scheduler]
  end

  S --> UC
  UC --> D
  UC --> P
  A -. implementa .-> P
  A --> D
```

| Capa | Puede depender de | No puede depender de |
|---|---|---|
| `domain/` | Nada | Angular, RxJS, HTTP, el formato de la API |
| `application/` | `domain/` | Angular, RxJS, HTTP |
| `infrastructure/` | `domain/`, `application/` (para implementar los ports), Angular, RxJS | `features/` |
| `features/`, `shared/ui/` | `application/`, `domain/` (tipos y formato), Angular, Material | `infrastructure/` (salvo a través de la inyección) |

**Angular Material vive solo en `features/` y `shared/ui/`.** Cambiar de librería de componentes no toca la lógica.

---

## Estructura

```text
ui/src/app/
  domain/
    money.ts                    Money { minor, currency }, parseMoney (es-AR estricto), formatMoney, conversión con el amount de la API
    balance.ts                  pendingLegOf, summarizeBalance (saldo, disponible, en proceso, por acreditar), mergePending
    transfer-policy.ts          validateTransfer, validateTransaction, checkFunds (regla de fondos), política de moneda, isPossibleDuplicate
    polling-policy.ts           nextPollStep
    transaction.ts              canEdit, validateMetadataEdit, categoriesFor, isCredit, classifyTransferLeg
    errors.ts                   DomainError, SendOutcome (aceptado / rechazado / desconocido)
    account.ts                  Account
  application/
    ports/                      AuthGateway, AccountsRepository, TransactionsRepository, TransfersRepository,
                                SessionStore, Scheduler, AccountDirectory, OperationFailed
    use-cases/                  Login, Logout, RestoreSession, ListAccounts, ListTransactions, CreateTransaction,
                                UpdateTransactionMetadata, CreateTransfer, TrackTransfer; Result y SingleFlight
    testing/fakes.ts            Adapters falsos y reloj falso para los tests
  infrastructure/
    http/                       Http*Repository, HttpAuthGateway, DTOs, mappers, api-error.mapper, auth.interceptor, http-call
    session/                    BrowserSessionStore (sessionStorage, con respaldo en memoria)
    scheduler/                  BrowserScheduler (setTimeout real)
    directory/                  UnavailableAccountDirectory
  features/
    auth/                       Login, guards, AuthStore, safeReturnUrl
    shell/                      Barra superior y navegación
    accounts/                   Cuentas con disponible; AccountsStore
    transactions/               Listado con filtros, alta y edición; TransactionsStore
    transfer/                   Formulario, confirmación y seguimiento; TransferStore
  shared/ui/                    MoneyPipe, mensajes de error y de reglas, textos del paginador, mirrorDomainError
  app.config.ts                 Composition root
  app.routes.ts                 Rutas con lazy loading y guards
```

---

## Ports

**Entrada** (lo que la UI puede pedir): los casos de uso mismos, sin una interfaz aparte, que sería parte de la ceremonia que se dejó afuera.

`Login`, `Logout`, `RestoreSession`, `ListAccounts`, `ListTransactions`, `CreateTransaction`, `UpdateTransactionMetadata`, `CreateTransfer`, `TrackTransfer`.

Los casos de uso **no lanzan excepciones**: devuelven el resultado como dato (`Result`, o `SubmitResult` en los envíos: inválido / ocupado / aceptado / rechazado / desconocido). El store decide qué mostrar sin `try/catch`.

**Salida** (lo que la aplicación necesita del exterior):

| Port | Para qué | Adapter real | En los tests |
|---|---|---|---|
| `AuthGateway` | Login y validación de sesión | HTTP (`/auth/*`) | Fake |
| `AccountsRepository` | Cuentas y saldos | HTTP (`/accounts`) | Fake en memoria |
| `TransactionsRepository` | Listar, crear y editar movimientos | HTTP (`/transactions`) | Fake en memoria |
| `TransfersRepository` | Crear y consultar transferencias | HTTP (`/transfers`) | Fake en memoria |
| `SessionStore` | Guardar el token | `sessionStorage` (en memoria si no está disponible) | En memoria |
| `Scheduler` | Esperar entre consultas del polling y entre refrescos | `setTimeout` real | Reloj falso, sin esperas reales |
| `AccountDirectory` | Moneda de una cuenta ajena | Siempre responde "desconocida": la API no lo ofrece | Fake configurable |

Los ports son **clases abstractas** y se enlazan en `app.config.ts` (`{ provide: TransfersRepository, useClass: HttpTransfersRepository }`). El plan era una interfaz más un `InjectionToken` por port; la clase abstracta es tipo y token a la vez, con una pieza menos, y `application/` sigue sin importar Angular.

Los ports devuelven **`Promise`**, no `Observable`. RxJS queda como detalle de la infraestructura (`firstValueFrom` en el adapter) y el núcleo no depende de él. La excepción es `SessionStore`, que es sincrónico, como `sessionStorage`: así el interceptor y los guards leen el token sin esperar.

Los adapters rechazan con `OperationFailed(DomainError)`, nunca con un error HTTP. Cada request tiene un **timeout de 15 s**, que se trata como un error de red: en un envío, eso es un resultado *desconocido*.

`AccountDirectory` existe aunque hoy no tenga una implementación útil: si el backend agrega una búsqueda de destinatario, se cambia solo el adapter y la política de moneda pasa a usar la moneda verificada en lugar de la declarada (ver [DECISIONS: multimoneda](./DECISIONS.md#1-multimoneda)).

---

## Dónde se implementa cada ambigüedad

Responde la pregunta de la consigna: *¿cómo encapsulaste las decisiones de los tres puntos ambiguos? ¿En un solo lugar o repartidas?* Cada regla vive en **un** módulo del dominio; las demás capas solo la usan.

| Ambigüedad | Regla (dominio) | Orquestación (aplicación) | Borde (infraestructura) | UI |
|---|---|---|---|---|
| [1. Multimoneda](./DECISIONS.md#1-multimoneda) | `transfer-policy.ts` (`validateTransfer`, `hasCurrencyIncident`), `money.ts` (`CurrencyMismatchError`) | `CreateTransfer`: moneda verificada si se puede, detección del incidente en la respuesta | `AccountDirectory` (`UnavailableAccountDirectory`) | `transfer-page`: bloqueo en el campo, moneda declarada, aviso de incidente |
| [2. `pending` → `completed`](./DECISIONS.md#2-estado-asincrónico-pending--completed) | `polling-policy.ts` (`nextPollStep`), `errors.ts` (`SendOutcome`: aceptada / rechazada / desconocida) | `TrackTransfer` | `BrowserScheduler`, `GET /transfers/:id` | `TransferStore` (fases del envío), `AccountsStore` (refresco mientras hay pendientes), anuncio con `aria-live` |
| [3. Fondos insuficientes](./DECISIONS.md#3-fondos-insuficientes-422) | `balance.ts` (`summarizeBalance`, `pendingLegOf`, `mergePending`), `transfer-policy.ts` (`checkFunds`, regla única) | `ListAccounts` (orden de las consultas), `CreateTransfer` y `CreateTransaction` (validación y single-flight) | `api-error.mapper.ts` → `insufficient-funds` | Error en el campo monto, formulario conservado, disponible refrescado |

---

## Ejemplo: crear una transferencia

```mermaid
sequenceDiagram
  participant C as Componente
  participant S as TransferStore
  participant UC as CreateTransfer
  participant D as Dominio
  participant R as TransfersRepository (HTTP)
  participant T as TrackTransfer

  C->>S: submit(borrador), después de confirmar
  S->>UC: execute(borrador, disponible)
  UC->>UC: single-flight: ¿hay un envío en curso?
  UC->>D: validateTransfer(borrador, disponible)
  D-->>UC: violaciones (vacío = válido)
  UC->>R: create(transferencia)
  R-->>UC: aceptada (pending) / error mapeado (422, 404…) / desconocido
  UC-->>S: resultado
  S->>S: AccountsStore.addPending(pata de salida): el disponible baja ya
  S->>T: execute(id, AbortSignal)
  T->>D: nextPollStep(observación, tiempo)
  T->>R: get(id) hasta completed / failed / agotado
  T-->>S: estado final
  S-->>C: señal actualizada
```

El componente no sabe nada de saldos, monedas ni HTTP: llama al store y muestra lo que el store expone.

---

## Estado y errores

- **Estado:** cada feature tiene un store con **Signals**. El patrón es siempre el mismo: señales privadas escribibles, lectura pública con `asReadonly()` o `computed`, y métodos de acción que llaman a los casos de uso. Los componentes nunca escriben una señal. El saldo disponible lo calcula el dominio a partir de saldos y pendientes; nunca se guarda aparte. NgRx se descartó por excesivo para el tamaño de la app.
- **Respuestas viejas:** los stores numeran cada carga (`requestId`) y descartan la respuesta de una consulta superada por otra, por ejemplo al escribir en la búsqueda.
- **Formularios:** las reglas son del dominio. Los `FormControl` existen para que Material marque el campo como inválido (`aria-invalid`, `mat-error` asociado por `aria-describedby`): el error del dominio se refleja en el control con `mirrorDomainError`.
- **Errores:** la API devuelve errores con formatos distintos. Un único `mapApiError`, en la infraestructura, los traduce a una unión de errores de dominio (`validation`, `insufficient-funds`, `not-found`, `unauthorized`, `same-account`, `not-editable`, `network`, `unexpected`). Usa los mensajes conocidos de la API solo para distinguir casos que comparten status. Del adapter para adentro, nadie ve un status HTTP ni un body de la API.
- **Sesión:** un interceptor funcional agrega el token, solo a las URLs de la API y no al login. Ante un 401, limpia la sesión y redirige al login guardando a dónde iba (con `safeReturnUrl`, que solo acepta rutas internas).

---

## Testing por capa

| Capa | Cómo se testea | Necesita Angular | Necesita la API |
|---|---|---|---|
| Dominio | **TDD**, tests unitarios puros | No | No |
| Casos de uso | Con ports fake: single-flight, polling con reloj falso, manejo de errores | No | No |
| Infraestructura | Mappers y `mapApiError` con casos de la tabla de errores | Mínimo (`HttpClient` de testing, si hace falta) | No |
| Stores | Con los casos de uso reales sobre ports fake | `TestBed`, sin HTTP | No |
| UI | Tests de componente para los caminos críticos (bloqueo por fondos, doble envío, confirmación, filtros en la URL), más prueba manual contra la API | Sí | Los tests no (usan fakes); la prueba manual sí |

Los specs del dominio usan solo lo que comparten Jasmine, Jest y Vitest, para poder cambiar de runner sin tocarlos.

---

## Respuestas a las preguntas de la consigna

| Pregunta | Respuesta |
|---|---|
| ¿Los componentes de UI están libres de lógica de negocio? | Sí: muestran estado y delegan en los stores; los stores delegan en los casos de uso |
| ¿Podrías cambiar de librería de estado, o de framework, sin reescribir la lógica de negocio? | Sí: dominio y casos de uso son TS puro con ports `Promise`. Se reescriben los stores, los componentes y los adapters de Angular |
| ¿Se puede testear la lógica de forma aislada? | Sí: el dominio y los casos de uso se testean sin Angular, sin HTTP y sin timers reales |
| ¿Cómo encapsulaste las decisiones de los tres puntos ambiguos? | Cada una en un módulo del dominio (ver [la tabla](#dónde-se-implementa-cada-ambigüedad)) |

---

## Costos aceptados

- **Más archivos e indirección** que una app Angular clásica: un port y un adapter por recurso. Es el precio del desacoplamiento, y se mantiene acotado (sin presenters ni boundaries).
- **`Promise` en lugar de `Observable` en los ports:** se pierde la cancelación nativa de RxJS en el núcleo. Donde hace falta se resuelve afuera: el debounce de la búsqueda en el componente, el descarte de respuestas viejas en el store (`requestId`) y la cancelación del seguimiento con un `AbortSignal`.
- **`AccountDirectory` sin implementación útil hoy:** es una pieza que existe para un cambio de backend que todavía no ocurrió. Se justifica porque cuesta poco y hace visible el límite de la API.
