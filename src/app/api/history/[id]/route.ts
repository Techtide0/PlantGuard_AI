import { connection } from "next/server";
import { historyFromEnv } from "@/lib/history/store";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const store = historyFromEnv();
  if (!store) return Response.json({ error: "History is not configured" }, { status: 404 });
  try {
    const report = await store.get(id);
    return report
      ? Response.json(report)
      : Response.json({ error: "Report not found" }, { status: 404 });
  } catch (error) {
    console.error("History get failed:", error);
    return Response.json({ error: "History unavailable" }, { status: 502 });
  }
}
