const axios = require('axios');

async function main() {
  const targetShipmentCode = process.argv[2] || '39185859';
  console.log('====================================================');
  console.log(`🛑 CANCELLING GHOST SHIPMENT AT TURBO: ${targetShipmentCode}`);
  console.log('====================================================\n');

  const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
  const prisma = await getSharedPrismaClientAsync();

  // Find Swan company
  const company = await prisma.company.findFirst({
    where: {
      OR: [
        { id: 'cmleybpf70028juo2wwpmp8rt' },
        { name: { contains: 'Swan', mode: 'insensitive' } }
      ]
    },
    select: { id: true, name: true, turboApiKey: true, turboEnabled: true }
  });

  if (!company) {
    throw new Error('Swan company not found in database');
  }

  console.log(`Found Company: ${company.name} (${company.id})`);

  let apiKey = company.turboApiKey;
  let mainClientCode = 37321;

  const turboCarrier = await prisma.shippingCompany.findFirst({
    where: { companyId: company.id, providerKey: 'TURBO' }
  });

  if (turboCarrier) {
    let s = {};
    try {
      s = typeof turboCarrier.settings === 'string' ? JSON.parse(turboCarrier.settings) : (turboCarrier.settings || {});
    } catch (_) {}
    if (!apiKey) apiKey = turboCarrier.apiKey || s.apiKey;
    if (s.mainClientCode || s.clientCode || s.main_client_code) {
      mainClientCode = s.mainClientCode || s.clientCode || s.main_client_code;
    }
  }

  if (!apiKey) {
    throw new Error('No Turbo API key found for Swan');
  }

  console.log(`Turbo API Key resolved: ${apiKey.substring(0, 8)}... | Client Code: ${mainClientCode}`);

  const TurboService = require('../services/turboService');
  const turboService = new TurboService(apiKey, company.id);

  console.log(`\n📡 Calling turboService.cancelShipment for ${targetShipmentCode}...`);
  try {
    const cancelRes = await turboService.cancelShipment(targetShipmentCode, 'Duplicate shipment ORD-751652-608 ghost cancellation');
    console.log('✅ Cancel Result from Turbo:', JSON.stringify(cancelRes, null, 2));
  } catch (err) {
    console.warn('⚠️ cancelShipment returned error / fallback:', err.message, err.response?.data || '');
    // Try direct call to delete-order endpoint
    console.log('\n📡 Trying direct delete-order endpoint on both Turbo domains...');
    for (const base of ['https://api.turbodelivery.net', 'https://platform.turbo.info/external-api']) {
      try {
        console.log(`Attempting ${base}/delete-order...`);
        const resp = await axios.post(`${base}/delete-order`, {
          authentication_key: apiKey,
          main_client_code: mainClientCode,
          search_key: targetShipmentCode
        }, { timeout: 15000 });
        console.log(`Response from ${base}:`, JSON.stringify(resp.data));
        break;
      } catch (directErr) {
        console.warn(`Failed on ${base}:`, directErr.message, directErr.response?.data || '');
      }
    }
  }

  // Double check Turbo status
  console.log(`\n🔍 Verifying current status of ${targetShipmentCode} on Turbo...`);
  try {
    const statusResp = await axios.post('https://platform.turbo.info/external-api/search-order', {
      authentication_key: apiKey,
      main_client_code: mainClientCode,
      search_key: targetShipmentCode,
      code: targetShipmentCode
    }, { timeout: 15000 }).catch(() => null);

    console.log('Current search-order result:', JSON.stringify(statusResp?.data || 'NOT_FOUND_OR_TIMEOUT'));
  } catch (verifyErr) {
    console.log('Verification check result:', verifyErr.message);
  }

  console.log('\n====================================================');
  console.log('🎉 CANCELLATION PROCESS COMPLETED');
  console.log('====================================================');
}

main().catch(console.error).finally(() => process.exit(0));
