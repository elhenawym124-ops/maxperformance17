import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Plus,
  MapPin,
  Phone,
  Clock,
  ExternalLink,
  Edit2,
  Trash2,
  Power,
  DoorOpen,
  RefreshCw,
} from "lucide-react";
import {
  educationBranchesService,
  EducationBranch,
} from "../../../services/educationBranchesService";
import { EducationBranchModal } from "./EducationBranchModal";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { EducationStatStrip } from "../education-management/EducationStatStrip";
import { EducationFilterBar } from "../education-management/EducationFilterBar";
import { EducationSegments } from "../education-management/EducationSegments";

export default function EducationBranchesPage() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [branches, setBranches] = useState<EducationBranch[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<EducationBranch | null>(null);
  const [branchToDelete, setBranchToDelete] = useState<EducationBranch | null>(null);

  const loadBranches = async () => {
    setLoading(true);
    try {
      const res = await educationBranchesService.getBranches();
      setBranches(res.data || []);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to load branches" : "تعذر تحميل قائمة الفروع"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranches();
  }, []);

  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      if (statusFilter === "ACTIVE" && !b.isActive) return false;
      if (statusFilter === "INACTIVE" && b.isActive) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const matchName = b.name.toLowerCase().includes(q);
      const matchCity = b.city?.toLowerCase().includes(q);
      const matchAddress = b.address?.toLowerCase().includes(q);
      const matchPhone = b.phone?.toLowerCase().includes(q);
      return matchName || matchCity || matchAddress || matchPhone;
    });
  }, [branches, search, statusFilter]);

  const metrics = useMemo(() => {
    const totalBranches = branches.length;
    let totalRooms = 0;
    let totalCapacity = 0;
    for (const b of branches) {
      const rooms = Array.isArray(b.classrooms) ? b.classrooms : [];
      totalRooms += rooms.length;
      for (const r of rooms) {
        totalCapacity += Number(r.capacity) || 0;
      }
    }
    return { totalBranches, totalRooms, totalCapacity };
  }, [branches]);

  const handleOpenAdd = () => {
    setEditingBranch(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (branch: EducationBranch) => {
    setEditingBranch(branch);
    setModalOpen(true);
  };

  const handleSave = async (data: Partial<EducationBranch>) => {
    if (editingBranch) {
      await educationBranchesService.updateBranch(editingBranch.id, data);
      toast.success(isEn ? "Branch updated successfully" : "تم تحديث بيانات الفرع بنجاح");
    } else {
      await educationBranchesService.createBranch(data);
      toast.success(isEn ? "New branch added successfully" : "تمت إضافة الفرع الجديد بنجاح");
    }
    await loadBranches();
  };

  const handleToggleStatus = async (branch: EducationBranch) => {
    try {
      await educationBranchesService.toggleBranchStatus(branch.id);
      toast.success(
        branch.isActive
          ? isEn
            ? "Branch deactivated"
            : "تم تعطيل الفرع مؤقتاً"
          : isEn
          ? "Branch activated"
          : "تم تفعيل الفرع بنجاح"
      );
      await loadBranches();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to update branch status" : "تعذر تعديل حالة الفرع"));
    }
  };

  const handleDelete = async () => {
    if (!branchToDelete) return;
    try {
      await educationBranchesService.deleteBranch(branchToDelete.id);
      toast.success(isEn ? "Branch deleted successfully" : "تم حذف الفرع بنجاح");
      setBranchToDelete(null);
      await loadBranches();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to delete branch" : "تعذر حذف الفرع"));
    }
  };

  return (
    <div className="w-full h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden font-sans" dir={isEn ? "ltr" : "rtl"}>
      <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-5 lg:p-6 pb-24 sm:pb-12">
        <EducationPageHeader
          tab="branches"
          actions={
            <>
              <button
                type="button"
                onClick={loadBranches}
                disabled={loading}
                title={isEn ? "Refresh" : "تحديث"}
                aria-label={isEn ? "Refresh" : "تحديث"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:h-9 sm:w-9"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>

              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? "Add branch" : "إضافة فرع"}</span>
              </button>
            </>
          }
        />

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <EducationStatStrip
            items={[
              { key: "branches", label: isEn ? "Branches" : "الفروع", value: metrics.totalBranches },
              { key: "rooms", label: isEn ? "Rooms" : "القاعات", value: metrics.totalRooms, tone: "success" },
              { key: "capacity", label: isEn ? "Capacity" : "السعة", value: metrics.totalCapacity },
            ]}
          />

          <div className="border-t border-border/70">
            <EducationFilterBar
              search={{
                value: search,
                onChange: setSearch,
                placeholder: isEn ? "Search by name, city, address or phone" : "بحث بالاسم، المدينة، العنوان أو الهاتف",
              }}
            />
          </div>

          <div className="border-t border-border/70 px-2.5 py-2 sm:px-3">
            <EducationSegments<"ALL" | "ACTIVE" | "INACTIVE">
              label={isEn ? "Branch status" : "حالة الفرع"}
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "ALL", label: isEn ? "All" : "الكل" },
                { value: "ACTIVE", label: isEn ? "Active" : "نشط" },
                { value: "INACTIVE", label: isEn ? "Inactive" : "متوقف" },
              ]}
            />
          </div>

          <div className="border-t border-border/70">
            {loading ? (
              <div className="divide-y divide-border/70">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="animate-pulse space-y-2.5 p-3 sm:px-4 sm:py-3.5">
                    <div className="h-4 w-1/3 rounded bg-muted" />
                    <div className="h-3.5 w-2/3 rounded bg-muted/70" />
                    <div className="h-3.5 w-1/2 rounded bg-muted/50" />
                  </div>
                ))}
              </div>
            ) : filteredBranches.length === 0 ? (
              <div className="space-y-3 px-4 py-10 text-center">
                <p className="text-xs text-muted-foreground">
                  {search.trim() || statusFilter !== "ALL"
                    ? isEn
                      ? "No matching branches"
                      : "لا توجد فروع مطابقة"
                    : isEn
                    ? "No branches yet"
                    : "لا توجد فروع مسجلة بعد"}
                </p>
                {!search.trim() && statusFilter === "ALL" ? (
                  <button
                    type="button"
                    onClick={handleOpenAdd}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{isEn ? "Add branch" : "إضافة فرع"}</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="grid grid-cols-1 [&>*]:border-border/70 [&>*+*]:border-t lg:grid-cols-2 lg:[&>*:nth-child(2)]:border-t-0 lg:[&>*:nth-child(even)]:border-s">
                {filteredBranches.map((branch) => {
                  const rooms = Array.isArray(branch.classrooms) ? branch.classrooms : [];
                  const branchCapacity = rooms.reduce((sum, r) => sum + (Number(r.capacity) || 0), 0);

                  return (
                    <div key={branch.id} className="space-y-2.5 p-3 transition-colors hover:bg-muted/20 sm:px-4 sm:py-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-bold text-foreground">{branch.name}</h2>
                            {branch.isActive ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
                                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                                {isEn ? "Active" : "نشط"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                                {isEn ? "Inactive" : "متوقف"}
                              </span>
                            )}
                          </div>
                          {branch.city ? (
                            <div className="text-xs font-medium text-muted-foreground">{branch.city}</div>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(branch)}
                            title={branch.isActive ? (isEn ? "Deactivate" : "تعطيل الفرع") : (isEn ? "Activate" : "تفعيل الفرع")}
                            aria-label={branch.isActive ? (isEn ? "Deactivate" : "تعطيل الفرع") : (isEn ? "Activate" : "تفعيل الفرع")}
                            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition-colors sm:h-8 sm:w-8 ${
                              branch.isActive
                                ? "text-success hover:bg-success/10"
                                : "text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(branch)}
                            title={isEn ? "Edit branch" : "تعديل بيانات الفرع"}
                            aria-label={isEn ? "Edit branch" : "تعديل بيانات الفرع"}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-8 sm:w-8"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setBranchToDelete(branch)}
                            title={isEn ? "Delete branch" : "حذف الفرع"}
                            aria-label={isEn ? "Delete branch" : "حذف الفرع"}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-destructive transition-colors hover:bg-destructive/10 sm:h-8 sm:w-8"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {branch.address ? (
                        <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                          <span className="line-clamp-2">{branch.address}</span>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <a
                          href={`tel:${branch.phone}`}
                          className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary"
                        >
                          <Phone className="h-3 w-3 text-primary" aria-hidden="true" />
                          <span className="font-mono tabular-nums" dir="ltr">{branch.phone}</span>
                        </a>

                        {branch.workingHours ? (
                          <div className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <Clock className="h-3 w-3 text-primary" aria-hidden="true" />
                            <span>{branch.workingHours}</span>
                          </div>
                        ) : null}

                        {branch.googleMapsUrl ? (
                          <a
                            href={branch.googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            <span>{isEn ? "Open in Google Maps" : "الموقع على الخريطة"}</span>
                          </a>
                        ) : null}
                      </div>

                      <div className="space-y-1.5 border-t border-border/50 pt-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                            <DoorOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            <span>{isEn ? "Rooms" : "القاعات"}</span>
                            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">({rooms.length})</span>
                          </span>
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {isEn ? "Capacity: " : "السعة: "}
                            <span className="font-mono tabular-nums">{branchCapacity}</span>
                            {isEn ? " seats" : " طالب"}
                          </span>
                        </div>

                        {rooms.length === 0 ? (
                          <div className="text-[11px] text-muted-foreground">
                            {isEn ? "No rooms registered" : "لا توجد قاعات مسجلة"}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {rooms.map((room) => (
                              <span
                                key={room.id}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                                  room.isActive
                                    ? "border-border/70 bg-muted/50 text-foreground"
                                    : "border-border/50 bg-muted/30 text-muted-foreground line-through"
                                }`}
                              >
                                <span>{room.name}</span>
                                <span className="text-[10px] text-muted-foreground">
                                  (<span className="font-mono tabular-nums">{room.capacity}</span> {isEn ? "seats" : "طالب"})
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <EducationBranchModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingBranch(null);
          }}
          onSave={handleSave}
          branch={editingBranch}
          isEn={isEn}
        />

        <ConfirmDialog
          open={!!branchToDelete}
          onCancel={() => setBranchToDelete(null)}
          onConfirm={handleDelete}
          title={isEn ? "Delete Branch" : "تأكيد حذف الفرع"}
          content={
            isEn
              ? `Are you sure you want to delete branch "${branchToDelete?.name}"? Any linked rooms will be removed.`
              : `هل أنت متأكد من رغبتك في حذف فرع "${branchToDelete?.name}"؟ سيتم حذف جميع القاعات التابعة له.`
          }
          confirmLabel={isEn ? "Delete Branch" : "نعم، حذف الفرع"}
          cancelLabel={isEn ? "Cancel" : "إلغاء"}
          confirmColor="error"
        />
      </div>
    </div>
  );
}
