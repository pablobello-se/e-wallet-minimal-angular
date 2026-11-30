# e-wallet-minimal-angular

Solución al ejercicio **Frontend Developer 2026** de Greelow ([repo original](https://github.com/Greelow-LLC/frontend-exercise-2026)).

## Documentación inicial

- [`Ejercicio-Frontend-Developer.md`](./Ejercicio-Frontend-Developer.md) — consigna del ejercicio.
- [`mock-api/`](./mock-api) — API fintech chica (Node + TypeScript + Express + SQLite) que se le entrega al candidato junto con la consigna.

## Documentación de la solución / entregables

La documentación presentada es extensa, dado que la idea es justamente identificar, verificar, documentar y justificar todas las ambigüedades o puntos pobremente definidos (intencionalmente) a lo largo de toda la consigna, para posterior implementación de las soluciones a dichos puntos y/o ambigüedades. Dado que se está tratando con un sistema (si bien ficticio) de gestión de información financiera, el tratamiento cuidadoso y atento de la información es un aspecto central.

- [Instalación y ejecución](#instalación-y-ejecución) — instrucciones para levantar la API y la UI (requisito obligatorio).
- [`DECISIONS.md`](./docs/DECISIONS.md) — documentación de decisiones (requisito obligatorio).
- [`AI_NOTES.md`](./docs/AI_NOTES.md) — documentación del uso de IA generativa (requisito obligatorio).
- [`ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — documentación de decisiones de arquitectura (requisito opcional/bonus).

## Instalación y ejecución

**Requisitos:** Node 22 LTS (ver [`.nvmrc`](./.nvmrc)), npm y Google Chrome para los tests.

### 1. API (`mock-api`)

```bash
cd mock-api
npm install
npm run seed     # crea data.db con datos de ejemplo; correrlo de nuevo resetea la base
npm start        # http://localhost:3000
```

### 2. UI (`ui`)

En otra terminal, con la API corriendo:

```bash
cd ui
npm install
npx ng serve     # http://localhost:4200
```

### 3. Usuarios de prueba

| Email | Password | Cuentas |
|---|---|---|
| `demo@example.com` | `demo123` | ARS y USD |
| `test@example.com` | `test123` | ARS |
| `ana@example.com` | `ana123` | ARS |

`demo` tiene cuentas en dos monedas, lo que permite probar el bloqueo multimoneda. Las transferencias a otro usuario se prueban entre `demo` y `test` o `ana`.

### 4. Tests

```bash
cd ui
npm test -- --watch=false --browsers=ChromeHeadless
```

Para ver los mismos datos de partida en cada prueba, `npm run seed` en `mock-api` resetea la base.

### 5. Build

```bash
cd ui
npx ng build     # sale en ui/dist/
```

## Recorrido sugerido

Con `demo@example.com`, para ver en la app cómo se resolvió cada ambigüedad de la consigna:

| Qué probar | Cómo | Qué tiene que pasar |
|---|---|---|
| **Multimoneda** (ambigüedad 1) | Transferir → Desde "Cuenta Pesos" → Mis cuentas → "Cuenta Dolares" | Se bloquea antes de enviar, explicando por qué |
| Multimoneda hacia otra persona | Transferir → Otra persona → `acc-4` (Ana, ARS) declarando USD | Se bloquea: la moneda declarada no coincide con la de origen |
| Incidente de moneda | Desde "Cuenta Dolares" → Otra persona → `acc-3` (ARS) declarando USD | Se envía, y después avisa que la cuenta destino era en otra moneda |
| **`pending` → `completed`** (ambigüedad 2) | Transferir a `acc-4`, declarando ARS | "Procesando…" y, a los ~1,5 s, "Completada". En Cuentas, el monto pasa de "En proceso" al saldo solo |
| **Fondos insuficientes** (ambigüedad 3) | Un monto mayor al disponible | Se bloquea en el campo, sin enviar |
| Doble gasto | Dos transferencias seguidas que juntas superan el saldo | La segunda se bloquea: el disponible ya descuenta la primera, aunque siga en proceso |
| Doble envío | Doble click en "Transferir" (pestaña Network abierta) | Sale un solo `POST` |
| Edición optimista | Movimientos → "Editar" en un gasto → cambiar la descripción | El cambio se ve al instante. Con la API apagada, vuelve al valor anterior y avisa |
| Filtros en la URL | Filtrar en Movimientos y recargar la página, o usar "atrás" | Se mantiene la vista |

## Estructura

```text
mock-api/            API provista por la consigna (no se modifica)
ui/src/app/
  domain/            Reglas de negocio en TypeScript puro: dinero, saldo disponible, políticas
  application/       Casos de uso y ports (TypeScript puro)
  infrastructure/    Adapters: HTTP, sesión, reloj
  features/          Pantallas y stores (Angular, Material, Signals)
  shared/ui/         Piezas de UI compartidas
docs/                DECISIONS, ARCHITECTURE, AI_NOTES
```

El detalle de cada capa está en [`ARCHITECTURE.md`](./docs/ARCHITECTURE.md).
