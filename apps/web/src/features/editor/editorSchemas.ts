import { z } from 'zod';
import { EDL_VERSION } from './engine/edlModel';

/**
 * Zod schemas for the Editor feature (Sprint 15, feature 023). Two roles:
 *  - `edlDocumentSchema` validates the client-owned EDL envelope at the network boundary and on
 *    load of a stored envelope (defense against a corrupt document — surfaced as a load error).
 *  - `editSchema` / `editSummarySchema` validate the `/api/editor/edits` responses.
 * The envelope shape mirrors the pure engine (`engine/edlModel.ts`) and data-model §3; all time
 * values are integer sample frames.
 */

export const segmentSchema = z
  .object({
    id: z.string().min(1),
    sourceFileId: z.string().min(1),
    sourceInFrames: z.number().int().min(0),
    sourceOutFrames: z.number().int().min(1),
    positionFrames: z.number().int().min(0),
  })
  .refine((s) => s.sourceOutFrames > s.sourceInFrames, {
    message: 'sourceOutFrames must exceed sourceInFrames',
    path: ['sourceOutFrames'],
  });

export const trackSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().min(0),
  segments: z.array(segmentSchema),
});

export const edlDocumentSchema = z.object({
  version: z.literal(EDL_VERSION),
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
