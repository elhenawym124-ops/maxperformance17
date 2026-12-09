import React from 'react';
import ZidElegantShadow from './ZidElegantShadow';
import footerHtml from './zidElegantFooter.html?raw';
import zidMeta from './zidElegantMeta.json';

const ZidElegantFooter: React.FC = () => (
  <ZidElegantShadow
    html={footerHtml}
    hostClassName="zid-elegant-footer"
    bodyAttrs={zidMeta.bodyAttrs}
  />
);

export default ZidElegantFooter;
