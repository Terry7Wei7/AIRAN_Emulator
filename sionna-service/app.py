import asyncio
import logging
import time
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, HTTPException
from engine import SionnaEngine
from coverage import CoverageCalculator
from inspection import InspectionCalculator

engine = None
startup_error = None
coverage = None
inspection = None
lock = asyncio.Lock()
executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="sionna-rt")

@asynccontextmanager
async def lifespan(app):
    global engine, startup_error, coverage, inspection
    try:
        engine = await asyncio.get_running_loop().run_in_executor(executor, SionnaEngine)
        coverage = CoverageCalculator(engine)
        inspection = InspectionCalculator(engine)
    except Exception as error:
        startup_error = str(error)
        logging.exception('Sionna initialization failed')
    yield
    executor.shutdown(wait=True)

app = FastAPI(title='AIRAN Sionna RT', lifespan=lifespan)

@app.get('/health')
async def health():
    if engine is None:
        raise HTTPException(503, detail={'ready': False, 'error': startup_error})
    return {'ready': True, 'engine': 'sionna-rt', 'version': '2.0.1'}

@app.post('/propagate')
async def propagate(data: dict):
    if engine is None:
        raise HTTPException(503, detail='Sionna RT is unavailable; inspect service logs')
    async with lock:
        started = time.perf_counter()
        try:
            result = await asyncio.get_running_loop().run_in_executor(executor, engine.compute, data)
            result['elapsed_ms'] = round((time.perf_counter()-started)*1000, 2)
            return result
        except (KeyError, ValueError, TypeError) as error:
            raise HTTPException(422, detail=str(error)) from error
        except Exception as error:
            logging.exception('Ray tracing failed')
            raise HTTPException(503, detail='Ray tracing failed; inspect service logs') from error

@app.post('/coverage')
async def coverage_map(data: dict):
    if coverage is None:
        raise HTTPException(503, detail='Sionna RT is unavailable; inspect service logs')
    if lock.locked():
        raise HTTPException(429, detail='Sionna RT is busy; retry coverage later')
    async with lock:
        started = time.perf_counter()
        try:
            result = await asyncio.get_running_loop().run_in_executor(executor, coverage.compute, data)
            return {**result, 'elapsed_ms': round((time.perf_counter()-started)*1000, 2)}
        except (KeyError, ValueError, TypeError) as error:
            raise HTTPException(422, detail=str(error)) from error
        except Exception as error:
            logging.exception('Coverage tracing failed')
            raise HTTPException(503, detail='Coverage tracing failed; inspect service logs') from error

@app.post('/inspect')
async def inspect_ue(data: dict):
    if inspection is None:
        raise HTTPException(503, detail='Sionna RT is unavailable')
    if lock.locked():
        raise HTTPException(429, detail='Sionna RT busy; retry inspection later')
    async with lock:
        started = time.perf_counter()
        try:
            result = await asyncio.get_running_loop().run_in_executor(executor, inspection.compute, data)
            return {**result, 'elapsed_ms': round((time.perf_counter()-started)*1000, 2)}
        except (KeyError, ValueError, TypeError) as error:
            raise HTTPException(422, detail=str(error)) from error
        except Exception as error:
            logging.exception('UE inspection failed')
            raise HTTPException(503, detail='UE inspection failed; inspect service logs') from error
