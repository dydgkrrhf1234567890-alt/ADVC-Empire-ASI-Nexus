# -*- coding: utf-8 -*-
"""
[M♥R 제국 전담 인프라] 142857 주간 회고 리포트 API 라우터
- POST /api/v1/reports/weekly : 주간 리포트 마크다운 생성, 로컬 파일 아카이빙 및 조회
"""
import os
from fastapi import APIRouter, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from typing import Dict, Any

from services.synthesizer import aggregate_weekly_metrics
from core.retrospective_template import render_weekly_markdown

router = APIRouter(prefix="/reports", tags=["Reports"])

class WeeklyReportResponse(BaseModel):
    status: str
    file_path: str
    metrics: Dict[str, Any]
    markdown_content: str

@router.post("/weekly", response_model=WeeklyReportResponse)
def generate_weekly_report():
    """
    Day 50~56 주간 스냅샷을 집계하고 reports/weekly_W35.md 마크다운 파일로 영구 아카이빙합니다.
    """
    try:
        # 1. 7일간의 메트릭 집계
        metrics = aggregate_weekly_metrics()
        
        # 2. 142857 5단계 회고 마크다운 렌더링
        markdown_text = render_weekly_markdown(metrics)
        
        # 3. 로컬 디렉터리 아카이빙 (reports/weekly_W35.md)
        output_dir = "reports"
        os.makedirs(output_dir, exist_ok=True)
        
        week_tag = metrics.get("cycle_week", "W35")
        file_name = f"weekly_{week_tag}.md"
        file_path = os.path.join(output_dir, file_name)
        
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(markdown_text)
            
        return WeeklyReportResponse(
            status="SUCCESS",
            file_path=file_path,
            metrics=metrics,
            markdown_content=markdown_text
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"리포트 생성 실패: {str(e)}")

@router.get("/weekly/raw", response_class=PlainTextResponse)
def get_weekly_report_raw():
    """
    생성된 주간 마크다운 리포트 원문을 반환합니다.
    """
    file_path = "reports/weekly_W35.md"
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="생성된 주간 리포트 파일이 존재하지 않습니다. 먼저 생성을 실행하십시오.")
    
    with open(file_path, "r", encoding="utf-8") as f:
        return f.read()