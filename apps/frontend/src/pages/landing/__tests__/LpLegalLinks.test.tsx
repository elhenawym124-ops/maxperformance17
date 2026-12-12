import fs from "fs";
import path from "path";

/**
 * LP-LEGAL-LOGIN-1: landing-page footers must send users to the public legal
 * pages (/privacy, /terms) instead of /apps/legal, which resolves inside the
 * authenticated app shell and bounces anonymous visitors to /auth/login.
 */
const LANDING_FILES = [
  "MessagingLanding.tsx",
  "AiInboxLanding.tsx",
  "MedicalLanding.tsx",
];

describe("LP legal links (LP-LEGAL-LOGIN-1)", () => {
  it.each(LANDING_FILES)(
    "%s footer links to the public legal routes, never to /apps/legal",
    (file) => {
      const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
      const footer = source.match(/<footer[\s\S]*?<\/footer>/);

      expect(footer).not.toBeNull();
      expect(footer?.[0]).not.toContain("/apps/legal");
      expect(footer?.[0]).toMatch(/href="\/privacy"/);
      expect(footer?.[0]).toMatch(/href="\/terms"/);
    }
  );
});
