const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

async function main() {
  try {
    console.log('1. Updating configId for growth in facebook_apps...');
    const updated = await p.facebookApp.update({
      where: { key: 'growth' },
      data: { configId: '2158986791329815' }
    });
    console.log('Growth row updated successfully:');
    console.log(JSON.stringify(updated, null, 2));

    console.log('\n2. Testing connection for growth...');
    const metaService = require('../services/metaAppRegistryService');
    const testResult = await metaService.testAppConnection('growth');
    console.log('Test Connection Result:');
    console.log(JSON.stringify(testResult, null, 2));
  } catch (err) {
    console.error('Error in script:', err);
  } finally {
    await p.$disconnect();
    process.exit(0);
  }
}

main();
