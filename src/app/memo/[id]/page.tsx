import { Suspense } from "react";
import { MemoFromParams } from "./MemoView";

// Memos live in the viewer's IndexedDB, so the page renders on the client.
// The route param is read inside Suspense so the shell can prerender.
export default function MemoPage() {
  return (
    <Suspense fallback={null}>
      <MemoFromParams />
    </Suspense>
  );
}
