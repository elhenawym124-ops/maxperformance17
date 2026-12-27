export const getDiscountLabel = (type: string | undefined, isEn: boolean) => {
  if (!type || type === "NONE") return null;
  if (type === "SIBLINGS" || type === "SIBLING" || type === "disc_sibling") {
    return isEn ? "Sibling Disc" : "خصم أخوات";
  }
  if (type === "SEASONAL" || type === "disc_seasonal") {
    return isEn ? "Seasonal Disc" : "خصم مواسم";
  }
  if (type === "disc_early_bird") {
    return isEn ? "Early Bird" : "حجز مبكر";
  }
  if (type === "disc_cash" || type === "disc_cash_full") {
    return isEn ? "Cash Disc" : "خصم كاش";
  }
  if (type === "CUSTOM") {
    return isEn ? "Custom Disc" : "خصم مخصص";
  }
  return type;
};
