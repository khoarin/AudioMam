import { z } from 'zod';
import {
  EDL_VERSION,
  FADE_CURVES,
  LEVEL_MAX_DB,
  LEVEL_MIN_DB,
  SEGMENT_COLORS,
  SEGMENT_GAIN_MAX_DB,
  SEGMENT_GAIN_MIN_DB,
  SEGMENT_NAME_MAX,
  SOURCE_KINDS,
  STRETCH_MAX,
  STRETCH_MIN,
} from './engine/edlModel';

/**
 * Zod schemas for the Editor feature (Sprint 15, feature 023). Two roles:
 *  - `edlDocumentSchema` validates the client-owned EDL envelope at the network boundary and on
 *    load of a stored envelope (defense against a corrupt document — surfaced as a load error).
 *  - `editSchema` / `editSummarySchema` validate the `/api/editor/edits` responses.
 * The envelope shape mirrors the pure engine (`engine/edlModel.ts`) and data-model §3; all time
 * values are integer sample frames.
 */

// Envelope v5 (Sprint 19): a segment-relative cue point, stored as a point in the source's frames.
export const markerSchema = z.object({
  frameInSource: z.number().int().min(0),
  name: z.string().max(SEGMENT_NAME_MAX).optional(),
});

export const segmentSchema = z
  .object({
    id: z.string().min(1),
    sourceFileId: z.string().min(1),
    sourceInFrames: z.number().int().min(0),
    sourceOutFrames: z.number().int().min(1),
    positionFrames: z.number().int().min(0),
    // Envelope v2 (Sprint 16): reversible stereo phase fix; optional for v1 back-compat.
    polarityInverted: z.boolean().optional(),
    // Envelope v4 (Sprint 18): per-segment label / palette color / lock flag; optional for v1–v3 back-compat.
    name: z.string().max(SEGMENT_NAME_MAX).optional(),
    color: z.enum(SEGMENT_COLORS).optional(),
    locked: z.boolean().optional(),
    // Envelope v5 (Sprint 19): segment-relative markers; optional for v1–v4 back-compat.
    markers: z.array(markerSchema).optional(),
    // Envelope v6 (Sprint 21): per-segment level & time processing; optional for v1–v5 back-compat.
    // The fadeIn+fadeOut ≤ timeline-length cross-field rule lives in the engine (`validateEdl`),
    // consistent with how geometry invariants are enforced there rather than in Zod.
    gainDb: z.number().min(SEGMENT_GAIN_MIN_DB).max(SEGMENT_GAIN_MAX_DB).optional(),
    pan: z.number().min(-1).max(1).optional(),
    fadeInFrames: z.number().int().min(0).optional(),
    fadeOutFrames: z.number().int().min(0).optional(),
    stretch: z.number().min(STRETCH_MIN).max(STRETCH_MAX).optional(),
    // Envelope v7 (Sprint 22): crossfade + fade curve shapes and the source-kind discriminator;
    // optional for v1–v6 back-compat. The overlap-iff-crossfade invariant lives in the engine
    // (`validateEdl`), like the other geometry rules.
    crossfadeCurve: z.enum(FADE_CURVES).optional(),
    fadeInCurve: z.enum(FADE_CURVES).optional(),
    fadeOutCurve: z.enum(FADE_CURVES).optional(),
    sourceKind: z.enum(SOURCE_KINDS).optional(),
  })
  .refine((s) => s.sourceOutFrames > s.sourceInFrames, {
    message: 'sourceOutFrames must exceed sourceInFrames',
    path: ['sourceOutFrames'],
  });

export const trackSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().min(0),
  segments: z.array(segmentSchema),
  // Envelope v3 (Sprint 17): per-track default output/input levels in dB; optional for v1/v2 back-compat.
  outputLevelDb: z.number().min(LEVEL_MIN_DB).max(LEVEL_MAX_DB).optional(),
  inputLevelDb: z.number().min(LEVEL_MIN_DB).max(LEVEL_MAX_DB).optional(),
});

export const edlDocumentSchema = z.object({
  // Accept v1–v7 (Sprints 15–22); the engine upgrades v1–v6 → v7 on load.
  version: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(EDL_VERSION),
  ]),
  timeline: z.object({ sampleRate: z.number().int().positive() }),
  tracks: z.array(trackSchema),
});

export type EdlDocument = z.infer<typeof edlDocumentSchema>;

export const editSummarySchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(80),
  updatedAt: z.string(),
});

export const editSchema = editSummarySchema.extend({
  document: edlDocumentSchema,
  createdAt: z.string(),
});

export type EditSummary = z.infer<typeof editSummarySchema>;
export type Edit = z.infer<typeof editSchema>;
