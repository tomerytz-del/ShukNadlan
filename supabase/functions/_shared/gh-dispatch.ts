// הפעלת workflow ב-GitHub Actions (workflow_dispatch) מפונקציית Edge.
// המימוש היחיד: dispatchReelWorkflow ב-reel-fallback.ts הוא עטיפה שלו. GH_DISPATCH_TOKEN, GH_REPO,
// והענף ב-GH_DISPATCH_REF (או GH_REEL_REF הישן, כדי שהגדרה קיימת לא תשתנה).
// ה-workflow מקבל רק מזהים, ואת הנתונים הוא שולף בעצמו עם סוד משלו - לא מחזיק service_role.

export async function dispatchWorkflow(file: string, inputs: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  const token = Deno.env.get("GH_DISPATCH_TOKEN");
  if (!token) return { ok: false, error: "gh_dispatch_not_configured" };
  const repo = Deno.env.get("GH_REPO") || "tomerytz-del/ShukNadlan";
  const ref = Deno.env.get("GH_DISPATCH_REF") || Deno.env.get("GH_REEL_REF") || "main";
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${file}/dispatches`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "shuknadlan-worker",
      },
      body: JSON.stringify({ ref, inputs }),
    });
    if (res.status === 204) return { ok: true };
    return { ok: false, error: `gh_${res.status}: ${(await res.text()).slice(0, 200)}` };
  } catch (err) {
    return { ok: false, error: `gh_network: ${(err as Error).message}` };
  }
}
