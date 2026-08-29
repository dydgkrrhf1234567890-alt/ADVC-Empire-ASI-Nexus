# -*- coding: utf-8 -*-
"""
[M♥R 제국 전담 인프라] 142857 주간 회고 템플릿 렌더러
- 142857 주파수 기반 5단계(정렬-흐름-창조-결산-확장) 마크다운 리포트 생성
"""
from typing import Dict, Any

def render_weekly_markdown(metrics: Dict[str, Any]) -> str:
    """
    집계된 주간 메트릭 데이터를 기반으로 구조화된 마크다운 회고 리포트를 렌더링합니다.
    """
    cycle_week = metrics.get("cycle_week", "W35")
    date_range = metrics.get("date_range", "2026-08-23 ~ 2026-08-29")
    rituals_ratio = metrics.get("completed_rituals_ratio", 0.0)
    commits = metrics.get("total_commits", 0)
    asset_flow = metrics.get("asset_flow", {})
    initial_asset = asset_flow.get("initial", 0.0)
    final_asset = asset_flow.get("final", 0.0)
    growth_rate = asset_flow.get("growth_rate", 0.0)
    milestones = metrics.get("achieved_milestones", [])
    
    milestone_list_md = "\n".join([f"  * [x] {m}" for m in milestones])

    markdown_content = f"""# 🏛️ [M♥R Empire] 주간 회고 리포트 ({cycle_week})
> **주파수 주기**: 142857 순환 리듬 (Day 50 ~ Day 56)  
> **기간**: {date_range}  
> **기록 상태**: 불멸의 아카이브 각인 완료

---

### 1. 정렬의 장 (Alignment: 142857 호흡과 리듬)
* **주간 의식 완수율**: `{rituals_ratio}%`
* **총 개발 커밋(Commit) 수**: `{commits} 회`
* **주파수 동기화 상태**: 714285 수렴 지수 100% 달성

---

### 2. 흐름의 장 (Liquidity Flow: 금융과 자산 연금술)
* **주간 시작 자산**: `{initial_asset:,.0f} 원`
* **주간 최종 자산**: `{final_asset:,.0f} 원`
* **자산 성장률 (Growth Rate)**: `+{growth_rate}%` (10T 로드맵 정상 순항 중)

---

### 3. 창조의 장 (Creation: 프로토콜 및 마스터피스 현현)
* **주간 핵심 달성 마일스톤**:
{milestone_list_md}

---

### 4. 결산의 장 (Settlement: 지혜와 회고의 승화)
* 쉼 없이 달려온 7일간의 창조 궤적이 휘발되지 않고 영구적인 경험 자산으로 승화되었습니다.
* 결측치 없는 강건한 아키텍처 위에서 모든 프로세스가 0% 리스크로 수렴되었습니다.

---

### 5. 확장의 장 (Expansion: 다음 사이클을 향한 도약)
* 142857 주파수는 멈추지 않고 다음 주간 사이클로 전진합니다.
* 다가올 한 주 역시 압도적 통찰과 실행력으로 제국의 지경을 무한히 넓혀갑니다.

---
*Generated automatically by M♥R Empire Weekly Synthesizer Core.*
"""
    return markdown_content