"""Storyboard page: drafts for demo videos. Each draft is a JSON file in kpulse/storyboards/ (added through the repo, so it stays read-only here)."""
import json
from pathlib import Path

from fastapi import APIRouter, Depends

from kpulse.auth import User, current_user

router = APIRouter(prefix="/api")
DIR = Path(__file__).parent / "storyboards"

@router.get("/storyboards")
def storyboards(user: User = Depends(current_user)):
    return [json.loads(p.read_text()) for p in sorted(DIR.glob("*.json"))]
