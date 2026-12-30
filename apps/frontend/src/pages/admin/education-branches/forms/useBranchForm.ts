import { useEffect, useRef, useState } from "react";
import type { EducationBranch } from "../../../../services/educationBranchesService";

export interface BranchClassroomDraft {
  id: string;
  name: string;
  capacity: string;
  type: string;
  isActive: boolean;
}

export interface BranchFieldErrors {
  name?: string;
  phone?: string;
  latitude?: string;
  longitude?: string;
}

export interface UseBranchFormArgs {
  branch: EducationBranch | null;
  isOpen: boolean;
  isEn: boolean;
  onSave: (data: Partial<EducationBranch>) => Promise<void>;
  onClose: () => void;
}

export function useBranchForm({ branch, isOpen, isEn, onSave, onClose }: UseBranchFormArgs) {
  const isEdit = Boolean(branch?.id);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [workingHours, setWorkingHours] = useState("");
  const [managerName, setManagerName] = useState("");
  const [managerPhone, setManagerPhone] = useState("");
  const [classrooms, setClassrooms] = useState<BranchClassroomDraft[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errors, setErrors] = useState<BranchFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (branch) {
      setName(branch.name || "");
      setCity(branch.city || "");
      setAddress(branch.address || "");
      setPhone(branch.phone || "");
      setEmail(branch.email || "");
      setGoogleMapsUrl(branch.googleMapsUrl || "");
      setLatitude(branch.latitude != null ? String(branch.latitude) : "");
      setLongitude(branch.longitude != null ? String(branch.longitude) : "");
      setWorkingHours(branch.workingHours || "");
      setManagerName(branch.managerName || "");
      setManagerPhone(branch.managerPhone || "");
      setIsActive(branch.isActive !== false);
      setClassrooms(
        Array.isArray(branch.classrooms)
          ? branch.classrooms.map((c, i) => ({
              id: c.id || `room_${Date.now()}_${i}`,
              name: c.name || (isEn ? `Room ${i + 1}` : `قاعة ${i + 1}`),
              capacity: String(Number(c.capacity) || 20),
              type: c.type || "THEORY",
              isActive: c.isActive !== false,
            }))
          : []
      );
    } else {
      setName("");
      setCity("");
      setAddress("");
      setPhone("");
      setEmail("");
      setGoogleMapsUrl("");
      setLatitude("");
      setLongitude("");
      setWorkingHours("");
      setManagerName("");
      setManagerPhone("");
      setIsActive(true);
      setClassrooms([]);
    }
    setErrors({});
    setSubmitError(null);
  }, [branch, isOpen, isEn]);

  const hasMapValues = Boolean(
    isEdit && (branch?.googleMapsUrl || branch?.latitude != null || branch?.longitude != null)
  );
  const hasContactValues = Boolean(
    isEdit && (branch?.email || branch?.workingHours || branch?.managerName || branch?.managerPhone)
  );

  const addClassroom = () => {
    const nextIdx = classrooms.length + 1;
    setClassrooms((prev) => [
      ...prev,
      {
        id: `room_${Date.now()}_${nextIdx}`,
        name: isEn ? `Room ${nextIdx}` : `قاعة ${nextIdx}`,
        capacity: "20",
        type: "THEORY",
        isActive: true,
      },
    ]);
  };

  const removeClassroom = (index: number) => {
    setClassrooms((prev) => prev.filter((_, i) => i !== index));
  };

  const updateClassroom = (index: number, updates: Partial<BranchClassroomDraft>) => {
    setClassrooms((prev) => prev.map((c, i) => (i === index ? { ...c, ...updates } : c)));
  };

  const validate = (): keyof BranchFieldErrors | null => {
    if (!name.trim()) {
      setErrors({ name: isEn ? "Branch name is required" : "اسم الفرع مطلوب" });
      return "name";
    }
    if (!phone.trim()) {
      setErrors({ phone: isEn ? "Branch phone is required" : "رقم هاتف الفرع مطلوب" });
      return "phone";
    }
    const hasLat = Boolean(latitude.trim());
    const hasLng = Boolean(longitude.trim());
    if (hasLat !== hasLng) {
      const msg = isEn
        ? "Fill both latitude and longitude"
        : "اكتب خط العرض وخط الطول مع بعض، أو سيبهما فاضيين";
      if (!hasLat) {
        setErrors({ latitude: msg });
        return "latitude";
      }
      setErrors({ longitude: msg });
      return "longitude";
    }
    if (hasLat) {
      const latNum = Number(latitude);
      const lngNum = Number(longitude);
      if (!Number.isFinite(latNum) || Math.abs(latNum) > 90) {
        setErrors({
          latitude: isEn ? "Latitude must be between -90 and 90" : "خط العرض بين -90 و90",
        });
        return "latitude";
      }
      if (!Number.isFinite(lngNum) || Math.abs(lngNum) > 180) {
        setErrors({
          longitude: isEn ? "Longitude must be between -180 and 180" : "خط الطول بين -180 و180",
        });
        return "longitude";
      }
    }
    setErrors({});
    return null;
  };

  const submit = async (): Promise<keyof BranchFieldErrors | null> => {
    if (savingRef.current) return null;
    const invalid = validate();
    if (invalid) return invalid;

    savingRef.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      await onSave({
        name: name.trim(),
        city: city.trim(),
        address: address.trim(),
        phone: phone.trim(),
        email: email.trim(),
        googleMapsUrl: googleMapsUrl.trim(),
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        workingHours: workingHours.trim(),
        managerName: managerName.trim(),
        managerPhone: managerPhone.trim(),
        classrooms: classrooms.map((c) => ({
          id: c.id,
          name: c.name.trim() || (isEn ? "Room" : "قاعة"),
          capacity: Math.max(1, Number.parseInt(c.capacity, 10) || 1),
          type: c.type || "THEORY",
          isActive: c.isActive !== false,
        })),
        isActive: isEdit ? isActive : true,
      });
      onClose();
      return null;
    } catch (err: any) {
      setSubmitError(err?.message || (isEn ? "Failed to save branch" : "فشل حفظ بيانات الفرع"));
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return {
    isEdit,
    name,
    setName,
    city,
    setCity,
    address,
    setAddress,
    phone,
    setPhone,
    email,
    setEmail,
    googleMapsUrl,
    setGoogleMapsUrl,
    latitude,
    setLatitude,
    longitude,
    setLongitude,
    workingHours,
    setWorkingHours,
    managerName,
    setManagerName,
    managerPhone,
    setManagerPhone,
    classrooms,
    addClassroom,
    removeClassroom,
    updateClassroom,
    isActive,
    setIsActive,
    hasMapValues,
    hasContactValues,
    saving,
    errors,
    setErrors,
    submitError,
    submit,
  };
}
