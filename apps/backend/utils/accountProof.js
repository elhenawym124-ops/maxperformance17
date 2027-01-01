const bcrypt = require('bcryptjs');

/** True only when the password belongs to this active account. */
const provesAccount = async (user, password) =>
  Boolean(user?.isActive && user.password && (await bcrypt.compare(String(password || ''), user.password)));

module.exports = { provesAccount };
