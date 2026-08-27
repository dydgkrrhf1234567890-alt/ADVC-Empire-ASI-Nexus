from fastapi import APIRouter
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
