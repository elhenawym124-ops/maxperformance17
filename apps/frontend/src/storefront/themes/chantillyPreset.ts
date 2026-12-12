// tpl-125 is a marketplace preview preset. The static JSON lives behind this
// module so `themes/index.ts` never imports the template JSON directly (theme
// gate) while the preview settings fallback can still resolve it synchronously
// in production.
import chantillyData from "./tpl-125-chantilly-swimwear.json";

export default chantillyData;
