import { PLANT_CONFIG } from "@/engineering/plant-config";
import type { CauseId } from "@/schemas/claim";

/** What a fault can change. Sensors never report `fouling` directly. */
export interface Disturbance {
  feedFlowLMin: number;
  coolantFlowLMin: number;
  /** Fraction of heat-transfer capacity lost to fouling, 0 to 1. */
  fouling: number;
}

export interface FaultDefinition {
  id: CauseId;
  label: string;
  /** Minutes for the fault to ramp from onset to full strength. */
  rampMin: number;
  /** Applies the fault at a given strength (0 to 1). */
  apply(base: Disturbance, strength: number): Disturbance;
}

const { design } = PLANT_CONFIG;

const ramp = (from: number, to: number, strength: number) => from + (to - from) * strength;

export const FAULTS: Record<CauseId, FaultDefinition> = {
  cooling_pump_degradation: {
    id: "cooling_pump_degradation",
    label: "S1 Cooling pump degradation",
    rampMin: 5,
    apply: (base, s) => ({
      ...base,
      coolantFlowLMin: ramp(design.coolantFlowLMin, 45, s),
    }),
  },
  jacket_fouling: {
    id: "jacket_fouling",
    label: "S2 Jacket fouling",
    rampMin: 45,
    apply: (base, s) => ({ ...base, fouling: ramp(0, 0.3, s) }),
  },
  feed_surge: {
    id: "feed_surge",
    label: "S3 Feed surge",
    rampMin: 3,
    apply: (base, s) => ({
      ...base,
      feedFlowLMin: ramp(design.feedFlowLMin, 125, s),
    }),
  },
};
