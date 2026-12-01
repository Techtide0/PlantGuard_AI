# PlantGuard AI

A simulated chemical reactor with injectable faults, investigated by a team of AI agents whose conclusions must be backed by traceable evidence.

> Decision support and simulation only. PlantGuard never controls equipment. All data and operating limits are synthetic.

**Status:** schemas, simulator, shared physics and the Monitoring and Engineering agents are in place. The other agents, orchestration and UI are not built yet.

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
| `src/engineering/` | Plant config (synthetic), physics equations, design-point values, window statistics |
| `src/simulation/` | Jacketed CSTR, fault scenarios, seeded sensor noise |
| `src/agents/` | Monitoring (alerts against normal bands) and Engineering (heat balance and plant state), both code only |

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
