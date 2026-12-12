const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const { getSharedPrismaClient, healthCheck: dbHealthCheck, checkModelIntegrity } = require('../services/sharedDatabase');
// const prisma = getSharedPrismaClient(); // ❌ Removed to prevent early loading issues

function getBuildInfo() {
  let fileInfo = null;
  try {
    const buildInfoPath = path.resolve(__dirname, "../build-info.json");
    if (fs.existsSync(buildInfoPath)) {
      fileInfo = JSON.parse(fs.readFileSync(buildInfoPath, "utf8"));
    }
  } catch (_) {
    fileInfo = null;
  }

  const rawGitSha = process.env.GIT_SHA || fileInfo?.gitSha;
  const rawBuildTime = process.env.BUILD_TIME || fileInfo?.buildTime;

  return {
    gitSha: rawGitSha ? String(rawGitSha).trim() : null,
    buildTime: rawBuildTime ? String(rawBuildTime).trim() : null,
  };
}

router.get("/", async (req, res) => {
  const buildInfo = getBuildInfo();

  if (req.app?.get("isShuttingDown")) {
    return res.status(503).json({
      status: "SHUTTING_DOWN",
      message: "Server worker is draining in-flight connections",
      uptime: process.uptime(),
      build: buildInfo,
    });
  }

  const healthCheck = {
    status: "OK",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || "development",
    security: "OK",
    version: "1.0.0",
    build: buildInfo,
  };

  try {
    // Read-only, bounded DB probe (max ~2.5s). It must never reconnect or
    // rebuild the shared pool: under load that turned /health into a 5–50s
    // stall and starved /marketplace/apps.
    const dbStatus = await dbHealthCheck();

    if (dbStatus.status === 'ok') {
      healthCheck.database = "Connected";
      healthCheck.dbStats = {
        queryCount: dbStatus.queries || dbStatus.queryCount || 0,
        latency: dbStatus.latency,
        queue: dbStatus.queue,
        active: dbStatus.active,
        cached: dbStatus.cached === true
      };
    } else if (dbStatus.status === 'degraded') {
      healthCheck.database = "Slow";
      healthCheck.status = "DEGRADED";
      healthCheck.warning = "Database probe timed out; connection pool may be saturated";
      healthCheck.dbStats = {
        latency: dbStatus.latency,
        timedOut: dbStatus.timedOut === true,
        queue: dbStatus.queue,
        active: dbStatus.active,
        cached: dbStatus.cached === true
      };
    } else if (dbStatus.status === 'connection_limit') {
      healthCheck.database = "Limited";
      healthCheck.status = "DEGRADED";
      healthCheck.warning = "Connection pool in cooldown mode";
      healthCheck.dbStats = {
        poolStatus: dbStatus.connectionLimitStatus,
        cooldownEndsAt: dbStatus.cooldownEndsAt
      };
    } else {
      healthCheck.database = "Disconnected";
      healthCheck.status = "ERROR";
      healthCheck.error = dbStatus.error || dbStatus.message;
    }

    // Integrity is a static check on the already-loaded client. Only run it
    // when the DB answered; skipConnect guarantees it cannot reconnect either.
    if (dbStatus.status === 'ok' || dbStatus.status === 'degraded') {
      const integrityStatus = await checkModelIntegrity(undefined, { skipConnect: true });
      if (integrityStatus.status === 'unknown') {
        healthCheck.integrity = 'UNKNOWN';
      } else {
        healthCheck.integrity = integrityStatus.status === 'ok' ? 'OK' : 'ERROR';
        if (integrityStatus.status !== 'ok') {
          healthCheck.status = "ERROR";
          healthCheck.missingModels = integrityStatus.missing;
        }
      }
    } else {
      healthCheck.integrity = 'UNKNOWN';
    }
  } catch (error) {
    healthCheck.database = "Disconnected";
    healthCheck.status = "ERROR";
    healthCheck.error = error.message;
  }

  const statusCode = healthCheck.status === "OK" ? 200 :
    healthCheck.status === "DEGRADED" ? 200 : 503;
  res.status(statusCode).json(healthCheck);
});

module.exports = router;

