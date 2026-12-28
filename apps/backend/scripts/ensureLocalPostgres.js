// Same command from the scripts folder; the implementation lives in services/.
module.exports = require('../services/ensureLocalPostgres');

if (require.main === module) module.exports.main();
