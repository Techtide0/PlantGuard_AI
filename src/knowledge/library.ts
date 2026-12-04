/**
 * Synthetic reference library written for this simulation. It describes no real
 * plant or procedure, states no operating limits, and every action is a check or
 * an escalation for a person to carry out.
 */
import type { CauseId } from "@/schemas/claim";

export interface Chunk {
  id: string;
  causeIds: CauseId[];
  title: string;
  excerpt: string;
  actions: string[];
}

export const LIBRARY_SOURCE = "PlantGuard synthetic library";

export const LIBRARY: Chunk[] = [
  {
    id: "cooling-pump",
    causeIds: ["cooling_pump_degradation"],
    title: "Loss of coolant circulation",
    excerpt:
      "Falling coolant flow lowers heat transfer through the jacket. Temperature and pressure follow. Possible origins include pump wear, cavitation, a partly closed valve or a blocked strainer.",
    actions: [
      "Confirm the coolant flow reading against a second indication.",
      "Inspect the coolant pump, its suction strainer and the jacket supply valves.",
      "Ask the shift supervisor to review the standby coolant pump procedure.",
    ],
  },
  {
    id: "jacket-fouling",
    causeIds: ["jacket_fouling"],
    title: "Jacket heat-transfer fouling",
    excerpt:
      "Deposits on heat-transfer surfaces lower UA gradually while coolant flow stays normal. The drift is slow and can go unnoticed until temperature alarms.",
    actions: [
      "Trend the inferred UA over previous runs to confirm a gradual decline.",
      "Review coolant water treatment records and the jacket cleaning history.",
      "Raise a maintenance request to inspect the jacket surfaces.",
    ],
  },
  {
    id: "feed-surge",
    causeIds: ["feed_surge"],
    title: "Feed rate disturbance",
    excerpt:
      "A rise in feed flow supplies more reactant and raises heat generation. Cooling can be healthy and still be insufficient. Colder extra feed may cause a brief temperature dip first.",
    actions: [
      "Confirm the feed flow reading and check the upstream flow controller.",
      "Check upstream units for a change in transfer rate or valve position.",
      "Ask the shift supervisor to review the feed rate against the batch plan.",
    ],
  },
  {
    id: "temperature-excursion",
    causeIds: ["cooling_pump_degradation", "jacket_fouling", "feed_surge"],
    title: "Reactor temperature excursion",
    excerpt:
      "When heat generation exceeds heat removal the reactor heats up. Establish whether the excursion comes from lower removal or higher generation before drawing conclusions.",
    actions: [
      "Notify the shift supervisor and follow the site abnormal-situation procedure.",
      "Keep monitoring temperature, pressure and heat margin until they stabilise.",
    ],
  },
];
