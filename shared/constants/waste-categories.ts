export const WASTE_CATEGORIES = [
  'household_garbage',
  'plastic_waste',
  'construction_waste',
  'electronic_waste',
  'organic_waste',
  'medical_waste',
  'industrial_waste',
  'mixed_waste',
  'overflowing_bins',
  'illegal_dumping',
  'other',
] as const;

export type WasteCategory = (typeof WASTE_CATEGORIES)[number];

export type HazardLevel = 'standard' | 'elevated' | 'hazardous_authority_only';

export interface WasteCategoryMeta {
  key: WasteCategory;
  label: string;
  hazardLevel: HazardLevel;
  requiresAuthorityEscalation: boolean;
  volunteerEligible: boolean;
  safetyWarning: string;
  segregationHint: string;
}

export const WASTE_CATEGORY_METADATA: Record<WasteCategory, WasteCategoryMeta> = {
  household_garbage: {
    key: 'household_garbage',
    label: 'Household Garbage',
    hazardLevel: 'standard',
    requiresAuthorityEscalation: false,
    volunteerEligible: true,
    safetyWarning: 'Wear heavy-duty gloves and closed-toe shoes; do not compress unknown bags by hand.',
    segregationHint: 'Separate dry recyclables from wet organic fractions where municipal bins exist.',
  },
  plastic_waste: {
    key: 'plastic_waste',
    label: 'Plastic Waste',
    hazardLevel: 'standard',
    requiresAuthorityEscalation: false,
    volunteerEligible: true,
    safetyWarning: 'Watch for sharp broken fragments and contaminated containers.',
    segregationHint: 'Rinse-free PET/HDPE bottles and films go to dry plastic recovery partners.',
  },
  construction_waste: {
    key: 'construction_waste',
    label: 'Construction Waste',
    hazardLevel: 'elevated',
    requiresAuthorityEscalation: true,
    volunteerEligible: false,
    safetyWarning: 'Heavy debris, rebar, or dust hazards; coordinate municipal haulage instead of manual lifting.',
    segregationHint: 'Route concrete, brick, and inert rubble to C&D recycling facilities.',
  },
  electronic_waste: {
    key: 'electronic_waste',
    label: 'Electronic Waste',
    hazardLevel: 'elevated',
    requiresAuthorityEscalation: true,
    volunteerEligible: false,
    safetyWarning: 'Do not crush batteries, CRTs, or circuit boards; risk of toxic heavy-metal leaks.',
    segregationHint: 'Deliver intact e-waste to authorized e-waste collection centres.',
  },
  organic_waste: {
    key: 'organic_waste',
    label: 'Organic Waste',
    hazardLevel: 'standard',
    requiresAuthorityEscalation: false,
    volunteerEligible: true,
    safetyWarning: 'Use gloves and masks around decomposing food or garden waste.',
    segregationHint: 'Suitable for municipal composting or biogas units when free of plastic.',
  },
  medical_waste: {
    key: 'medical_waste',
    label: 'Medical Waste',
    hazardLevel: 'hazardous_authority_only',
    requiresAuthorityEscalation: true,
    volunteerEligible: false,
    safetyWarning: 'BIOHAZARD: Do NOT touch needles, dressings, or pharmaceutical waste. Report and keep clear.',
    segregationHint: 'Must be handled exclusively by licensed biomedical waste authorities.',
  },
  industrial_waste: {
    key: 'industrial_waste',
    label: 'Industrial Waste',
    hazardLevel: 'hazardous_authority_only',
    requiresAuthorityEscalation: true,
    volunteerEligible: false,
    safetyWarning: 'CHEMICAL / TOXIC RISK: Do NOT approach drums, sludges, or fumes. Escalate immediately.',
    segregationHint: 'Requires certified industrial hazmat containment and regulatory inspection.',
  },
  mixed_waste: {
    key: 'mixed_waste',
    label: 'Mixed Waste',
    hazardLevel: 'standard',
    requiresAuthorityEscalation: false,
    volunteerEligible: true,
    safetyWarning: 'Inspect visually before handling; watch for concealed glass or hazardous items.',
    segregationHint: 'Sort dry recyclables from residual landfill fractions where safe.',
  },
  overflowing_bins: {
    key: 'overflowing_bins',
    label: 'Overflowing Garbage Bins',
    hazardLevel: 'standard',
    requiresAuthorityEscalation: true,
    volunteerEligible: true,
    safetyWarning: 'Clear surrounding litter safely; notify municipality for bin emptying.',
    segregationHint: 'Bag perimeter waste separately and flag municipal pickup frequency.',
  },
  illegal_dumping: {
    key: 'illegal_dumping',
    label: 'Illegal Dumping',
    hazardLevel: 'elevated',
    requiresAuthorityEscalation: true,
    volunteerEligible: true,
    safetyWarning: 'Verify site safety and avoid private/restricted or steep roadside zones.',
    segregationHint: 'Document volume and origin indicators for municipal enforcement.',
  },
  other: {
    key: 'other',
    label: 'Other Waste',
    hazardLevel: 'elevated',
    requiresAuthorityEscalation: false,
    volunteerEligible: true,
    safetyWarning: 'Do not handle unidentified liquids, powders, or pressurized canisters.',
    segregationHint: 'Describe material clearly so moderators can route safely.',
  },
};

export function isHazardousCategory(category: WasteCategory): boolean {
  return WASTE_CATEGORY_METADATA[category].hazardLevel === 'hazardous_authority_only';
}
