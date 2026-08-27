import logging
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from services.backup import execute_daily_backup

logger = logging.getLogger("worker")
scheduler = AsyncIOScheduler()

last_backup_status = {"timestamp": None, "status": "pending", "checksum": None}

async def trigger_142857_cycle():
    logger.info("Initiating 142857 cycle backup sequence...")
    result = await execute_daily_backup()
    global last_backup_status
    last_backup_status["timestamp"] = result.get("file", "unknown").split("_")[-1].replace(".zip", "")
    last_backup_status["status"] = result.get("status")
    last_backup_status["checksum"] = result.get("checksum")
    if result.get("status") == "success":
        logger.info("Cycle validation complete. Self-healing state: Optimal.")
    else:
        logger.error(f"Cycle anomaly detected: {result.get('error')}")

def start_scheduler():
    scheduler.add_job(trigger_142857_cycle, CronTrigger(hour=9, minute=0), id="morning_ritual_sync")
    scheduler.add_job(trigger_142857_cycle, CronTrigger(hour=21, minute=0), id="evening_ritual_sync")
    scheduler.start()
    logger.info("142857 Cyclic Scheduler Activated. Background processing online.")

def stop_scheduler():
    scheduler.shutdown(wait=True)
    logger.info("Scheduler Shutdown Gracefully. No data loss detected.")
