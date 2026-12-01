/** Values that follow from the plant's design point. */
import {
  coolantCapacityRate,
  feedSensibleHeat,
  heatGenerated,
  rateConstantPerMin,
} from "./equations";
import { PLANT_CONFIG } from "./plant-config";

const { reactor, reaction, coolant, design } = PLANT_CONFIG;

/** Concentration that holds steady at the design temperature and feed. */
export const DESIGN_CONCENTRATION_MOL_L =
  reaction.feedConcentrationMolL /
  (1 +
    rateConstantPerMin(design.reactorTempC) * (reactor.volumeL / design.feedFlowLMin));

/** Clean-jacket UA at design flow, chosen so the design point is a steady state. */
function designUA(): number {
  const duty =
    heatGenerated(design.reactorTempC, DESIGN_CONCENTRATION_MOL_L) -
    feedSensibleHeat(design.feedFlowLMin, design.feedTempC, design.reactorTempC);
  const capacity = coolantCapacityRate(design.coolantFlowLMin);
  const jacketMeanC = design.coolantInTempC + duty / (2 * capacity);
  return duty / (design.reactorTempC - jacketMeanC);
}

export const DESIGN_UA = designUA();

/** Expected UA for a coolant flow and a fraction of capacity lost to fouling. */
export function uaFor(coolantFlowLMin: number, fouling = 0): number {
  const flowRatio = coolantFlowLMin / design.coolantFlowLMin;
  return DESIGN_UA * flowRatio ** coolant.uaFlowExponent * (1 - fouling);
}
