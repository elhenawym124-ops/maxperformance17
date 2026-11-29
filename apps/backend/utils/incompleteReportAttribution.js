function classifyConversionChannel(conv) {
  const channel = String(conv?.channel || '').trim().toLowerCase();
  if (channel === 'whatsapp-confirm') return 'whatsapp';
  if (!conv?.employeeId && channel === 'natural') return 'natural';
  return 'team';
}

function isWhatsappCartDismissal(contact) {
  if (!contact || contact.employeeId) return false;
  const empName = String(contact.employeeName || '').trim();
  const note = String(contact.note || '').trim();
  return empName === 'WhatsApp Bot' || note.includes('زر واتساب');
}

module.exports = {
  classifyConversionChannel,
  isWhatsappCartDismissal,
};
