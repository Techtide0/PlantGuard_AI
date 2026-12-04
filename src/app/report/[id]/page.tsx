import { Suspense } from "react";
import { SavedReport } from "@/components/saved-report";

export default function SavedReportPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-ink-2">Loading the report…</p>}>
      <Loader params={params} />
    </Suspense>
  );
}

async function Loader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SavedReport id={id} />;
}
