import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaces } from "@/hooks/use-workspaces";
import { useAuth } from "@/hooks/use-auth";
import { Plug, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/app/integrations")({
  head: () => ({
    meta: [
      { title: "Integrations — Sola" },
      { name: "description", content: "Connect workspace services and configure LinkedIn publishing for Sola workflows." },
      { property: "og:title", content: "Integrations — Sola" },
      { property: "og:description", content: "Connect workspace services and configure LinkedIn publishing for Sola workflows." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IntegrationsPage,
});

const CATALOG = [
  { kind: "slack", name: "Slack", desc: "Send messages and alerts" },
  { kind: "gmail", name: "Gmail", desc: "Send and receive email" },
  { kind: "sheets", name: "Google Sheets", desc: "Read and write rows" },
  { kind: "notion", name: "Notion", desc: "Sync pages and databases" },
  { kind: "stripe", name: "Stripe", desc: "Payments and customers" },
  { kind: "hubspot", name: "HubSpot", desc: "CRM contacts and deals" },
  { kind: "github", name: "GitHub", desc: "Issues, PRs, automations" },
  { kind: "linkedin", name: "LinkedIn", desc: "Publish posts through a workspace webhook" },
  { kind: "openai", name: "OpenAI", desc: "Direct OpenAI API access" },
  { kind: "anthropic", name: "Anthropic Claude", desc: "Connect Claude models" },
  { kind: "postgres", name: "Postgres", desc: "Direct SQL connection" },
];

function IntegrationsPage() {
  const { current } = useWorkspaces();
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: installed = [] } = useQuery({
    queryKey: ["integrations", current?.id],
    enabled: !!current,
    queryFn: async () => {
      const { data, error } = await supabase.from("integrations")
        .select("*").eq("workspace_id", current!.id);
      if (error) throw error;
      return data;
    },
  });

  const install = useMutation({
    mutationFn: async (kind: string) => {
      const item = CATALOG.find((c) => c.kind === kind)!;
      const { error } = await supabase.from("integrations").insert({
        workspace_id: current!.id, created_by: user!.id, name: item.name, kind, enabled: true,
      });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["integrations"] }); toast.success("Connected"); },
    onError: (e: any) => toast.error(e.message),
  });

  const toggle = useMutation({
    mutationFn: async (it: any) => {
      const { error } = await supabase.from("integrations").update({ enabled: !it.enabled }).eq("id", it.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integrations"] }),
  });

  const isInstalled = (kind: string) => installed.find((i: any) => i.kind === kind);

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrations</h1>
        <p className="text-sm text-muted-foreground mt-1">Connect external apps and AI providers.</p>
      </div>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
        {CATALOG.map((c) => {
          const inst = isInstalled(c.kind);
          return (
            <div key={c.kind} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-muted"><Plug className="h-4 w-4" /></span>
                {inst && <span className="text-[10px] uppercase tracking-wider text-emerald-600 inline-flex items-center gap-1"><Check className="h-3 w-3" /> Installed</span>}
              </div>
              <h3 className="mt-3 font-semibold text-sm">{c.name}</h3>
              <p className="text-xs text-muted-foreground mt-1">{c.desc}</p>
              <div className="mt-3">
                {inst ? (
                  <button onClick={() => toggle.mutate(inst)} className="text-xs rounded-md border border-border px-3 py-1.5 hover:bg-muted">
                    {inst.enabled ? "Disable" : "Enable"}
                  </button>
                ) : (
                    <button onClick={() => install.mutate(c.kind)} className="text-xs inline-flex items-center gap-1 rounded-md bg-foreground text-background px-3 py-1.5">
                    <Plus className="h-3 w-3" /> {c.kind === "linkedin" ? "Add webhook" : "Connect"}
                  </button>
                )}
              </div>
              {c.kind === "linkedin" && inst && <LinkedInWebhookSetup integration={inst} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function readWebhookUrl(config: unknown): string {
  if (!config || typeof config !== "object" || Array.isArray(config)) return "";
  const value = (config as Record<string, unknown>)["webhook_url"];
  return typeof value === "string" ? value : "";
}

function LinkedInWebhookSetup({ integration }: { integration: { id: string; config: unknown } }) {
  const qc = useQueryClient();
  const savedUrl = readWebhookUrl(integration.config);
  const [url, setUrl] = useState(savedUrl);

  useEffect(() => setUrl(savedUrl), [integration.id, savedUrl]);

  const save = useMutation({
    mutationFn: async () => {
      const cleanUrl = url.trim();
      if (cleanUrl) {
        let parsed: URL;
        try { parsed = new URL(cleanUrl); } catch { throw new Error("Enter a valid HTTPS webhook URL."); }
        if (parsed.protocol !== "https:") throw new Error("The publishing webhook must use HTTPS.");
      }
      const config = integration.config && typeof integration.config === "object" && !Array.isArray(integration.config)
        ? integration.config as Record<string, unknown>
        : {};
      const { error } = await supabase.from("integrations").update({
        config: { ...config, webhook_url: cleanUrl } as never,
      }).eq("id", integration.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      toast.success("LinkedIn webhook saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="mt-4 border-t border-border pt-3 space-y-2">
      <label className="text-xs font-medium" htmlFor={`linkedin-webhook-${integration.id}`}>Publishing webhook</label>
      <input
        id={`linkedin-webhook-${integration.id}`}
        type="url"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        placeholder="https://…"
        className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs"
      />
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        The endpoint receives post text, an image URL or image prompt, and the requested publish time. It must handle LinkedIn access and scheduled delivery.
      </p>
      <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Saving…" : "Save webhook"}
      </Button>
    </div>
  );
}
