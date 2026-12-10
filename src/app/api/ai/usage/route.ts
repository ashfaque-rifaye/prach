import { connection } from "next/server";
import { summaryAll } from "@/lib/ai/meter";

/** Token and cost report for every model call this server has made. No secrets. */

export async function GET() {
  await connection();
  return Response.json(await summaryAll());
}
