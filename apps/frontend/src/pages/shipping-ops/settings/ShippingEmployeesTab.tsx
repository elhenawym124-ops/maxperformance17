import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Users,
  UserPlus,
  Search,
  Phone,
  Briefcase,
  Link2,
  Unlink,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  X,
  UserCheck,
} from 'lucide-react';
import { shippingOpsService, ShippingEmployeeItem } from '../../../services/shippingOpsService';

interface TeamMemberUser {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

export const ShippingEmployeesTab: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === 'en';

  const [employees, setEmployees] = useState<ShippingEmployeeItem[]>([]);
  const [teamUsers, setTeamUsers] = useState<TeamMemberUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal states
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<ShippingEmployeeItem | null>(null);
  const [linkingEmployee, setLinkingEmployee] = useState<ShippingEmployeeItem | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [saving, setSaving] = useState(false);

  // Form fields
  const [formData, setFormData] = useState({
    employeeCode: '',
    fullName: '',
    jobTitle: '',
    photoUrl: '',
    personalPhone: '',
    workPhone: '',
    hireDate: '',
    isActive: true,
  });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [empList, teamRes] = await Promise.allSettled([
        shippingOpsService.getEmployees({ search: search || undefined }),
        fetch('/api/v1/team/members', {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
          },
        }).then((r) => r.json()),
      ]);

      if (empList.status === 'fulfilled') {
        setEmployees(empList.value || []);
      }
      if (teamRes.status === 'fulfilled' && teamRes.value?.success) {
        setTeamUsers(teamRes.value.members || teamRes.value.data || []);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل تحميل قائمة الموظفين');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditingEmployee(null);
    setFormData({
      employeeCode: `EMP-${Math.floor(100 + Math.random() * 900)}`,
      fullName: '',
      jobTitle: isEn ? 'Courier Coordinator' : 'مسؤول استلام وشحن',
      photoUrl: '',
      personalPhone: '',
      workPhone: '',
      hireDate: new Date().toISOString().slice(0, 10),
      isActive: true,
    });
    setShowAddModal(true);
  };

  const openEdit = (emp: ShippingEmployeeItem) => {
    setEditingEmployee(emp);
    setFormData({
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      jobTitle: emp.jobTitle,
      photoUrl: emp.photoUrl || '',
      personalPhone: emp.personalPhone || '',
      workPhone: emp.workPhone || '',
      hireDate: emp.hireDate ? emp.hireDate.slice(0, 10) : '',
      isActive: emp.isActive,
    });
    setShowAddModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.employeeCode || !formData.fullName || !formData.jobTitle) {
      setError(isEn ? 'Required fields: Code, Name, Job Title' : 'الحقول المطلوبة: الكود، الاسم، والمسمى الوظيفي');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      if (editingEmployee) {
        await shippingOpsService.updateEmployee(editingEmployee.id, formData);
        setSuccessMsg(isEn ? 'Employee updated' : 'تم تحديث بيانات الموظف بنجاح');
      } else {
        await shippingOpsService.createEmployee(formData);
        setSuccessMsg(isEn ? 'Employee created' : 'تم إضافة الموظف الجديد بنجاح');
      }
      setShowAddModal(false);
      loadData();
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل حفظ بيانات الموظف');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(isEn ? 'Delete this employee record?' : 'هل أنت متأكد من حذف ملف الموظف؟')) return;
    try {
      await shippingOpsService.deleteEmployee(id);
      setSuccessMsg(isEn ? 'Employee deleted' : 'تم حذف ملف الموظف');
      loadData();
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل حذف الموظف');
    }
  };

  const handleLinkUser = async () => {
    if (!linkingEmployee) return;
    if (!selectedUserId) {
      setError(isEn ? 'Please select a user account' : 'يرجى اختيار حساب المستخدم للربط');
      return;
    }
    try {
      setSaving(true);
      await shippingOpsService.linkEmployeeUser(linkingEmployee.id, selectedUserId);
      setSuccessMsg(isEn ? 'Account linked' : 'تم ربط الموظف بحساب المستخدم');
      setLinkingEmployee(null);
      loadData();
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل ربط الحساب');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlinkUser = async (emp: ShippingEmployeeItem) => {
    try {
      await shippingOpsService.unlinkEmployeeUser(emp.id);
      setSuccessMsg(isEn ? 'Account unlinked' : 'تم إلغاء ربط الموظف بحساب المستخدم');
      loadData();
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل إلغاء الربط');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute start-3 top-2.5 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? 'Search employees by name, code, phone...' : 'بحث بالاسم، الكود، الهاتف، أو المسمى...'}
            className="w-full ps-9 pe-3 py-2 text-xs sm:text-sm border border-border dark:border-border rounded-lg bg-transparent focus:ring-1 focus:ring-primary"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={loading}
            className="p-2 border border-border dark:border-border rounded-lg hover:bg-muted dark:hover:bg-muted text-foreground dark:text-muted-foreground"
            title="تحديث"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-primary hover:bg-primary rounded-lg shadow-sm transition active:scale-95"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isEn ? 'Add Employee' : 'إضافة موظف جديد'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 dark:bg-destructive/15 border border-destructive dark:border-destructive text-destructive dark:text-destructive rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-success/10 dark:bg-success/15 border border-success dark:border-success text-success dark:text-success rounded-xl text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-right border-collapse">
            <thead>
              <tr className="bg-muted dark:bg-muted border-b border-border dark:border-border text-foreground dark:text-muted-foreground font-semibold">
                <th className="px-4 py-3 text-center w-12">#</th>
                <th className="px-4 py-3">{isEn ? 'Employee' : 'الموظف'}</th>
                <th className="px-4 py-3">{isEn ? 'Code' : 'الكود'}</th>
                <th className="px-4 py-3">{isEn ? 'Job Title' : 'المسمى الوظيفي'}</th>
                <th className="px-4 py-3">{isEn ? 'Phone' : 'الهاتف'}</th>
                <th className="px-4 py-3">{isEn ? 'Linked User' : 'حساب المنصة'}</th>
                <th className="px-4 py-3">{isEn ? 'Status' : 'الحالة'}</th>
                <th className="px-4 py-3 text-center">{isEn ? 'Actions' : 'إجراءات'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border dark:divide-border">
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    {loading ? (isEn ? 'Loading...' : 'جاري التحميل...') : (isEn ? 'No employees found' : 'لا يوجد موظفون مسجلون حالياً')}
                  </td>
                </tr>
              ) : (
                employees.map((emp, idx) => {
                  const linkedUser = teamUsers.find((u) => u.id === emp.userId);
                  return (
                    <tr key={emp.id} className="hover:hover:bg-muted dark:hover:bg-muted transition">
                      <td className="px-4 py-3 text-center font-mono text-muted-foreground">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {emp.photoUrl ? (
                            <img src={emp.photoUrl} alt={emp.fullName} className="w-8 h-8 rounded-full object-cover border border-border" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-primary/10 dark:bg-primary/15 text-primary dark:text-primary flex items-center justify-center font-bold text-xs">
                              {emp.fullName.slice(0, 2)}
                            </div>
                          )}
                          <span className="font-semibold text-foreground dark:text-muted-foreground">{emp.fullName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted dark:bg-muted text-foreground dark:text-muted-foreground font-bold">
                          {emp.employeeCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-foreground dark:text-muted-foreground">{emp.jobTitle}</td>
                      <td className="px-4 py-3 font-mono text-xs text-foreground dark:text-muted-foreground">
                        {emp.workPhone || emp.personalPhone || '…'}
                      </td>
                      <td className="px-4 py-3">
                        {emp.userId ? (
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-success/10 dark:bg-success/15 text-success dark:text-success border border-success dark:border-success">
                            <UserCheck className="w-3 h-3" />
                            <span>{linkedUser?.name || linkedUser?.email || 'مربوط'}</span>
                            <button
                              onClick={() => handleUnlinkUser(emp)}
                              className="text-muted-foreground hover:text-destructive me-1"
                              title="إلغاء الربط"
                            >
                              <Unlink className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setLinkingEmployee(emp);
                              setSelectedUserId('');
                            }}
                            className="inline-flex items-center gap-1 text-xs text-primary dark:text-primary hover:underline"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>{isEn ? 'Link User' : 'ربط بحساب'}</span>
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                            emp.isActive
                              ? 'bg-success/10 text-success dark:bg-success/15 dark:text-success'
                              : 'bg-muted text-foreground dark:bg-muted dark:text-muted-foreground'
                          }`}
                        >
                          {emp.isActive ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                          <span>{emp.isActive ? (isEn ? 'Active' : 'نشط') : (isEn ? 'Inactive' : 'معطل')}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => openEdit(emp)}
                            className="p-1 text-muted-foreground hover:text-primary dark:hover:text-primary transition"
                            title="تعديل"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(emp.id)}
                            className="p-1 text-muted-foreground hover:text-destructive dark:hover:text-destructive transition"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-5 w-full max-w-lg shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border dark:border-border pb-3">
              <h3 className="text-sm sm:text-base font-bold text-foreground dark:text-muted-foreground flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                <span>{editingEmployee ? (isEn ? 'Edit Employee' : 'تعديل بيانات الموظف') : (isEn ? 'New Employee' : 'إضافة موظف جديد')}</span>
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                    {isEn ? 'Employee Code *' : 'كود الموظف *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.employeeCode}
                    onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value.toUpperCase() })}
                    placeholder="EMP-001"
                    className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                    {isEn ? 'Full Name *' : 'الاسم بالكامل *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="أحمد محمد علي"
                    className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                  {isEn ? 'Job Title *' : 'المسمى الوظيفي *'}
                </label>
                <input
                  type="text"
                  required
                  value={formData.jobTitle}
                  onChange={(e) => setFormData({ ...formData, jobTitle: e.target.value })}
                  placeholder="مسؤول استلام / مندوب تسليم / مدير فرع"
                  className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                    {isEn ? 'Work Phone' : 'هاتف العمل'}
                  </label>
                  <input
                    type="text"
                    value={formData.workPhone}
                    onChange={(e) => setFormData({ ...formData, workPhone: e.target.value })}
                    placeholder="01012345678"
                    className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                    {isEn ? 'Personal Phone' : 'الهاتف الشخصي'}
                  </label>
                  <input
                    type="text"
                    value={formData.personalPhone}
                    onChange={(e) => setFormData({ ...formData, personalPhone: e.target.value })}
                    placeholder="01112345678"
                    className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                    {isEn ? 'Photo URL' : 'رابط الصورة'}
                  </label>
                  <input
                    type="url"
                    value={formData.photoUrl}
                    onChange={(e) => setFormData({ ...formData, photoUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-foreground dark:text-muted-foreground">
                    {isEn ? 'Hire Date' : 'تاريخ التعيين'}
                  </label>
                  <input
                    type="date"
                    value={formData.hireDate}
                    onChange={(e) => setFormData({ ...formData, hireDate: e.target.value })}
                    className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-1.5 text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="pt-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="rounded text-primary"
                  />
                  <span className="text-xs font-semibold text-foreground dark:text-muted-foreground">
                    {isEn ? 'Active Employee' : 'حساب الموظف نشط'}
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border dark:border-border">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 text-xs font-medium border border-border dark:border-border rounded-lg hover:bg-muted dark:hover:bg-muted"
                >
                  {isEn ? 'Cancel' : 'إلغاء'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-primary hover:bg-primary rounded-lg shadow-sm transition active:scale-95 disabled:opacity-50"
                >
                  {saving ? (isEn ? 'Saving...' : 'جاري الحفظ...') : (isEn ? 'Save Employee' : 'حفظ الموظف')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Account Modal */}
      {linkingEmployee && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-5 w-full max-w-md shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border dark:border-border pb-3">
              <h3 className="text-sm font-bold text-foreground dark:text-muted-foreground flex items-center gap-2">
                <Link2 className="w-4 h-4 text-primary" />
                <span>{isEn ? 'Link User Account' : `ربط الموظف: ${linkingEmployee.fullName}`}</span>
              </h3>
              <button onClick={() => setLinkingEmployee(null)} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-2 text-foreground dark:text-muted-foreground">
                {isEn ? 'Select Team Member' : 'اختر حساب المستخدم التابع للشركة'}
              </label>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full border border-border dark:border-border bg-transparent rounded-lg px-3 py-2 text-xs sm:text-sm"
              >
                <option value="">{isEn ? '-- Select user --' : '-- اختر حساب المستخدم --'}</option>
                {teamUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email || u.role || 'عضو'})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border dark:border-border">
              <button
                onClick={() => setLinkingEmployee(null)}
                className="px-3.5 py-1.5 text-xs font-medium border border-border dark:border-border rounded-lg hover:bg-muted dark:hover:bg-muted"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                onClick={handleLinkUser}
                disabled={saving || !selectedUserId}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-primary hover:bg-primary rounded-lg shadow-sm transition active:scale-95 disabled:opacity-50"
              >
                {saving ? (isEn ? 'Linking...' : 'جاري الربط...') : (isEn ? 'Confirm Link' : 'تأكيد الربط')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default ShippingEmployeesTab;
