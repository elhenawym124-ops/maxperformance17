const {
    DEFAULT_MAIN_DOMAIN,
    resolveCompanyPublicHost,
    resolveCompanyPublicOrigin,
    buildCompanyPublicUrl,
} = require('../../utils/companyPublicUrl');

describe('companyPublicUrl', () => {
    const originalMainDomain = process.env.MAIN_DOMAIN;

    afterEach(() => {
        if (originalMainDomain === undefined) delete process.env.MAIN_DOMAIN;
        else process.env.MAIN_DOMAIN = originalMainDomain;
    });

    it('يفضّل الدومين المخصص للشركة على الصب-دومين', () => {
        expect(
            resolveCompanyPublicHost({ slug: 'swfy', customDomain: 'shop.swfy.com' })
        ).toBe('shop.swfy.com');
    });

    it('ينضّف الدومين المخصص لو جاي بروتوكول أو slash أو بورت', () => {
        expect(
            resolveCompanyPublicHost({
                slug: 'swfy',
                customDomain: 'HTTPS://Shop.Swfy.com:443/path',
            })
        ).toBe('shop.swfy.com');
    });

    it('يستخدم الصب-دومين من slug على دومين المنصة الافتراضي', () => {
        delete process.env.MAIN_DOMAIN;
        expect(resolveCompanyPublicHost({ slug: 'swfy' })).toBe(`swfy.${DEFAULT_MAIN_DOMAIN}`);
    });

    it('يحترم MAIN_DOMAIN من البيئة وأي mainDomain صريح', () => {
        process.env.MAIN_DOMAIN = 'example.test';
        expect(resolveCompanyPublicHost({ slug: 'h2m' })).toBe('h2m.example.test');
        expect(resolveCompanyPublicHost({ slug: 'h2m', mainDomain: 'demo.test' })).toBe(
            'h2m.demo.test'
        );
    });

    it('ينضّف الـslug من المسافات والحروف الكبيرة والرموز', () => {
        expect(resolveCompanyPublicHost({ slug: ' Swan Store ' })).toBe('swanstore.maxp.online');
    });

    it('يرجع دومين المنصة لو مفيش لا slug ولا customDomain', () => {
        expect(resolveCompanyPublicHost({})).toBe(DEFAULT_MAIN_DOMAIN);
        expect(resolveCompanyPublicOrigin({})).toBe(`https://${DEFAULT_MAIN_DOMAIN}`);
    });

    it('يبني رابط كامل بالبروتوكول والمسار', () => {
        expect(
            buildCompanyPublicUrl({
                slug: 'swfy',
                path: '/agency/invoice/token-123',
            })
        ).toBe('https://swfy.maxp.online/agency/invoice/token-123');

        expect(
            buildCompanyPublicUrl({
                customDomain: 'swfy.com',
                path: 'agency/invoice/token-123',
            })
        ).toBe('https://swfy.com/agency/invoice/token-123');
    });
});
