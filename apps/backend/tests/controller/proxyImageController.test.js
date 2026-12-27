const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const mockGetSharedPrismaClient = jest.fn(() => ({}));

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: mockGetSharedPrismaClient,
}));

const {
  normalizeImageTransformOptions,
  proxyImage,
} = require("../../controller/proxyImageController");

const createHeaders = (headers = {}) => ({
  get: (name) => headers[String(name).toLowerCase()] || null,
});

const createRemoteImageResponse = (buffer, headers = {}) => ({
  ok: true,
  status: 200,
  headers: createHeaders(headers),
  arrayBuffer: jest.fn(async () =>
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  ),
});

const createJsonResponse = (payload, status = 200, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: createHeaders(headers),
  json: jest.fn(async () => payload),
  text: jest.fn(async () => JSON.stringify(payload)),
});

const createResponseMock = () => {
  const res = {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader: jest.fn((key, value) => {
      res.headers[key] = value;
      return res;
    }),
    removeHeader: jest.fn((key) => {
      delete res.headers[key];
      return res;
    }),
    status: jest.fn((statusCode) => {
      res.statusCode = statusCode;
      return res;
    }),
    send: jest.fn((body) => {
      res.body = body;
      return res;
    }),
    json: jest.fn((body) => {
      res.body = body;
      return res;
    }),
    end: jest.fn(() => res),
  };

  return res;
};

