import React from 'react';
import { CameraIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';

const MAX_SIDE = 1280;

/** Shrinks a camera photo (several MB) to a small JPEG that can wait on the phone until it is sent */
const shrinkPhoto = async (file: File): Promise<string> => {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7);
  } finally {
    URL.revokeObjectURL(url);
  }
};

interface ProofPhotoInputProps {
  photo: string;
  onChange: (photo: string) => void;
  required: boolean;
}

export const ProofPhotoInput: React.FC<ProofPhotoInputProps> = ({ photo, onChange, required }) => {
  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      onChange(await shrinkPhoto(file));
    } catch {
      toast.error('تعذرت قراءة الصورة، التقطها مرة أخرى');
    }
  };

  return (
    <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-xs font-semibold text-foreground active:scale-[0.98] transition">
      {photo ? (
        <img src={photo} alt="صورة الإثبات" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
      ) : (
        <CameraIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
      )}
      <span>
        {photo ? 'تغيير الصورة' : 'صورة إثبات'}
        {required && !photo && <span className="text-destructive"> *</span>}
      </span>
      <input type="file" accept="image/*" capture="environment" onChange={handleFile} className="sr-only" />
    </label>
  );
};
