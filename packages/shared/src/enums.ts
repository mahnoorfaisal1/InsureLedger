export const ROLES = [
  'platform_admin',
  'insurer_admin',
  'claims_officer',
  'approver',
  'vehicle_owner',
  'assessor',
] as const;
export type Role = (typeof ROLES)[number];

export const INSURER_STATUSES = ['pending', 'active', 'suspended', 'revoked'] as const;
export type InsurerStatus = (typeof INSURER_STATUSES)[number];

export const CLAIM_STATUSES = [
  'draft',
  'submitted',
  'screening',
  'assessment_pending',
  'under_review',
  'approved',
  'rejected',
  'returned_for_information',
  'payment_pending',
  'paid',
  'repair_in_progress',
  'repaired',
  'closed',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const CLAIM_ALLOWED_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  draft: ['submitted'],
  submitted: ['screening', 'returned_for_information'],
  screening: ['assessment_pending', 'under_review', 'returned_for_information'],
  assessment_pending: ['under_review', 'returned_for_information'],
  under_review: ['approved', 'rejected', 'returned_for_information'],
  returned_for_information: ['submitted', 'screening', 'under_review'],
  approved: ['payment_pending', 'repair_in_progress', 'closed'],
  rejected: ['closed'],
  payment_pending: ['paid', 'repair_in_progress'],
  paid: ['repair_in_progress', 'repaired', 'closed'],
  repair_in_progress: ['repaired', 'closed'],
  repaired: ['closed'],
  closed: [],
};

export function canTransitionClaimStatus(from: ClaimStatus, to: ClaimStatus): boolean {
  return CLAIM_ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export const VEHICLE_COMPONENT_CODES = [
  'FRONT_BUMPER',
  'REAR_BUMPER',
  'HOOD',
  'TRUNK_LID',
  'LEFT_FRONT_FENDER',
  'RIGHT_FRONT_FENDER',
  'LEFT_REAR_QUARTER',
  'RIGHT_REAR_QUARTER',
  'LEFT_FRONT_DOOR',
  'RIGHT_FRONT_DOOR',
  'LEFT_REAR_DOOR',
  'RIGHT_REAR_DOOR',
  'WINDSHIELD',
  'REAR_GLASS',
  'ROOF_PANEL',
  'LEFT_HEADLIGHT',
  'RIGHT_HEADLIGHT',
  'LEFT_TAILLIGHT',
  'RIGHT_TAILLIGHT',
  'CHASSIS_FRONT',
  'CHASSIS_REAR',
  'SUSPENSION_FRONT',
  'SUSPENSION_REAR',
  'ENGINE_BAY',
] as const;
export type VehicleComponentCode = (typeof VEHICLE_COMPONENT_CODES)[number];

export const VEHICLE_SIDES = ['front', 'rear', 'left', 'right', 'top', 'undercarriage', 'interior'] as const;
export type VehicleSide = (typeof VEHICLE_SIDES)[number];

export const DAMAGE_TYPES = [
  'dent',
  'scratch',
  'crack',
  'shatter',
  'crush',
  'structural_bend',
  'paint_transfer',
  'fire',
  'flood',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export const DAMAGE_SEVERITIES = ['minor', 'moderate', 'severe', 'total_loss'] as const;
export type DamageSeverity = (typeof DAMAGE_SEVERITIES)[number];

export const DATE_CONFIDENCES = ['exact', 'approximate_day', 'approximate_week'] as const;
export type DateConfidence = (typeof DATE_CONFIDENCES)[number];

export const OVERLAP_PRIORITIES = ['low', 'review_required', 'high_priority'] as const;
export type OverlapPriority = (typeof OVERLAP_PRIORITIES)[number];

export const OVERLAP_OUTCOMES = [
  'same_damage',
  'new_damage',
  'mixed_partial',
  'insufficient_evidence',
  'record_correction',
] as const;
export type OverlapOutcome = (typeof OVERLAP_OUTCOMES)[number];

export const INVESTIGATION_STATUSES = ['open', 'in_review', 'resolved', 'appealed'] as const;
export type InvestigationStatus = (typeof INVESTIGATION_STATUSES)[number];
