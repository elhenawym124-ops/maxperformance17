import React from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Building2, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useSuperAdminUsersController,
  SuperAdminUsersHeader,
  SuperAdminUsersTelemetry,
  SuperAdminUsersFilterBar,
  SuperAdminUsersTable,
  SuperAdminUserFormModal,
  SuperAdminUserDetailsModal,
  SuperAdminUserDeleteDialog,
} from "./super-admin-users";

const StaffCompanyAccess = React.lazy(() => import("./super-admin/StaffCompanyAccess"));

const SuperAdminUsersManagement: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "staff-access" ? "staff-access" : "users";
  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "staff-access") next.set("tab", "staff-access");
    else next.delete("tab");
    setSearchParams(next, { replace: true });
  };
  const {
    users,
    availableRoles,
    loading,
    rolesLoading,
    error,
    page,
    setPage,
    limit,
    totalPages,
    totalCount,
    filters,
    setFilters,
    searchInput,
    setSearchInput,
    editorMode,
    editingUser,
    detailsUser,
    setDetailsUser,
    pendingDeleteUser,
    setPendingDeleteUser,
    submitting,
    deleteLoading,
    formData,
    formErrors,
    filterCount,
    visibleFrom,
    visibleTo,
    userStats,
    fetchUsers,
    updateForm,
    openCreateDialog,
    openEditDialog,
    closeEditor,
    applySearch,
    clearFilters,
    handleSubmit,
    handleDelete,
  } = useSuperAdminUsersController();

  return (
    <div className="w-full space-y-4" dir="rtl">
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-4">
        <TabsList className="flex items-center gap-1 border-b border-border/60 pb-1 overflow-x-auto no-scrollbar bg-transparent h-auto p-0 justify-start w-full">
          <TabsTrigger
            value="users"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-border/80 text-muted-foreground hover:text-foreground"
          >
            <Users className="size-3.5" />
            <span>مستخدمو السوبر أدمن</span>
          </TabsTrigger>
          <TabsTrigger
            value="staff-access"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-border/80 text-muted-foreground hover:text-foreground"
          >
            <Building2 className="size-3.5" />
            <span>وصول الموظفين للشركات</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="users" className="space-y-4 outline-none">
          {/* Linear Top Header */}
          <SuperAdminUsersHeader
            totalCount={totalCount}
            page={page}
            totalPages={totalPages}
            loading={loading}
            onRefresh={() => void fetchUsers()}
            onCreateUser={openCreateDialog}
          />

          {error ? (
            <Alert variant="destructive" className="py-2.5">
              <AlertTriangle className="size-4" />
              <AlertTitle className="text-xs font-bold">تعذر تحميل البيانات</AlertTitle>
              <AlertDescription className="text-xs">{error}</AlertDescription>
            </Alert>
          ) : null}

          {/* Telemetry Strip */}
          <SuperAdminUsersTelemetry
            totalCount={totalCount}
            activeCount={userStats.active}
            superAdminsCount={userStats.superAdmins}
            limit={limit}
          />

          {/* Table Chassis Container */}
          <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
            {/* Filter Toolbar */}
            <SuperAdminUsersFilterBar
              searchInput={searchInput}
              onSearchInputChange={setSearchInput}
              onSearch={applySearch}
              filters={filters}
              onStatusChange={(status) => {
                setPage(1);
                setFilters((current) => ({
                  ...current,
                  isActive: status,
                }));
              }}
              filterCount={filterCount}
              onClearFilters={clearFilters}
            />

            {/* Table & Mobile Cards */}
            <div className="p-3 sm:p-4">
              <SuperAdminUsersTable
                users={users}
                loading={loading}
                totalCount={totalCount}
                page={page}
                totalPages={totalPages}
                limit={limit}
                visibleFrom={visibleFrom}
                visibleTo={visibleTo}
                onPageChange={setPage}
                onViewDetails={setDetailsUser}
                onEdit={openEditDialog}
                onDelete={setPendingDeleteUser}
              />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="staff-access" className="outline-none">
          <React.Suspense
            fallback={
              <div className="py-12 text-center text-xs text-muted-foreground">
                جاري تحميل صلاحيات وصول الموظفين...
              </div>
            }
          >
            <StaffCompanyAccess embedded />
          </React.Suspense>
        </TabsContent>
      </Tabs>

      {/* Create / Edit User Modal */}
      <SuperAdminUserFormModal
        open={editorMode !== null}
        editorMode={editorMode}
        formData={formData}
        formErrors={formErrors}
        availableRoles={availableRoles}
        rolesLoading={rolesLoading}
        submitting={submitting}
        onClose={closeEditor}
        onUpdateForm={updateForm}
        onSubmit={() => void handleSubmit()}
      />

      {/* User Details Modal */}
      <SuperAdminUserDetailsModal
        user={detailsUser}
        onClose={() => setDetailsUser(null)}
      />

      {/* Delete User Confirmation Alert */}
      <SuperAdminUserDeleteDialog
        user={pendingDeleteUser}
        deleting={deleteLoading}
        onClose={() => setPendingDeleteUser(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
};

export default SuperAdminUsersManagement;
