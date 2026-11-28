import { z } from 'zod';
import {
  DAMAGE_SEVERITIES,
  DAMAGE_TYPES,
  DATE_CONFIDENCES,
  INSURER_STATUSES,
  OVERLAP_OUTCOMES,
  ROLES,
  VEHICLE_COMPONENT_CODES,
  VEHICLE_SIDES,
} from './enums.js';

export const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(4).max(200),
  insurerId: z.string().uuid().optional(),
});

export const createInsurerSchema = z.object({
  legalName: z.string().min(2).max(160),
  displayName: z.string().min(2).max(100),
  code: z.string().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  walletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  contactEmail: z.string().email().max(255),
});

export const updateInsurerStatusSchema = z.object({
  status: z.enum(INSURER_STATUSES),
  reason: z.string().min(3).max(500),
});

export const registerVehicleSchema = z.object({
  vin: z.string().trim().min(11).max(17).regex(/^[A-HJ-NPR-Z0-9]+$/i, 'Invalid VIN format'),
  registrationPlate: z.string().trim().min(2).max(20),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.number().int().min(1980).max(2030),
  color: z.string().trim().min(1).max(40),
  ownerUserId: z.string().uuid().optional(),
  verificationMethod: z.enum(['synthetic_registry', 'document_check', 'dealer_attestation']).default('synthetic_registry'),
});

export const damageItemInputSchema = z.object({
  componentCode: z.enum(VEHICLE_COMPONENT_CODES),
  side: z.enum(VEHICLE_SIDES),
  locationDetail: z.string().trim().min(2).max(120),
  damageType: z.enum(DAMAGE_TYPES),
  severity: z.enum(DAMAGE_SEVERITIES),
  description: z.string().trim().min(5).max(1500),
  estimatedCostMinor: z.number().int().nonnegative().max(100_000_000).optional(),
});

export const createClaimSchema = z.object({
  vehicleId: z.string().uuid(),
  insurerId: z.string().uuid().optional(),
  incidentOccurredAt: z.string().datetime(),
  incidentTimezone: z.string().min(2).max(64).default('UTC'),
  dateConfidence: z.enum(DATE_CONFIDENCES).default('exact'),
  incidentLocationBand: z.string().trim().min(2).max(120),
  privateIncidentRef: z.string().trim().min(3).max(80),
  narrative: z.string().trim().min(10).max(4000),
  requestedAmountMinor: z.number().int().positive().max(100_000_000),
  currency: z.string().length(3).default('USD'),
  damageItems: z.array(damageItemInputSchema).min(1).max(20),
  submitImmediately: z.boolean().default(true),
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'returned_for_information']),
  reasonCode: z.string().trim().min(2).max(80),
  rationale: z.string().trim().min(5).max(2000),
  approvedAmountMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  currency: z.string().length(3).default('USD'),
});

export const recordPaymentSchema = z.object({
  paidAmountMinor: z.number().int().positive().max(100_000_000),
  currency: z.string().length(3).default('USD'),
  externalPaymentRef: z.string().trim().min(3).max(100),
  action: z.enum(['mark_paid', 'reverse', 'recover']).default('mark_paid'),
  reason: z.string().max(500).optional(),
});

export const updateRepairSchema = z.object({
  status: z.enum(['authorized', 'in_progress', 'completed', 'verified', 'disputed']),
  shopName: z.string().trim().min(2).max(120).optional(),
  invoiceReference: z.string().trim().min(2).max(80).optional(),
  invoiceAmountMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  currency: z.string().length(3).default('USD'),
  notes: z.string().max(1000).optional(),
});

export const resolveOverlapCaseSchema = z.object({
  outcome: z.enum(OVERLAP_OUTCOMES),
  rationale: z.string().trim().min(10).max(3000),
  isAppeal: z.boolean().default(false),
});

export const crossInsurerQuerySchema = z.object({
  vehicleRef: z.string().trim().min(6).max(128),
  purpose: z.string().trim().min(3).max(300),
});

export const requestDisclosureSchema = z.object({
  targetClaimId: z.string().uuid(),
  overlapCaseId: z.string().uuid().optional(),
  reason: z.string().trim().min(5).max(1000),
});

export const respondDisclosureSchema = z.object({
  approved: z.boolean(),
  scopeSummary: z.string().trim().min(3).max(500),
  expiresInHours: z.number().int().min(1).max(720).default(72),
});

export const createUserSchema = z.object({
  email: z.string().email().max(255),
  displayName: z.string().min(2).max(120),
  password: z.string().min(6).max(200),
  role: z.enum(ROLES),
  insurerId: z.string().uuid().nullable().optional(),
});

export const uploadEvidenceMetaSchema = z.object({
  ownerType: z.enum(['claim', 'assessment', 'repair']),
  ownerId: z.string().uuid(),
  visibilityClass: z
    .enum(['insurer_private', 'assessor_shared', 'consortium_summary_only', 'disclosed_to_requester'])
    .default('insurer_private'),
  caption: z.string().max(255).optional(),
});
