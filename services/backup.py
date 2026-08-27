import os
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
