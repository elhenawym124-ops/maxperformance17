/**
 * Task attachments and chat files: images and PDFs open in the browser, other types are sent as a download.
 * Uses the real upload router, the real /uploads handler cut out of server.js (the file itself
 * starts the whole platform) and the maps nginx uses for the same folders.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const { mountUploadsHandler } = require('../fixtures/uploadsHandler');

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'user-1', companyId: 'company-1' };
    next();
  },
}));
// No record names these files: they open for anybody, like the store pictures in the same folder.
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    taskAttachment: { findFirst: async () => null },
    employeeDocument: { findFirst: async () => null },
  }),
  executeWithRetry: (operation) => operation(),
}));

const backendRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendRoot, '../..');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const DOWNLOADED = ['html', 'HTM', 'xhtml', 'shtml', 'svg', 'xml', 'js', 'mjs', 'docx', 'xlsx', 'zip', 'unknown'];
const INLINE = ['png', 'JPG', 'webp', 'gif', 'pdf', 'txt', 'mp4', 'mp3'];

describe('task attachment headers', () => {
  const created = [];
  let app;

  const place = (folder, extension, content = 'x') => {
    const dir = path.join(backendRoot, 'uploads', folder);
    fs.mkdirSync(dir, { recursive: true });
    const name = `header-test-${process.pid}-${created.length}.${extension}`;
    fs.writeFileSync(path.join(dir, name), content);
    created.push(path.join(dir, name));
    return name;
  };

  beforeAll(() => {
    app = express();
    app.use('/api/v1/upload', require('../../routes/uploadRoutes'));
    app.get('/api/v1/proxy-image', require('../../controller/proxyImageController').proxyImage);
    mountUploadsHandler(app);
  });

  afterAll(() => {
    created.forEach((file) => fs.existsSync(file) && fs.unlinkSync(file));
  });

  test('an uploaded .html file is downloaded', async () => {
    const upload = await request(app)
      .post('/api/v1/upload')
      .attach('file', Buffer.from('<h1>hello</h1>'), { filename: 'page.html', contentType: 'text/html' });
    expect(upload.status).toBe(200);
    created.push(path.join(backendRoot, 'uploads/tasks', upload.body.fileName));

    const res = await request(app).get(upload.body.filePath);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  test('an uploaded image still opens in the browser', async () => {
    const upload = await request(app)
      .post('/api/v1/upload')
      .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });
    created.push(path.join(backendRoot, 'uploads/tasks', upload.body.fileName));

    const res = await request(app).get(upload.body.filePath);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.body.equals(PNG)).toBe(true);
  });

  test('a file sent from the inbox goes to the chat folder and opens without a sign-in', async () => {
    const upload = await request(app)
      .post('/api/v1/upload/chat-file')
      .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });
    expect(upload.body.filePath).toMatch(/^\/uploads\/conversations\/files\/chat-/);
    expect(upload.body.fullUrl).toMatch(/^http.*\/uploads\/conversations\/files\/chat-/);
    created.push(path.join(backendRoot, 'uploads/conversations/files', upload.body.fileName));

    const res = await request(app).get(upload.body.filePath);
    expect(res.status).toBe(200);
    expect(res.body.equals(PNG)).toBe(true);
  });

  test.each(['tasks', 'conversations/files'])('files in %s follow the same rule', async (folder) => {
    for (const ext of DOWNLOADED) {
      const res = await request(app).get(`/uploads/${folder}/${place(folder, ext)}`);
      expect([ext, res.status, res.headers['content-disposition']]).toEqual([ext, 200, 'attachment']);
    }
    for (const ext of INLINE) {
      const res = await request(app).get(`/uploads/${folder}/${place(folder, ext)}`);
      expect([ext, res.status, res.headers['content-disposition']]).toEqual([ext, 200, undefined]);
    }
  });

  test('the rule follows the file, however its address is written', async () => {
    const name = place('tasks', 'html');
    for (const url of [`/uploads//tasks/${name}`, `/uploads/%74asks/${name}`, `/uploads/./tasks/${name}`]) {
      const res = await request(app).get(url);
      expect([url, res.status, res.headers['content-disposition']]).toEqual([url, 200, 'attachment']);
    }
  });

  test('the image proxy applies the rule to the same files', async () => {
    const svg = await request(app)
      .get('/api/v1/proxy-image')
      .query({ url: `/uploads/tasks/${place('tasks', 'svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')}` });
    expect(svg.status).toBe(200);
    expect(svg.headers['content-disposition']).toBe('attachment');

    const png = await request(app)
      .get('/api/v1/proxy-image')
      .query({ url: `/uploads/tasks/${place('tasks', 'png', PNG)}`, w: 1 });
    expect(png.status).toBe(200);
    expect(png.headers['content-type']).toMatch(/^image\//);
    expect(png.headers['content-disposition']).toBeUndefined();
  });

  test('other upload folders are unchanged', async () => {
    const res = await request(app).get(`/uploads/products/${place('products', 'svg', '<svg/>')}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBeUndefined();
  });

  test.each([
    ['maxp.online.conf', 'task_upload_disposition', 4],
    ['dev/dev.maxp.online.conf', 'dev_task_upload_disposition', 1],
  ])('nginx %s applies the same rule', (file, variable, uses) => {
    const conf = fs.readFileSync(path.join(repoRoot, 'nginx_configs', file), 'utf8');
    const body = conf.match(new RegExp(`map \\$uri \\$${variable} \\{([^}]*)\\}`))[1];
    const rules = [...body.matchAll(/"~(\*?)([^"]+)" "([^"]*)";/g)].map(([, i, re, value]) => [
      new RegExp(re, i ? 'i' : ''),
      value,
    ]);
    const headerFor = (uri) => (rules.find(([re]) => re.test(uri)) || [null, ''])[1];

    expect(conf.split(`add_header Content-Disposition $${variable} always;`)).toHaveLength(uses + 1);
    for (const folder of ['tasks', 'dev-tasks', 'conversations/files']) {
      DOWNLOADED.forEach((ext) => expect(headerFor(`/uploads/${folder}/a.${ext}`)).toBe('attachment'));
      INLINE.forEach((ext) => expect(headerFor(`/uploads/${folder}/a.${ext}`)).toBe(''));
    }
    expect(headerFor('/uploads/products/a.svg')).toBe('');
  });
});
