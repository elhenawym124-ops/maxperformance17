const fs = require('fs');
const path = require('path');

const {
  INTERNAL_APP_SLUGS,
  planHideUpdates,
} = require('../../scripts/catalog/hide_internal_marketplace_apps');

const APPS_CATALOG_PATH = path.resolve(__dirname, '../../catalog/marketplace/apps.json');

describe('INTERNAL-APPS-PUBLIC-1: hide internal marketplace apps', () => {
  describe('marketplace catalog apps.json', () => {
    const apps = JSON.parse(fs.readFileSync(APPS_CATALOG_PATH, 'utf8'));

    test.each(['hello-app', 'agent-reports'])(
      '%s exists in apps.json with isPublic === false and isActive === true',
      (slug) => {
        const app = apps.find((item) => item.slug === slug);
        expect(app).toBeDefined();
        expect(app.isPublic).toBe(false);
        expect(app.isActive).toBe(true);
      }
    );
  });

  describe('planHideUpdates', () => {
    test('targets hello-app and agent-reports', () => {
      expect(INTERNAL_APP_SLUGS).toEqual(['hello-app', 'agent-reports']);
    });

    test('includes rows with isPublic=true and excludes rows with isPublic=false', () => {
      const updates = planHideUpdates([
        { id: 'cat-app-hello-app', slug: 'hello-app', isPublic: true },
        { id: 'cat-app-agent-reports', slug: 'agent-reports', isPublic: false },
      ]);

      expect(updates).toHaveLength(1);
      expect(updates[0]).toEqual({
        id: 'cat-app-hello-app',
        slug: 'hello-app',
        data: { isPublic: false },
      });
    });

    test('returns empty list when all rows are already hidden (idempotent)', () => {
      const updates = planHideUpdates([
        { id: 'cat-app-hello-app', slug: 'hello-app', isPublic: false },
        { id: 'cat-app-agent-reports', slug: 'agent-reports', isPublic: false },
      ]);

      expect(updates).toEqual([]);
    });

    test('update payload sets ONLY isPublic=false without touching isActive or monthlyPrice', () => {
      const updates = planHideUpdates([
        {
          id: 'cat-app-agent-reports',
          slug: 'agent-reports',
          isPublic: true,
          isActive: true,
          monthlyPrice: 0,
        },
      ]);

      expect(updates).toHaveLength(1);
      const { data } = updates[0];
      expect(Object.keys(data)).toEqual(['isPublic']);
      expect(data.isPublic).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(data, 'isActive')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(data, 'monthlyPrice')).toBe(false);
    });
  });
});
