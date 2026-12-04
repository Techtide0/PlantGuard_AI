# PlantGuard AI

A simulated chemical reactor with injectable faults, investigated by a team of AI agents whose conclusions must be backed by traceable evidence.

> Decision support and simulation only. PlantGuard never controls equipment. All data and operating limits are synthetic.

**Status:** the investigation pipeline runs end to end, with Gemini for diagnosis and review when `GEMINI_API_KEY` is set, and rule-based fallback otherwise. The live dashboard, streaming API and report page are in place. Incident history (Supabase) is not built.

## Run

```bash
npm install
npm test
npm run dev
```

## Layout

| Folder | Contents |
|---|---|
| `src/schemas/` | Zod contracts: readings, alerts, evidence, claims, agent results, incident report |
| `src/engineering/` | Plant config (synthetic), physics equations, design-point values, window statistics, fault-signature scoring |
| `src/simulation/` | Jacketed CSTR, fault scenarios, seeded sensor noise |
| `src/agents/` | Monitoring, Engineering, Knowledge, Diagnosis (rule-based) and Verification (rules) |
| `src/knowledge/` | Synthetic reference library |
| `src/app/` | Dashboard (`/`), report page (`/report`) and the streaming `POST /api/investigate` route |
| `src/components/` | Charts, stat tiles, agent trace and report view |
| `src/lib/` | SSE helpers, request validation and the Markdown report export |
| `src/llm/` | Gemini client (server side, cached), LLM diagnosis and LLM claim review |
| `src/orchestration/` | Sequencing, timeouts, fallback, one retry loop and the trace |

## Pipeline

```mermaid
flowchart LR
  R[Sensor readings] --> M[Monitoring]
  M --> E[Engineering]
  E --> S[Fault scoring]
  S --> K[Knowledge]
  K --> D[Diagnosis]
  D --> V[Verification]
  V -- rejected claims, one retry --> D
  V --> P[Incident report]
```

## Verification rules

The verifier recomputes all evidence from the raw readings and rejects a claim that:

- cites no evidence, or evidence that does not exist
- quotes a number that matches no cited value (within rounding or 0.5%)
- names or recommends action on a cause its fault signature rules out
- recommends an action that is not worded exactly as in a cited reference

When a model is available, it also reviews each rule-approved observation and cause for wording the evidence does not support. If that review fails, the rules' verdict stands and the trace marks verification degraded.

Set `GEMINI_API_KEY` in `.env.local`. `GEMINI_MODEL` optionally overrides the default model. Gemini runs with a minimal thinking level for speed; set `GEMINI_THINKING_LEVEL` to another level, or `off` for a model that does not support the setting.

## Model

```
V·ρ·Cp·dT/dt = F·ρ·Cp·(T_in − T) + (−ΔH)·r·V − Q_cool
dC_A/dt      = (F/V)·(C_A,in − C_A) − r
r            = A·exp(−Ea / (R·T))·C_A
Q_cool       = UA·(T − T_c)
UA           = UA_design·(F_c / F_c,design)^0.8·(1 − fouling)
```

- `T_c` is the mean of coolant inlet and outlet temperature, so cooling duty and `UA` can be recovered from sensor readings alone.
- **Heat margin** is `Q_cool + Q_feed − Q_gen`, where `Q_feed` is the heat absorbed warming the feed. It is about zero at steady state and negative while the reactor is heating up.
- Pressure follows a synthetic vapour-pressure curve of temperature.

## Scenarios

Approximate noise-free behaviour from the design point (150 °C, 5.0 bar), in simulated minutes after injection.

| Scenario | Cause | Leaves 140–160 °C | Settles near |
|---|---|---|---|
| S1 Cooling pump degradation | Coolant flow 80 → 45 L/min over 5 min | 5–10 min | 180 °C |
| S2 Jacket fouling | 30% UA loss over 45 min | 20–40 min | 167 °C |
| S3 Feed surge | Feed 90 → 125 L/min over 3 min | 10–20 min | 166 °C |

The excursions level off because reactant is depleted. The model does not reproduce an unbounded runaway.
