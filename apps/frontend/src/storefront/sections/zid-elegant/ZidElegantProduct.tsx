import React from 'react';
import ZidElegantShadow from './ZidElegantShadow';
import productHtml from './zidElegantProduct.html?raw';
import productMeta from './zidElegantProductMeta.json';

const ZidElegantProduct: React.FC = () => (
  <div className="zid-elegant-product-host">
    <ZidElegantShadow
      html={productHtml}
      hostClassName="zid-elegant-product"
      bodyClassName={productMeta.bodyClass}
      bodyAttrs={productMeta.bodyAttrs}
    />
  </div>
);

export default ZidElegantProduct;
