from __future__ import annotations

import asyncio
import os

import structlog

from src.db.session import close_db, init_db
from src.services.queue_service import queue_service
from src.services.redis_client import redis_client
from src.workers.agent_worker import start_worker
from src.workers.scheduler_worker import start_scheduler_worker
from src.workers.telegram_worker import run_telegram_worker

logger = structlog.get_logger(__name__)

AGENT_WORKER_POOL_SIZE = int(os.getenv("AGENT_WORKER_POOL_SIZE", "4"))


async def _reaper_loop(interval_seconds: float = 60.0) -> None:
    """Periodically reap expired RUNNING leases so crashed workers never deadlock an agent."""
    while True:
        try:
            reaped = await queue_service.reap_expired()
            if reaped:
                logger.warning("queue_expired_jobs_reaped", count=reaped)
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.warning("queue_reaper_error", error=str(exc))
        await asyncio.sleep(interval_seconds)


async def _safe_telegram_worker() -> None:
    """Isolate Telegram userbot startup so missing config/DB errors never crash other workers."""
    try:
        await run_telegram_worker()
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning("telegram_worker_unavailable", error=str(exc)[:200])


async def main():
    """Main entry point for all background workers."""
    # 1. Initialize shared resources
    await init_db()
    await redis_client.connect()
    logger.info("database and redis initialized", pool_size=AGENT_WORKER_POOL_SIZE)

    # 2. Define workers to run concurrently (including lease reaper)
    workers = [
        start_worker(pool_size=AGENT_WORKER_POOL_SIZE),
        _safe_telegram_worker(),
        start_scheduler_worker(),
        _reaper_loop(),
    ]

    try:
        # Run all workers in parallel
        await asyncio.gather(*workers)
    except KeyboardInterrupt:
        logger.info("workers shutting down")
    except Exception as e:
        logger.error("worker process crashed", error=str(e))
    finally:
        await close_db()
        await redis_client.disconnect()

if __name__ == "__main__":
    asyncio.run(main())
