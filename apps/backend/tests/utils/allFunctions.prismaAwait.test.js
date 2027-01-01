const fs = require('fs');
const path = require('path');

const sourcePath = path.join(__dirname, '../../utils/allFunctions.js');

function getFunctionBody(source, functionName) {
  const start = source.indexOf(`async function ${functionName}`);
  if (start === -1) return '';
  const nextFunction = source.indexOf('\nasync function ', start + 1);
  return source.slice(start, nextFunction === -1 ? source.length : nextFunction);
}

describe('allFunctions Prisma connection usage', () => {
  test('awaits async getPrisma in Facebook webhook entry points', () => {
    const source = fs.readFileSync(sourcePath, 'utf8');

    for (const functionName of [
      'handleFacebookMessage',
      'diagnoseFacebookSending'
    ]) {
      const body = getFunctionBody(source, functionName);
      expect(body).toContain('const prisma = await getPrisma();');
      expect(body).not.toContain('const prisma = getPrisma();');
    }
  });

});
