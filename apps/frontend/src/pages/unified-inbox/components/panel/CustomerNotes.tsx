import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil } from 'lucide-react';
import type { CustomerProfile } from '../../types/unifiedInboxTypes';

interface CustomerNotesProps {
  profile: CustomerProfile | null;
  editNote: boolean;
  setEditNote: (value: boolean) => void;
  noteText: string;
  setNoteText: (value: string) => void;
  onSaveNote: () => void;
}

export const CustomerNotes: React.FC<CustomerNotesProps> = ({
  profile,
  editNote,
  setEditNote,
  noteText,
  setNoteText,
  onSaveNote,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const notes = (profile?.notes ?? '').trim();

  const startEditing = () => {
    setNoteText(profile?.notes ?? '');
    setEditNote(true);
  };

  const cancelEditing = () => {
    setEditNote(false);
    setNoteText(profile?.notes ?? '');
  };

  return (
    <section className="mp-panel-notes">
      <div className="mp-panel-notes-head">
        <h3 className="mp-panel-section-title">{t('unifiedInbox.notes')}</h3>
        {!editNote && profile ? (
          <button
            type="button"
            className="mp-panel-inline-btn"
            onClick={startEditing}
            aria-label={t('common.edit')}
            title={t('common.edit')}
          >
            <Pencil size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {editNote ? (
        <div className="mp-panel-notes-edit">
          <textarea
            className="mp-panel-notes-input"
            value={noteText}
            onChange={(event) => setNoteText(event.target.value)}
            placeholder={t('unifiedInbox.notePlaceholder')}
            aria-label={t('unifiedInbox.notes')}
            rows={3}
          />
          <div className="mp-panel-notes-actions">
            <button
              type="button"
              className="mp-panel-btn mp-panel-btn-primary"
              onClick={onSaveNote}
            >
              {t('unifiedInbox.save')}
            </button>
            <button
              type="button"
              className="mp-panel-btn"
              onClick={cancelEditing}
            >
              {t('unifiedInbox.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <p
          className={`mp-panel-notes-text${notes ? '' : ' is-empty'}`}
          dir="auto"
        >
          {notes || t('unifiedInbox.noNotes')}
        </p>
      )}
    </section>
  );
};

export default CustomerNotes;
