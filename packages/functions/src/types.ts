/**
 * Function schema types for RayfinClient.
 *
 * AUTO-GENERATED — do not edit manually.
 * Re-generated automatically when function source files change.
 *
 * If this file is not updating automatically, run:
 *   rayfin dev functions apply
 *
 * The schema is a closed object type: only the function names listed
 * below are accepted by RayfinClient.functions.<name>.invoke(...).
 * Adding, renaming, or changing the signature of a udf.func() call
 * regenerates this file and surfaces type errors at every consumer.
 *
 * IMPORTANT: This file must NOT import any Node.js packages — it is
 * resolved by the frontend app's TypeScript compiler.
 */

export type AppFunctionsSchema = {
  startPipeline: {
    input: { subject: string; body: string; userEmail: string };
    output: string;
  };
  startApproval: {
    input: Record<string, never>;
    output: { message: string; pipelineId: string; jobInstanceId: string; pipelineUrl: string };
  };
  getApprovalStatus: {
    input: { jobInstanceId: string };
    output: string;
  };
  syncApprovalRuns: {
    input: Record<string, never>;
    output: { synced: number; failed: number };
  };
  getJoke: {
    input: { language: string; category: string };
    output: { ok: boolean; text: string; error: string };
  };
};
