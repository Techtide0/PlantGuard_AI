/** Knowledge Agent (retrieval): cause candidates → reference chunks. */
import { LIBRARY, LIBRARY_SOURCE, type Chunk } from "@/knowledge/library";
import type { CauseId } from "@/schemas/claim";
import type { KnowledgeOutput } from "@/schemas/outputs";

export const referenceEvidenceId = (chunkId: string) => `ref.${chunkId}`;

export function toReference(chunk: Chunk) {
  return {
    evidenceId: referenceEvidenceId(chunk.id),
    title: chunk.title,
    excerpt: chunk.excerpt,
    source: LIBRARY_SOURCE,
    causeIds: [...chunk.causeIds],
    actions: [...chunk.actions],
  };
}

/** Returns chunks for the candidates, most specific first. */
export function runKnowledge(candidates: CauseId[]): KnowledgeOutput {
  const references = LIBRARY.filter((c) => c.causeIds.some((id) => candidates.includes(id)))
    .sort((a, b) => a.causeIds.length - b.causeIds.length)
    .map(toReference);
  return {
    references,
    evidence: references.map((r) => ({
      id: r.evidenceId,
      kind: "reference" as const,
      label: r.title,
      inputIds: [],
    })),
  };
}
