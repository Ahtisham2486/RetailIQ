import os
from datetime import date
from threading import BoundedSemaphore
from hmac import compare_digest
from pathlib import Path
from tempfile import NamedTemporaryFile

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field, model_validator
from app.forecasting import forecast_product
from app.video_analytics import (
    analyze_video,
    get_live_session,
    start_live_session,
    stop_live_session,
)

VIDEO_ANALYSIS_SLOT = BoundedSemaphore(1)

app = FastAPI(title="RetailIQ ML service")
MAX_VIDEO_BYTES = 100 * 1024 * 1024
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".avi"}


class Point(BaseModel):
    date: date
    qty: float = Field(ge=0)


class Item(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    history: list[Point] = Field(min_length=1, max_length=2000)


class ForecastRequest(BaseModel):
    horizon: int = Field(7, ge=1, le=30)
    as_of: date
    products: list[Item] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def validate_daily_history(self):
        for product in self.products:
            dates = [point.date for point in product.history]
            if len(dates) != len(set(dates)):
                raise ValueError(f"Product {product.id} has duplicate daily history dates.")
            if any(day > self.as_of for day in dates):
                raise ValueError(f"Product {product.id} has sales dates after as_of.")
        return self


class LiveRequest(BaseModel):
    session_id: str = Field(pattern=r"^[a-f0-9-]{36}$")
    rtsp_url: str = Field(min_length=1, max_length=2048)


def verify_video_key(x_internal_key):
    expected = os.environ.get("INTERNAL_API_KEY")
    if not expected or not x_internal_key or not compare_digest(expected, x_internal_key):
        raise HTTPException(status_code=401, detail="Invalid internal key")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/forecast")
def forecast(req: ForecastRequest, x_internal_key: str | None = Header(default=None)):
    expected = os.environ.get("INTERNAL_API_KEY")
    if not expected or not x_internal_key or not compare_digest(expected, x_internal_key):
        raise HTTPException(status_code=401, detail="Invalid internal key")
    results = [forecast_product(p.model_dump(), req.horizon, req.as_of) for p in req.products]
    return {"as_of": req.as_of, "horizon": req.horizon, "results": results}


@app.post("/video/upload")
def analyze_uploaded_video(
    video: UploadFile = File(...),
    x_internal_key: str | None = Header(default=None),
):
    verify_video_key(x_internal_key)
    extension = Path(video.filename or "").suffix.lower()
    if extension not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Upload an MP4, MOV, or AVI video.")
    if video.size is not None and video.size > MAX_VIDEO_BYTES:
        raise HTTPException(status_code=413, detail="Video exceeds the 100 MB upload limit.")

    temp_path = None
    if not VIDEO_ANALYSIS_SLOT.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="Another video is being analyzed. Try again shortly.")
    try:
        with NamedTemporaryFile(suffix=extension, delete=False) as temp:
            temp_path = temp.name
            total_bytes = 0
            while chunk := video.file.read(1024 * 1024):
                total_bytes += len(chunk)
                if total_bytes > MAX_VIDEO_BYTES:
                    raise HTTPException(status_code=413, detail="Video exceeds the 100 MB upload limit.")
                temp.write(chunk)
        try:
            metrics = analyze_video(temp_path)
            metrics["sourceLabel"] = Path(video.filename or "uploaded-video").name[:160]
            return metrics
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
    finally:
        video.file.close()
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
        VIDEO_ANALYSIS_SLOT.release()


@app.post("/video/live")
def start_live_video(
    req: LiveRequest,
    x_internal_key: str | None = Header(default=None),
):
    verify_video_key(x_internal_key)
    try:
        return start_live_session(req.session_id, req.rtsp_url)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.get("/video/live/{session_id}")
def live_video_status(
    session_id: str,
    x_internal_key: str | None = Header(default=None),
):
    verify_video_key(x_internal_key)
    session = get_live_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Live analysis session not found.")
    return session


@app.post("/video/live/{session_id}/stop")
def stop_live_video(
    session_id: str,
    x_internal_key: str | None = Header(default=None),
):
    verify_video_key(x_internal_key)
    session = stop_live_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Live analysis session not found.")
    return session
