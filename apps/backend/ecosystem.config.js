// The PM2 daemon keeps the environment of the deploy that started it, so a
// reloaded process would report that old commit and the deploy would roll back.
// build-info.json ships with the code, so it always names the right one.
let build = {};
try {
    build = JSON.parse(require('fs').readFileSync(`${__dirname}/build-info.json`, 'utf8'));
} catch (_) {
    // Local run: no build info.
}

module.exports = {
    apps: [
        {
            name: 'maxp-backend',
            script: 'server.js',
            instances: 2,
            exec_mode: 'cluster',
            autorestart: true,
            watch: false,
            // 2026 hardening: baseline RSS is ~800-1100MB (WhatsApp sessions +
            // AI runtime + media proxy in one process). A 1200M cap recycled
            // the process every few minutes under normal traffic → nginx
            // "connection refused" windows → intermittent page load failures
            // (marketplace / my-apps). 2G gives real headroom; the nightly
            // recycle at 04:00 handles slow leaks as a safety net: a cron job that
            // deploy-remote.sh installs reloads the instances one at a time.
            max_memory_restart: '2G',
            // '0' switches the schedule off. It restarted both instances at once (17s
            // of 502 every day), and PM2 keeps the old value if the line is only removed.
            cron_restart: '0',
            // Avoid restart storms: require 60s stability before counting a
            // start, back off on crash loops, cap consecutive restarts.
            min_uptime: '60s',
            max_restarts: 20,
            restart_delay: 2000,
            exp_backoff_restart_delay: 500,
            kill_timeout: 30000,
            wait_ready: true,
            listen_timeout: 60000,
            env: {
                NODE_ENV: 'development',
                PORT: 3007,
                AI_SERVICE_URL: 'http://localhost:8000',
                MALLOC_ARENA_MAX: '2'
            },
            env_production: {
                ...(build.gitSha && { GIT_SHA: build.gitSha, BUILD_TIME: build.buildTime }),
                NODE_ENV: 'production',
                PORT: 3007,
                AI_SERVICE_URL: 'http://localhost:8000',
                MALLOC_ARENA_MAX: '2'
            },
            error_file: 'logs/err.log',
            out_file: 'logs/out.log',
            log_date_format: 'YYYY-MM-DD HH:mm:ss'
        },
        {
            name: 'maxp-webhook-worker',
            script: 'workers/webhookWorker.js',
            instances: 1,
            exec_mode: 'fork',
            autorestart: true,
            watch: false,
            max_memory_restart: '1G',
            min_uptime: '60s',
            max_restarts: 20,
            restart_delay: 2000,
            exp_backoff_restart_delay: 500,
            kill_timeout: 30000,
            env: {
                NODE_ENV: 'development'
            },
            env_production: {
                NODE_ENV: 'production'
            },
            error_file: 'logs/webhook-worker-err.log',
            out_file: 'logs/webhook-worker-out.log',
            log_date_format: 'YYYY-MM-DD HH:mm:ss'
        }
    ]
};
