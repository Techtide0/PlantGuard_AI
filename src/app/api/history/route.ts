import { connection } from "next/server";
import { historyFromEnv } from "@/lib/history/store";

/** Recent investigations. `configured: false` tells the page to hide the panel. */
export async function GET() {
  // History changes with every investigation, so never prerender or cache it.
  await connection();
  const store = historyFromEnv();
  if (!store) return Response.json({ configured: false, entries: [] });
  try {
    return Response.json({ configured: true, entries: await store.list() });
  } catch (error) {
    console.error("History list failed:", error);
    return Response.json({ configured: true, entries: [], error: "unavailable" }, { status: 502 });
  }
}
