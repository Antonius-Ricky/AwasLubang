import type { ClassificationContext } from "@/lib/types";
import { getMockClassifierRules } from "@/lib/api/classify";
import type { ReactNode } from "react";

/**
 * DEV ONLY (visible while NEXT_PUBLIC_USE_MOCK is true): lists the filename
 * rules of the mock classifier so testers know how to name their photos.
 */
export function MockClassifierRules({ context, children }: { context: ClassificationContext; children?: ReactNode }) {
  const rules = getMockClassifierRules(context);
  if (!rules) return null;
  return (
    <details className="rounded-sign border-2 border-dashed border-muted bg-asphalt text-sm">
      <summary className="cursor-pointer px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider text-muted">
        Panel dev · aturan nama file classifier tiruan
      </summary>
      <div className="space-y-3 border-t border-dashed border-muted p-3">
        <p className="text-muted">Hasil ditentukan dari nama file (huruf besar/kecil diabaikan). Urutan dari atas = prioritas.</p>
        <table className="w-full text-left">
          <thead>
            <tr className="text-muted">
              <th scope="col" className="pb-1 pr-3 font-normal">Nama file mengandung</th>
              <th scope="col" className="pb-1 font-normal">Hasil</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.keywords} className="border-t border-line align-top">
                <td className="py-1.5 pr-3 font-mono text-xs text-ivory">{r.keywords}</td>
                <td className="py-1.5 text-ivory">{r.result}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {children}
      </div>
    </details>
  );
}