describe("proxyImageController image transforms", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  afterEach(() => {
    delete global.fetch;
  });

  test("normalizes transform query parameters to safe bounds", () => {
    expect(
      normalizeImageTransformOptions({
        w: "9999",
        q: "5",
        format: "gif",
      }),
    ).toEqual({
      shouldTransform: true,
      width: 1600,
      quality: 40,
      format: "webp",
    });
  });

  test("resizes external WooCommerce product images without initializing Prisma", async () => {
    const sourceBuffer = await sharp({
      create: {
        width: 900,
        height: 600,
        channels: 3,
        background: "#ffffff",
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    global.fetch.mockResolvedValue(
      createRemoteImageResponse(sourceBuffer, {
        "content-type": "image/jpeg",
        "content-length": String(sourceBuffer.length),
      }),
    );

    const req = {
      method: "GET",
      query: {
        url: "https://swan3.fiore.icu/wp-content/uploads/2025/03/photo.jpg",
        w: "240",
        q: "68",
        format: "webp",
      },
    };
    const res = createResponseMock();

    await proxyImage(req, res);

    expect(mockGetSharedPrismaClient).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith(
      "https://swan3.fiore.icu/wp-content/uploads/2025/03/photo.jpg",
      expect.objectContaining({ method: "GET" }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/webp");
    expect(res.headers["Cache-Control"]).toContain("max-age=604800");
    expect(res.headers["Content-Length"]).toBe(String(res.body.length));

    const metadata = await sharp(res.body).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(240);
  });

  test("resizes known storefront CDN image URLs without file extensions", async () => {
    const sourceBuffer = await sharp({
      create: {
        width: 1200,
        height: 900,
        channels: 3,
        background: "#f4ede4",
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    const targetUrl =
      "https://images.unsplash.com/photo-1700000000000?auto=format&fit=crop&w=1200&q=80";

    global.fetch.mockResolvedValue(
      createRemoteImageResponse(sourceBuffer, {
        "content-type": "image/jpeg",
      }),
    );

    const req = {
      method: "GET",
      query: {
        url: targetUrl,
        w: "320",
        q: "70",
        format: "webp",
      },
    };
    const res = createResponseMock();

    await proxyImage(req, res);

    expect(mockGetSharedPrismaClient).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith(
      targetUrl,
      expect.objectContaining({ method: "GET" }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/webp");

    const metadata = await sharp(res.body).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(320);
  });

  test("refreshes expired Facebook message media URLs through Graph before falling back", async () => {
    const sourceBuffer = await sharp({
      create: {
        width: 640,
        height: 480,
        channels: 3,
        background: "#ffffff",
      },
    })
      .jpeg({ quality: 88 })
      .toBuffer();
    const expiredUrl =
      "https://scontent.xx.fbcdn.net/v/t1.15752-9/expired.jpg?oh=expired";
    const freshUrl =
      "https://scontent.xx.fbcdn.net/v/t1.15752-9/fresh.jpg?oh=fresh";

    const prisma = {
      message: {
        findUnique: jest.fn(async () => ({
          id: "msg-fb-image",
          content: expiredUrl,
          attachments: null,
          metadata: JSON.stringify({ facebookMessageId: "mid-fresh-1" }),
          conversation: {
            companyId: "company-1",
            metadata: JSON.stringify({ pageId: "page-1" }),
          },
        })),
      },
      facebookPage: {
        findFirst: jest.fn(async () => ({
          pageId: "page-1",
          pageAccessToken: "page-token",
        })),
      },
    };
    mockGetSharedPrismaClient.mockReturnValue(prisma);

    global.fetch
      .mockResolvedValueOnce(
        createJsonResponse(
          {
            attachments: {
              data: [
                {
                  image_data: {
                    url: freshUrl,
                  },
                },
              ],
            },
          },
          200,
        ),
      )
      .mockResolvedValueOnce(createJsonResponse("URL signature expired", 403))
      .mockResolvedValueOnce(
        createRemoteImageResponse(sourceBuffer, {
          "content-type": "image/jpeg",
          "content-length": String(sourceBuffer.length),
        }),
      );

    const req = {
      method: "GET",
      query: {
        url: expiredUrl,
        messageId: "msg-fb-image",
      },
    };
    const res = createResponseMock();

    await proxyImage(req, res);

    expect(mockGetSharedPrismaClient).toHaveBeenCalledTimes(1);
    expect(prisma.message.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "msg-fb-image" } }),
    );
    expect(prisma.facebookPage.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId: "company-1",
          pageId: "page-1",
        },
      }),
    );
    const { getMetaGraphApiVersion } = require("../../config/metaApi");
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(`https://graph.facebook.com/${getMetaGraphApiVersion()}/mid-fresh-1`),
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: "application/json" }),
      }),
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      expiredUrl,
      expect.objectContaining({ method: "GET" }),
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      3,
      freshUrl,
      expect.objectContaining({ method: "GET" }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/jpeg");
    expect(Buffer.isBuffer(res.body)).toBe(true);
  });

  test("proxies Meta Cloud WhatsApp image media by message id", async () => {
    const sourceBuffer = await sharp({
      create: {
        width: 480,
        height: 320,
        channels: 3,
        background: "#d9fdd3",
      },
    })
      .jpeg({ quality: 88 })
      .toBuffer();

    const prisma = {
      $queryRawUnsafe: jest.fn()
        .mockResolvedValueOnce([
        {
          column_name: "metadata",
        },
        {
          column_name: "metaAccessToken",
        },
        {
          column_name: "metaApiVersion",
        },
      ])
        .mockResolvedValueOnce([
          {
            metaAccessToken: "wa-token",
            metaApiVersion: "v21.0",
            metadata: null,
          },
        ]),
      whatsAppMessage: {
        findUnique: jest.fn(async () => ({
          id: "wa-msg-1",
          mediaUrl: "meta-media:1234567890",
          sessionId: "wa-session-1",
        })),
      },
    };
    mockGetSharedPrismaClient.mockReturnValue(prisma);

    global.fetch
      .mockResolvedValueOnce(
        createJsonResponse(
          {
            url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1234567890",
          },
          200,
          {
            "content-type": "application/json",
          },
        ),
      )
      .mockResolvedValueOnce(
        createRemoteImageResponse(sourceBuffer, {
          "content-type": "image/jpeg",
          "content-length": String(sourceBuffer.length),
        }),
      );

    const req = {
      method: "GET",
      query: {
        whatsAppMessageId: "wa-msg-1",
      },
    };
    const res = createResponseMock();

    await proxyImage(req, res);

    expect(mockGetSharedPrismaClient).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      "https://graph.facebook.com/v21.0/1234567890",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer wa-token",
          Accept: "application/json",
        }),
      }),
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1234567890",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer wa-token",
          Accept: "*/*",
        }),
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/jpeg");
    expect(Buffer.isBuffer(res.body)).toBe(true);
  });

  test("serves local uploaded images from disk without remote fetch and sets cross-origin CORP", async () => {
    const sourceBuffer = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 3,
        background: "#00ff00",
      },
    })
      .webp()
      .toBuffer();

    const tempDir = path.resolve(__dirname, "../../uploads/products");
    fs.mkdirSync(tempDir, { recursive: true });
    const tempFile = path.join(tempDir, "test-local-img.webp");
    fs.writeFileSync(tempFile, sourceBuffer);

    try {
      const req = {
        method: "GET",
        query: {
          url: "/uploads/products/test-local-img.webp",
        },
      };
      const res = createResponseMock();

      await proxyImage(req, res);

      expect(global.fetch).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(200);
      expect(res.headers["Cross-Origin-Resource-Policy"]).toBe("cross-origin");
      expect(res.headers["Access-Control-Allow-Origin"]).toBe("*");
      expect(res.headers["Content-Type"]).toBe("image/webp");
      expect(Buffer.isBuffer(res.body)).toBe(true);
    } finally {
      try {
        fs.unlinkSync(tempFile);
      } catch {}
    }
  });

  test("cools down repeated Graph avatar refresh calls after OAuth code 190 error", async () => {
    const controller = require("../../controller/proxyImageController");
    if (typeof controller._clearGraphRefreshCooldownsForTest === "function") {
      controller._clearGraphRefreshCooldownsForTest();
    }

    const prisma = {
      customer: {
        findUnique: jest.fn(async () => ({
          id: "cust-190",
          companyId: "comp-190",
          avatar: null,
          facebookId: "psid-190",
          metadata: null,
        })),
      },
      conversation: {
        findFirst: jest.fn(async () => ({
          companyId: "comp-190",
          metadata: JSON.stringify({ pageId: "page-190" }),
        })),
      },
      facebookPage: {
        findFirst: jest.fn(async () => ({
          pageId: "page-190",
          pageAccessToken: "expired-page-token-190",
        })),
      },
    };
    mockGetSharedPrismaClient.mockReturnValue(prisma);

    global.fetch.mockResolvedValue(
      createJsonResponse(
        { error: { message: "You cannot access the app till you log in", code: 190 } },
        400,
      ),
    );

    await proxyImage({ method: "GET", query: { customerId: "cust-190" } }, createResponseMock());
    await proxyImage({ method: "GET", query: { customerId: "cust-190" } }, createResponseMock());

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("proxyImageController remote content types", () => {
  const SANDBOX = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  const HTML = "<!doctype html><title>page</title>";
  let lookup;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    lookup = jest
      .spyOn(require("dns").promises, "lookup")
      .mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  afterEach(() => {
    lookup.mockRestore();
    delete global.fetch;
  });

  const proxyRemote = async (method, contentType, body, query = {}) => {
    global.fetch.mockResolvedValue(
      createRemoteImageResponse(Buffer.from(body), { "content-type": contentType }),
    );
    const res = createResponseMock();
    await proxyImage(
      { method, query: { url: "https://files.example.com/uploads/file", ...query } },
      res,
    );
    expect(lookup).toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    return res;
  };

  describe.each(["GET", "HEAD"])("%s", (method) => {
    test.each([
      "text/html",
      "TEXT/HTML; charset=utf-8",
      "application/xhtml+xml",
      "text/xml",
      "text/plain",
      "application/javascript",
      "application/msword",
      "application/octet-stream",
      "image/x+xml",
      "image/png, text/html",
      "image/png;a=b, text/html",
    ])("sends %s as a download", async (contentType) => {
      const res = await proxyRemote(method, contentType, HTML);

      expect(res.headers["Content-Disposition"]).toBe("attachment");
      expect(res.headers["X-Content-Type-Options"]).toBe("nosniff");
    });

    test.each([
      "image/png",
      "image/vnd.microsoft.icon",
      "audio/ogg; codecs=opus",
      "video/mp4",
      "application/pdf",
    ])("keeps %s open in the browser", async (contentType) => {
      const res = await proxyRemote(method, contentType, "data");

      expect(res.headers["Content-Type"]).toBe(contentType);
      expect(res.headers["Content-Disposition"]).toBeUndefined();
    });

    test("keeps remote SVG images sandboxed", async () => {
      const res = await proxyRemote(method, "image/svg+xml", "<svg/>");

      expect(res.headers["Content-Disposition"]).toBeUndefined();
      expect(res.headers["Content-Security-Policy"]).toBe(SANDBOX);
      expect(res.headers["X-Content-Type-Options"]).toBe("nosniff");
    });

    test("gives local SVG images the same sandbox", async () => {
      const dir = path.resolve(__dirname, "../../uploads/products");
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, "test-local-sandbox.svg");
      fs.writeFileSync(file, "<svg xmlns='http://www.w3.org/2000/svg'/>");

      try {
        const res = createResponseMock();
        await proxyImage(
          { method, query: { url: "/uploads/products/test-local-sandbox.svg" } },
          res,
        );

        expect(res.headers["Content-Type"]).toBe("image/svg+xml");
        expect(res.headers["Content-Security-Policy"]).toBe(SANDBOX);
        expect(res.headers["X-Content-Type-Options"]).toBe("nosniff");
      } finally {
        fs.unlinkSync(file);
      }
    });
  });

  test("sends the original as a download when it cannot be resized and its type is not media", async () => {
    const res = await proxyRemote("GET", "image/png;a=b, text/html", HTML, { w: "320" });

    expect(res.headers["Content-Disposition"]).toBe("attachment");
  });

  test("plays a voice note that arrives without a media type", async () => {
    const res = await proxyRemote("GET", "application/octet-stream", "OggS voice");

    expect(res.headers["Content-Type"]).toBe("audio/ogg");
    expect(res.headers["Content-Disposition"]).toBeUndefined();
  });

  test("downloads a WhatsApp document found by message id with its own type", async () => {
    mockGetSharedPrismaClient.mockReturnValue({
      whatsAppMessage: {
        findUnique: jest.fn(async () => ({
          id: "wa-doc-1",
          mediaUrl: "https://files.example.com/uploads/contract",
          sessionId: "wa-session-1",
        })),
      },
    });
    const type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const res = await proxyRemote("GET", type, "PK document", {
      url: undefined,
      whatsAppMessageId: "wa-doc-1",
    });

    expect(res.headers["Content-Type"]).toBe(type);
    expect(res.headers["Content-Disposition"]).toBe("attachment");
    expect(res.body.toString()).toBe("PK document");
  });
});

describe("proxyImageController message archive", () => {
  const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const mediaUrl = "https://cdn.fbsbx.com/v/t59.2708-21/file?oh=1";
  let writeFile;
  let mkdir;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    // Nothing reaches the disk: the tests read the path the archive asked for.
    writeFile = jest.spyOn(fs.promises, "writeFile").mockResolvedValue();
    mkdir = jest.spyOn(fs.promises, "mkdir").mockResolvedValue();
  });

  afterEach(() => {
    writeFile.mockRestore();
    mkdir.mockRestore();
    delete global.fetch;
  });

  const openMessage = async (contentType, body, attachments) => {
    const message = {
      id: "msg-archive",
      content: mediaUrl,
      attachments: attachments ? JSON.stringify(attachments) : null,
      metadata: null,
      conversation: { companyId: "company-1", metadata: null },
    };
    const update = jest.fn(async () => message);
    mockGetSharedPrismaClient.mockReturnValue({
      message: { findUnique: jest.fn(async () => message), update },
    });
    global.fetch.mockResolvedValue(
      createRemoteImageResponse(Buffer.from(body), { "content-type": contentType }),
    );

    const res = createResponseMock();
    await proxyImage(
      { method: "GET", query: { url: mediaUrl, messageId: "msg-archive" } },
      res,
    );
    // The archive runs after the answer is sent.
    await new Promise(setImmediate);

    expect(res.statusCode).toBe(200);
    expect(res.body.toString()).toBe(body);
    return update;
  };

  test.each([
    ["application/pdf", "%PDF-1.7", ".pdf"],
    ["application/pdf; charset=binary", "%PDF-1.7", ".pdf"],
    ["Application/PDF", "%PDF-1.7", ".pdf"],
    ["application/msword", "word", ".doc"],
    [DOCX, "PK word", ".docx"],
    ["application/vnd.ms-excel", "excel", ".xls"],
    [XLSX, "PK excel", ".xlsx"],
    ["application/zip", "PK zip", ".zip"],
    ["image/jpeg", "photo", ".jpg"],
    ["image/png; charset=binary", "photo", ".png"],
    ["audio/ogg; codecs=opus", "voice", ".ogg"],
    ["audio/ogg", "OggS voice", ".ogg"],
    ["audio/wav", "RIFF0000WAVE", ".wav"],
    ["video/mp4", "clip", ".mp4"],
  ])("archives %s with its own extension", async (contentType, body, ext) => {
    const update = await openMessage(contentType, body, [
      { type: "file", url: mediaUrl, payload: { url: mediaUrl } },
    ]);

    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(path.extname(writeFile.mock.calls[0][0])).toBe(ext);

    const { content, attachments } = update.mock.calls[0][0].data;
    expect(content).toMatch(/^\/uploads\/chat-media\//);
    expect(path.extname(content)).toBe(ext);
    expect(JSON.parse(attachments)).toEqual([
      { type: "file", url: content, payload: { url: content } },
    ]);
  });

  test.each([
    "text/html",
    "text/html; charset=utf-8",
    "application/xhtml+xml",
    "image/svg+xml",
    "application/javascript",
    "application/octet-stream",
  ])("leaves the message as it is for %s", async (contentType) => {
    const update = await openMessage(contentType, "<p>page</p>", [
      { type: "file", url: mediaUrl },
    ]);

    expect(writeFile).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  test.each([
    [DOCX, "file"],
    ["image/jpeg", "image"],
  ])("a message without attachments gets %s as %s", async (contentType, type) => {
    const update = await openMessage(contentType, "data", null);

    expect(JSON.parse(update.mock.calls[0][0].data.attachments)[0].type).toBe(type);
  });
});
