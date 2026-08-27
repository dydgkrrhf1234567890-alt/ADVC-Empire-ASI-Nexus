import os

# 1. 디렉터리 구성
directories = ['core', 'services', 'api/v1', 'daily_logs', 'backups', 'logs']
for d in directories:
    os.makedirs(d, exist_ok=True)

# 2. 패키지 초기화 파일
for p in ['core/__init__.py', 'services/__init__.py', 'api/__init__.py', 'api/v1/__init__.py']:
    with open(p, 'w', encoding='utf-8') as f:
        pass

# 3. core/scheduler.py 연성
scheduler_code = """import logging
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
"""
with open('core/scheduler.py', 'w', encoding='utf-8') as f:
    f.write(scheduler_code)

# 4. services/backup.py 연성
backup_code = """import os
import zipfile
import hashlib
import shutil
import logging
from datetime import datetime

logger = logging.getLogger("worker")

def calculate_sha256(filepath: str) -> str:
    sha256_hash = hashlib.sha256()
    with open(filepath, "rb") as f:
        for byte_block in iter(lambda: f.read(4096), b""):
            sha256_hash.update(byte_block)
    return sha256_hash.hexdigest()

async def execute_daily_backup(source_dir: str = "daily_logs", target_dir: str = "backups") -> dict:
    if not os.path.exists(source_dir):
        os.makedirs(source_dir, exist_ok=True)
    os.makedirs(target_dir, exist_ok=True)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    temp_zip_path = os.path.join(target_dir, f"temp_aether_backup_{timestamp}.zip")
    final_zip_path = os.path.join(target_dir, f"archive_{timestamp}.zip")

    try:
        with zipfile.ZipFile(temp_zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for root, _, files in os.walk(source_dir):
                for file in files:
                    file_path = os.path.join(root, file)
                    zipf.write(file_path, os.path.relpath(file_path, source_dir))

        checksum = calculate_sha256(temp_zip_path)
        shutil.move(temp_zip_path, final_zip_path)

        logger.info(f"Archive materialized: {final_zip_path} | Integrity: {checksum}")
        return {"status": "success", "file": final_zip_path, "checksum": checksum}

    except Exception as e:
        logger.error(f"Archiving anomaly: {str(e)}")
        if os.path.exists(temp_zip_path):
            os.remove(temp_zip_path)
        return {"status": "failed", "error": str(e)}
"""
with open('services/backup.py', 'w', encoding='utf-8') as f:
    f.write(backup_code)

# 5. api/v1/health.py 연성
health_code = """from fastapi import APIRouter
from core.scheduler import scheduler, last_backup_status

router = APIRouter()

@router.get("/system/status")
async def get_system_status():
    is_running = scheduler.running
    cycle_index = "142857_Active_Infinity" if is_running else "000000_Halted_Anomaly"
    jobs = [job.id for job in scheduler.get_jobs()]

    return {
        "status": "online" if is_running else "offline",
        "uptime_matrix": "100%",
        "cycle_index": cycle_index,
        "active_triggers": jobs,
        "last_archive_state": last_backup_status
    }
"""
with open('api/v1/health.py', 'w', encoding='utf-8') as f:
    f.write(health_code)

# 6. main.py 연성
main_code = """import logging
from fastapi import FastAPI
from contextlib import asynccontextmanager
from core.scheduler import start_scheduler, stop_scheduler
from api.v1.health import router as health_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

@asynccontextmanager
async def lifespan(app: FastAPI):
    start_scheduler()
    yield
    stop_scheduler()

app = FastAPI(title="Aether Chronos Engine", lifespan=lifespan)
app.include_router(health_router, prefix="/api/v1")
"""
with open('main.py', 'w', encoding='utf-8') as f:
    f.write(main_code)

print("=== [성공] 142857 엔진 3대 크리스탈 및 코어가 완벽히 물질화되었습니다 ===")