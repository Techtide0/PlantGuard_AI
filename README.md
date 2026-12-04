# PlantGuard AI

A simulated chemical reactor with injectable faults, investigated by a team of AI agents whose every conclusion must be backed by traceable evidence and checked by a verifier that can reject it.

> **Decision support and simulation only.** PlantGuard never controls equipment and never invents operating limits. All data, limits and reference procedures are synthetic.

- **Live demo:** _add the deployed URL_
- **Demo video:** _add the video link_

![Dashboard](docs/dashboard.png)

## The idea

**Code does the math. The LLM does the reasoning. A verifier checks the LLM.**

Operators lose time during abnormal events working out what is wrong, what supports it, and what is still unknown. PlantGuard gives a shift engineer a fast, auditable first pass, not an autopilot.

Every claim an agent makes is a structured object `{ text, evidenceIds[], confidence, citedValues[] }`. The Verification Agent recomputes all evidence from the raw readings and rejects a claim that:

1. cites no evidence, or evidence that does not exist
2. quotes a number that matches no cited value (within rounding or 0.5%)
3. names, or recommends action on, a cause its fault signature rules out
4. recommends an action that is not worded exactly as in a cited reference

Rejected claims go back to the Diagnosis Agent for **one** retry, and the trace shows it. When a model is available it also reviews each rule-approved claim for wording the evidence does not support.

## Architecture

```mermaid
flowchart LR
  R[Sensor readings<br/>15 min window] --> M[Monitoring]
  M --> E[Engineering]
  E --> S[Fault scoring]
  S --> K[Knowledge]
  K --> D[Diagnosis]
  D --> V[Verification]
  V -- rejected claims, one retry --> D
  V --> P[Incident report]
```

| Stage | Kind | What it does |
|---|---|---|
| Monitoring | Code | Alerts against the configured normal bands: limit, deviation, trend, onset |
| Engineering | Code | Heat balance, cooling duty, inferred UA, margin, changes from design. Every item has an evidence ID |
| Fault scoring | Code | Ranks causes from fault signatures *before* any model sees the data |
| Knowledge | Retrieval | Reference chunks for the candidate causes from a synthetic library |
| Diagnosis | **Gemini**, rules as fallback | Explains the evidence and challenges the ranking as structured claims |
| Verification | Rules **+ Gemini review** | Recomputes everything, accepts or rejects each claim, flags risk and uncertainty |
| Orchestrator | Code | Sequencing, per-step timeouts, one retry loop, fallback, trace of what each agent received, produced and how long it took |

**Typed contracts.** Every agent boundary is a Zod schema ([src/schemas/](src/schemas/)): `Reading`, `Alert`, `Evidence`, `Claim`, `AgentResult`, `IncidentReport`. Agent output is validated before the next agent sees it, and the report schema refuses an accepted claim whose evidence is missing.

**Simulator in the browser, investigation on the server.** The reactor runs in the client as pure code. The server is stateless: it receives at most 200 validated readings, runs the pipeline, and streams each agent's result back over server-sent events. The Gemini key never leaves the server.

## Failure handling

| What goes wrong | What happens |
|---|---|
| Gemini returns 503 | One retry, then rule-based diagnosis. The trace marks Diagnosis **Degraded** with the reason |
| Rate limit or quota (429) | Rule-based fallback, marked degraded |
| A model step exceeds its timeout (12 s) | Aborted, rule-based fallback |
| The model returns invalid or truncated JSON | Zod rejects it, rule-based fallback |
| The model review fails | The rules' verdict stands, and the report says the model review was skipped |
| Supabase is down, slow (3 s) or not configured | The investigation and report are unaffected. The history list is hidden or shows "unavailable" |
| A visitor exceeds the model budget (6 runs a minute, 4 at once) | The investigation runs on rules alone and says why. It is not refused |
| Identical request within 10 minutes | Served from a response cache, sparing the free-tier quota |
| Invalid request body | HTTP 400 |
| No API key at all | The whole app still works in fallback mode |

The budget and the cache live in server memory, so on a multi-instance deployment each instance keeps its own: a safeguard, not a hard guarantee.

