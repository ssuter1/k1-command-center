import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Query, WebSocket
from fastapi import WebSocketDisconnect

from .collector import collector
from . import database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s"
)


@asynccontextmanager
async def lifespan(app):
    database.initialize()

    tasks = [
        asyncio.create_task(collector.run()),
        asyncio.create_task(database.recorder()),
    ]

    try:
        yield
    finally:
        for task in tasks:
            task.cancel()

        await asyncio.gather(
            *tasks, return_exceptions=True
        )


app = FastAPI(
    title="K1 Command Center",
    description="Read-only Creality K1 Max telemetry",
    version="0.1.0",
    lifespan=lifespan
)


@app.get("/api/health")
async def health():
    return collector.health()


@app.get("/api/telemetry")
async def telemetry():
    return {
        "health": collector.health(),
        "telemetry": collector.latest,
    }


@app.get("/api/history")
async def history(
    seconds: int = Query(3600, ge=60, le=7776000),
    limit: int = Query(10000, ge=1, le=100000)
):
    return await asyncio.to_thread(
        database.history, seconds, limit
    )


@app.websocket("/ws/telemetry")
async def telemetry_ws(websocket: WebSocket):
    await websocket.accept()

    try:
        while True:
            await websocket.send_json({
                "health": collector.health(),
                "telemetry": collector.latest,
            })

            await asyncio.sleep(1)

    except WebSocketDisconnect:
        pass
