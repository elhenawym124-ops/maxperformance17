import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Send } from "lucide-react";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

interface SandboxAgent {
  id?: string;
  agentId?: string;
  name?: string;
  label?: string;
}

export default function AgentTestTab({ companyId }: { companyId: string }) {
  const { t: t2 } = useTranslation();
  const [agents, setAgents] = useState<SandboxAgent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState("");
  const [message, setMessage] = useState("");
  const [response, setResponse] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!companyId) return;
    (async () => {
      try {
        const res = await fetch(buildApiUrl(`ai-sandbox/agents?companyId=${encodeURIComponent(companyId)}`), {
          headers: tokenManager.createAuthHeaders(),
        });
        const data = await res.json();
        if (data.success) setAgents(data.agents || []);
      } catch {
        // Sandbox agent list is optional; the tab still renders a manual selector.
      }
    })();
  }, [companyId]);

  const handleSend = async () => {
    if (!selectedAgent || !message.trim()) return;
    setLoading(true); setResponse("");
    try {
      const res = await fetch(buildApiUrl("ai-sandbox/chat"), {
        method: "POST",
        headers: { ...tokenManager.createAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: selectedAgent,
          message: message.trim(),
          companyId,
        }),
      });
      const data = await res.json();
      setResponse(data.reply || data.response || data.message || JSON.stringify(data, null, 2));
    } catch (err) { setResponse("Error: " + (err instanceof Error ? err.message : String(err))); }
    finally { setLoading(false); }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl" dir="rtl">
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground">{t2("aiHub.test.agent", "الوكيل المستهدف:")}</label>
        <select value={selectedAgent} onChange={(e) => setSelectedAgent(e.target.value)}
          className="h-9 rounded-lg border border-border/80 bg-background px-3 text-xs min-w-[220px] text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary">
          <option value="">{t2("aiHub.test.selectAgent", "-- اختر الوكيل --")}</option>
          {agents.map((a) => (
            <option key={a.id || a.agentId} value={a.id || a.agentId}>
              {a.name || a.label || a.agentId}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground">{t2("aiHub.test.message", "رسالة التجربة:")}</label>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)}
          className="w-full h-24 rounded-lg border border-border/80 bg-background p-3 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary leading-relaxed"
          placeholder={t2("aiHub.test.messagePlaceholder", "اكتب رسالة لمحاكاة رد الوكيل...")} />
      </div>
      <button onClick={handleSend} disabled={loading || !selectedAgent || !message.trim()}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors shadow-xs active:scale-97 cursor-pointer">
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        {t2("aiHub.test.send", "إرسال واستقبال الرد")}
      </button>
      {response && (
        <div className="rounded-xl border border-border/80 bg-card p-4 shadow-xs">
          <pre className="whitespace-pre-wrap font-sans text-xs text-foreground leading-relaxed" dir="auto">{response}</pre>
        </div>
      )}
    </div>
  );
}