## The plant

A jacketed CSTR with an exothermic first-order reaction ([src/simulation/](src/simulation/), [src/engineering/](src/engineering/)):

```
V·ρ·Cp·dT/dt = F·ρ·Cp·(T_in − T) + (−ΔH)·r·V − Q_cool
dC_A/dt      = (F/V)·(C_A,in − C_A) − r
r            = A·exp(−Ea / (R·T))·C_A
Q_cool       = UA·(T − T_c)
UA           = UA_design·(F_c / F_c,design)^0.8·(1 − fouling)
```

- `T_c` is the mean of coolant inlet and outlet temperature, so cooling duty and `UA` can be recovered from sensor readings alone. Agents never see which fault is active.
- **Heat margin** is `Q_cool + Q_feed − Q_gen`, where `Q_feed` is the heat absorbed warming the feed. It is about zero at steady state and negative while the reactor heats up.
- Pressure follows a synthetic vapour-pressure curve of temperature.

| Scenario | Cause | Leaves 140–160 °C | Settles near |
|---|---|---|---|
| S1 Cooling pump degradation | Coolant flow 80 → 45 L/min over 5 min | 5–10 min | 180 °C |
| S2 Jacket fouling | 30% UA loss over 45 min | 20–40 min | 167 °C |
| S3 Feed surge | Feed 90 → 125 L/min over 3 min | 10–20 min | 166 °C |

S2 is found by the Engineering agent (UA below a clean jacket at the current flow) before any alarm fires. S3 has healthy cooling, so a "cooling failure" claim is ruled out and rejected. The excursions level off because reactant is depleted; the model does not reproduce an unbounded runaway.

## Run it

```bash
npm install
cp .env.example .env.local   # then add GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

Inject a fault, click **Investigate**, open the full report. Without a key the pipeline still runs and marks Diagnosis as degraded.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Server-side Gemini key ([get one](https://aistudio.google.com/apikey)) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Optional incident history. Run [supabase/schema.sql](supabase/schema.sql) once. Server-side only |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-3.5-flash-lite` |
| `GEMINI_THINKING_LEVEL` | Optional. Defaults to `minimal` (fastest). `off` for a model without the setting |

| Command | What it does |
|---|---|
| `npm test` | 155 unit and integration tests |
| `npm run check` | Lint, type check and tests |
| `npm run build` | Production build |

## Tests

The simulator, the calculations, the schemas, every verifier rule, the retry loop, fallback paths, the Gemini client and the budget are tested ([src/**/*.test.ts](src/)). The pipeline is run across five noise seeds for every scenario and checked to rank the right cause first. Model behaviour is tested with a fake Gemini, so no test needs a key or the network.

## Layout

| Folder | Contents |
|---|---|
| `src/schemas/` | Zod contracts |
| `src/engineering/` | Plant config, physics equations, design-point values, window statistics, fault-signature scoring |
| `src/simulation/` | Reactor model, fault scenarios, seeded sensor noise |
| `src/agents/` | Monitoring, Engineering, Knowledge, Diagnosis (rules) and Verification (rules) |
| `src/knowledge/` | Synthetic reference library |
| `src/llm/` | Gemini client, LLM diagnosis and LLM claim review |
| `src/orchestration/` | Sequencing, timeouts, fallback, retry loop, trace |
| `src/app/` | Dashboard (`/`), report page (`/report`), streaming `POST /api/investigate` |
| `src/components/`, `src/lib/` | Charts, trace, report and history views; SSE, request validation, report export, model budget, Supabase history |
| `supabase/` | The one-table schema for incident history |

## Limits

- Synthetic plant and library only. There is no real equipment, historian or procedure.
- Only three faults are modelled. Sensor faults are not diagnosed, and the report says so.
- The rule checks are exact; the model review is a judgement and can be wrong either way.
- History is one shared list for all visitors: there is no login. It keeps the newest 200 reports.
- Built for one plant. Multi-plant support, authentication and real equipment integration are out of scope.

![Incident report](docs/report.png)
