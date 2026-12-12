import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  Copy,
  Eye,
  ExternalLink,
  FileEdit,
  FileText,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { apiClient } from "../../../services/apiClient";
import { AgencyProposal } from "./types";
import { formatDate } from "../dashboard/format";
import { AgencyProposalEditorModal } from "./components/AgencyProposalEditorModal";
import { AgencyProposalCreateDialog } from "./components/AgencyProposalCreateDialog";
import {
  AgencyEmptyState,
  AgencyFilterBar,
  AgencyList,
  AgencySurface,
  AgencySurfaceHeader,
  AgencyToneChip,
  ROW,
  Tone,
} from "../dashboard/ui/AgencySurface";

const STATUS_META: Record<AgencyProposal["status"], { label: string; tone: Tone }> = {
  DRAFT: { label: "مسودة", tone: "neutral" },
  READY: { label: "جاهزة", tone: "primary" },
  SENT: { label: "مُرسلة", tone: "warning" },
  VIEWED: { label: "تمت المشاهدة", tone: "primary" },
  ACCEPTED: { label: "معتمدة", tone: "success" },
};

export const AgencyProposalsTab: React.FC = () => {
  const [proposals, setProposals] = useState<AgencyProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editingProposal, setEditingProposal] = useState<AgencyProposal | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [agencyInfo, setAgencyInfo] = useState<{
    name: string;
    subdomain: string;
    customDomain?: string | null;
  }>({ name: "", subdomain: "" });

  const fetchProposals = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: {
          proposals: AgencyProposal[];
          agencyInfo?: { name: string; subdomain: string; customDomain?: string | null };
        };
      }>("/agency/proposals");
      if (res.data?.success) {
        setProposals(res.data.data?.proposals || []);
        if (res.data.data?.agencyInfo) setAgencyInfo(res.data.data.agencyInfo);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل تحميل قائمة العروض والخطط.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProposals();
  }, []);

  const getPublicUrl = (slug: string) => {
    const { hostname, origin } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${origin}/proposal/${slug}?subdomain=${agencyInfo.subdomain || hostname.split(".")[0]}`;
    }
    const customDomain = agencyInfo.customDomain?.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const host = customDomain || `${agencyInfo.subdomain || hostname.split(".")[0]}.maxp.online`;
    return `https://${host}/proposal/${slug}`;
  };

  const copyLink = (slug: string) => {
    navigator.clipboard.writeText(getPublicUrl(slug));
    toast.success("تم نسخ رابط الخطة");
  };

  const shareWhatsApp = (proposal: AgencyProposal) => {
    const url = getPublicUrl(proposal.slug);
    const text = `تحياتي ${proposal.contactPerson || proposal.clientName}،\nخطة النمو والتشغيل لـ ${proposal.clientName} جاهزة للمعاينة:\n${url}`;
    const targetPhone = proposal.phone ? `20${proposal.phone.replace(/^0+/, "")}` : "";
    const waUrl = targetPhone
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank");
  };

  const deleteProposal = async (proposal: AgencyProposal) => {
    if (!window.confirm(`حذف خطة "${proposal.clientName}"؟`)) return;
    try {
      const res = await apiClient.delete<{ success: boolean }>(`/agency/proposals/${proposal.id}`);
      if (res.data?.success) {
        toast.success("تم حذف الخطة");
        setProposals((prev) => prev.filter((item) => item.id !== proposal.id));
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل حذف الخطة");
    }
  };

  const counts = useMemo(
    () => ({
      all: proposals.length,
      accepted: proposals.filter((item) => item.status === "ACCEPTED").length,
      active: proposals.filter((item) => item.status === "SENT" || item.status === "VIEWED").length,
      draft: proposals.filter((item) => item.status === "DRAFT" || item.status === "READY").length,
    }),
    [proposals],
  );

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return proposals.filter((proposal) => {
      const matchesQuery =
        !normalized ||
        proposal.clientName?.toLowerCase().includes(normalized) ||
        proposal.title?.toLowerCase().includes(normalized) ||
        proposal.contactPerson?.toLowerCase().includes(normalized);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "accepted" && proposal.status === "ACCEPTED") ||
        (statusFilter === "active" &&
          (proposal.status === "SENT" || proposal.status === "VIEWED")) ||
        (statusFilter === "draft" &&
          (proposal.status === "DRAFT" || proposal.status === "READY"));
      return matchesQuery && matchesStatus;
    });
  }, [proposals, query, statusFilter]);

  return (
    <AgencySurface aria-label="عروض وخطط النمو">
      <AgencySurfaceHeader
        icon={<FileText className="size-4" />}
        title="عروض وخطط النمو"
        count={proposals.length}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchProposals}
              disabled={loading}
              aria-label="تحديث العروض"
              className="h-9 w-9 px-0"
            >
              <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="h-9 text-xs font-black active:scale-[0.97]"
            >
              <Plus className="size-4 ms-1" />
              خطة جديدة
            </Button>
          </>
        }
      >
        {proposals.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-3.5 sm:px-5 py-2.5 border-b border-border/60">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="بحث بالعميل أو اسم الخطة"
              aria-label="بحث في العروض"
              className="h-9 text-xs w-full sm:max-w-[260px]"
            />
            <AgencyFilterBar
              aria-label="تصفية العروض بالحالة"
              value={statusFilter}
              onChange={setStatusFilter}
              variant="inline"
              options={[
                { value: "all", label: "الكل", count: counts.all },
                { value: "active", label: "قيد التفاوض", count: counts.active },
                { value: "accepted", label: "معتمدة", count: counts.accepted },
                { value: "draft", label: "مسودات", count: counts.draft },
              ]}
            />
          </div>
        )}
      </AgencySurfaceHeader>

      {loading ? (
        <div className="py-16 text-center">
          <div className="size-7 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      ) : visible.length === 0 ? (
        <AgencyEmptyState
          icon={<FileText className="size-9" />}
          title={proposals.length === 0 ? "لا توجد عروض بعد" : "لا يوجد عرض مطابق للبحث أو التصفية"}
          action={
            proposals.length === 0 ? (
              <Button onClick={() => setCreateOpen(true)} className="h-10 text-xs font-black">
                <Plus className="size-4 ms-1" />
                خطة جديدة
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                }}
                className="h-10 text-xs font-bold"
              >
                مسح التصفية
              </Button>
            )
          }
        />
      ) : (
        <AgencyList>
          {visible.map((proposal) => {
            const meta = STATUS_META[proposal.status] || STATUS_META.DRAFT;
            return (
              <li key={proposal.id} className={`${ROW} flex-col sm:flex-row sm:items-center`}>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-foreground truncate">
                      {proposal.clientName}
                    </span>
                    <AgencyToneChip tone={meta.tone}>{meta.label}</AgencyToneChip>
                    {proposal.industry && (
                      <span className="text-[11px] text-muted-foreground truncate">
                        {proposal.industry}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{proposal.title}</p>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-mono tabular-nums truncate">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="size-3" aria-hidden="true" />
                      {formatDate(proposal.createdAt)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="size-3" aria-hidden="true" />
                      {proposal.viewsCount || 0}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{proposal.packages?.length || 0} باقات</span>
                    <span aria-hidden="true">·</span>
                    <span>{proposal.auditItems?.length || 0} فجوات</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0 w-full sm:w-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingProposal(proposal);
                      setEditorOpen(true);
                    }}
                    className="h-10 sm:h-8 px-2 text-xs font-bold gap-1"
                  >
                    <FileEdit className="size-3.5" aria-hidden="true" />
                    تعديل
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyLink(proposal.slug)}
                    className="h-10 sm:h-8 px-2 text-xs font-bold gap-1"
                  >
                    <Copy className="size-3.5" aria-hidden="true" />
                    نسخ
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => shareWhatsApp(proposal)}
                    aria-label="مشاركة عبر واتساب"
                    className="h-10 sm:h-8 w-10 sm:w-8 px-0 text-success"
                  >
                    <MessageCircle className="size-4" />
                  </Button>
                  <a
                    href={getPublicUrl(proposal.slug)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="فتح الخطة"
                    className="inline-flex items-center justify-center size-10 sm:size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteProposal(proposal)}
                    aria-label="حذف الخطة"
                    className="h-10 sm:h-8 w-10 sm:w-8 px-0 text-destructive hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </AgencyList>
      )}

      <AgencyProposalEditorModal
        open={editorOpen}
        onOpenChange={setEditorOpen}
        proposal={editingProposal}
        onSaved={(updated) => {
          setProposals((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          if (editingProposal?.id === updated.id) setEditingProposal(updated);
        }}
      />

      <AgencyProposalCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        templates={proposals}
        onCreated={fetchProposals}
      />
    </AgencySurface>
  );
};
