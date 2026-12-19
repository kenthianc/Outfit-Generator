import json
import logging
import os
import subprocess
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Lock
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, BackgroundTasks, Header, HTTPException
from pydantic import BaseModel, Field

from .wardrobe import supabase_client


router = APIRouter(prefix='/v1/try-on', tags=['virtual try-on'])
logger = logging.getLogger(__name__)
backend_dir = Path(__file__).resolve().parents[1]
model_lock = Lock()
categories = {'Tops': 'tops', 'Bottoms': 'bottoms', 'One-piece': 'one-pieces', 'Outerwear': 'tops', 'Formalwear': 'tops'}
JOB_TIMEOUT = 20 * 60


def model_paths():
    python = Path(os.getenv('VTON_PYTHON', str(backend_dir / 'local-data' / 'vton-venv' / 'Scripts' / 'python.exe')))
    weights = Path(os.getenv('VTON_WEIGHTS_DIR', str(backend_dir / 'local-data' / 'fashn-weights')))
    return python.resolve(), weights.resolve()


def model_ready():
    python, weights = model_paths()
    checkpoints = [weights / 'model.safetensors', weights / 'dwpose' / 'yolox_l.onnx', weights / 'dwpose' / 'dw-ll_ucoco_384.onnx']
    return os.getenv('VTON_ENABLED', '0') == '1' and python.is_file() and all(path.is_file() for path in checkpoints) and checkpoints[0].stat().st_size > 1_000_000_000


@router.get('/config')
def configuration():
    return {
        'available': model_ready(), 'provider': 'FASHN VTON 1.5 (local)', 'cost_per_preview': 0,
        'categories': list(categories), 'max_items': 3,
        'message': None if model_ready() else 'The local try-on model is not ready. The photo library is available while the model is being configured.',
    }


class TryOnRequest(BaseModel):
    id: UUID
    photo_id: UUID
    item_ids: list[UUID] = Field(min_length=1, max_length=3)
    outfit_id: UUID | None = None


def authenticated(client: httpx.Client):
    response = client.get('/auth/v1/user')
    if response.status_code != 200:
        raise HTTPException(401, 'Your session has expired. Sign in again.')
    return response.json()['id']


def read_job(client, job_id, filters=None):
    response = client.get('/rest/v1/try_on_results', params={'id': f'eq.{job_id}', **(filters or {})})
    response.raise_for_status()
    return next(iter(response.json()), None)


def patch_job(client, job_id, values, filters=None):
    response = client.patch('/rest/v1/try_on_results', params={'id': f'eq.{job_id}', **(filters or {})}, json=values, headers={'Prefer': 'return=representation'})
    response.raise_for_status()
    return next(iter(response.json()), None)


def claim_job(client, job_id, retry=False):
    token = str(uuid4())
    stale = (datetime.now(timezone.utc) - timedelta(seconds=JOB_TIMEOUT)).isoformat()
    filters = {'status': 'eq.queued', 'processing_token': 'is.null'}
    if retry:
        filters = {'or': f'(status.eq.failed,and(status.eq.queued,processing_token.is.null),and(status.in.(queued,processing),updated_at.lt.{stale}))'}
    claimed = patch_job(client, job_id, {'status': 'queued', 'processing_token': token, 'processing_error': None, 'completed_steps': 0}, filters)
    return token if claimed else None


def require_model():
    if not model_ready():
        raise HTTPException(503, 'The local try-on model is not configured or ready yet.')


@router.post('', status_code=202)
def create_try_on(request: TryOnRequest, background: BackgroundTasks, authorization: str | None = Header(default=None)):
    require_model()
    with supabase_client(authorization) as client:
        authenticated(client)
        response = client.post('/rest/v1/rpc/queue_try_on', json={
            'p_id': str(request.id), 'p_photo_id': str(request.photo_id),
            'p_item_ids': [str(item) for item in request.item_ids],
            'p_outfit_id': str(request.outfit_id) if request.outfit_id else None,
        })
        if not response.is_success:
            raise HTTPException(422, response.json().get('message', 'Unable to queue this try-on.'))
        token = claim_job(client, request.id)
        if token:
            background.add_task(run_job, str(request.id), token, authorization)
        return {'id': str(request.id)}


@router.post('/{job_id}/retry', status_code=202)
def retry_try_on(job_id: UUID, background: BackgroundTasks, authorization: str | None = Header(default=None)):
    require_model()
    with supabase_client(authorization) as client:
        authenticated(client)
        token = claim_job(client, job_id, retry=True)
        if not token:
            raise HTTPException(409, 'This preview cannot be retried yet. A running job can be retried after twenty minutes.')
        background.add_task(run_job, str(job_id), token, authorization)
        return {'id': str(job_id)}


def private_image(client, bucket, path):
    response = client.get(f'/storage/v1/object/authenticated/{bucket}/{path}')
    response.raise_for_status()
    return response.content


def run_job(job_id, token, authorization):
    current_filter = {'status': 'eq.processing', 'processing_token': f'eq.{token}'}
    with model_lock, supabase_client(authorization) as client:
        try:
            job = patch_job(client, job_id, {'status': 'processing'}, {'status': 'eq.queued', 'processing_token': f'eq.{token}'})
            if not job:
                return
            photo_response = client.get('/rest/v1/personal_photos', params={'id': f'eq.{job["personal_photo_id"]}', 'status': 'eq.ready'})
            photo_response.raise_for_status()
            photo = next(iter(photo_response.json()), None)
            if not photo:
                raise ValueError('The selected personal photo is no longer available.')
            wardrobe = client.get('/rest/v1/clothing_items', params={'id': f'in.({",".join(job["item_ids"])})', 'image_status': 'in.(ready,pending,processing,failed)'})
            wardrobe.raise_for_status()
            pieces = {item['id']: item for item in wardrobe.json()}
            if len(pieces) != len(job['item_ids']):
                raise ValueError('One or more selected clothing items are no longer available.')

            with tempfile.TemporaryDirectory(prefix='outfit-try-on-') as folder:
                directory = Path(folder)
                person_path = directory / 'person.jpg'
                person_path.write_bytes(private_image(client, 'personal-photos', photo['image_path']))
                garments = []
                for index, item_id in enumerate(job['item_ids']):
                    item = pieces[item_id]
                    category = categories.get(item['category'])
                    if not category:
                        raise ValueError('A garment category changed. Create a new preview.')
                    filename = directory / f'garment-{index}.png'
                    if item['image_status'] == 'ready':
                        filename.write_bytes(private_image(client, 'wardrobe', item['processed_image_path']))
                    else:
                        filename.write_bytes(private_image(client, 'wardrobe', item['original_image_path']))
                    garments.append({'path': str(filename), 'category': category})
                output = directory / 'result.jpg'
                progress = directory / 'progress.txt'
                manifest = directory / 'manifest.json'
                manifest.write_text(json.dumps({'person': str(person_path), 'garments': garments, 'output': str(output), 'progress': str(progress)}), encoding='utf-8')
                execute_model(client, job_id, current_filter, manifest, progress, directory)
                if not read_job(client, job_id, current_filter):
                    return
                upload = client.post(f'/storage/v1/object/try-on-results/{job["image_path"]}', content=output.read_bytes(), headers={'Content-Type': 'image/jpeg', 'x-upsert': 'true'})
                upload.raise_for_status()
                patch_job(client, job_id, {'status': 'ready', 'processing_token': None, 'completed_steps': len(garments), 'processing_error': None}, current_filter)
        except Exception as failure:
            logger.exception('Virtual try-on preview failed (%s)', job_id)
            message = str(failure) if isinstance(failure, ValueError) else 'Try-on generation failed. Retry the preview or choose a clearer photo.'
            try:
                patch_job(client, job_id, {'status': 'failed', 'processing_token': None, 'processing_error': message}, current_filter)
            except httpx.HTTPError:
                logger.exception('Unable to record try-on failure (%s)', job_id)


def execute_model(client, job_id, current_filter, manifest, progress, directory):
    python, weights = model_paths()
    command = [str(python), str(backend_dir / 'app' / 'vton_runner.py'), '--manifest', str(manifest), '--weights', str(weights),
               '--device', os.getenv('VTON_DEVICE', 'cuda'), '--height', os.getenv('VTON_HEIGHT', '864'),
               '--width', os.getenv('VTON_WIDTH', '576'), '--steps', os.getenv('VTON_STEPS', '30')]
    log_path = directory / 'inference.log'
    with log_path.open('wb') as log:
        process = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        start = time.monotonic()
        completed = 0
        try:
            while process.poll() is None:
                if time.monotonic() - start > JOB_TIMEOUT:
                    raise TimeoutError('Local try-on exceeded its time limit.')
                if not read_job(client, job_id, current_filter):
                    raise ValueError('This preview was cancelled.')
                if progress.is_file():
                    steps = int(progress.read_text(encoding='utf-8'))
                    if steps != completed:
                        completed = steps
                        patch_job(client, job_id, {'completed_steps': completed}, current_filter)
                time.sleep(4)
            if process.returncode:
                logger.error('Local model failed (%s): %s', job_id, log_path.read_text(encoding='utf-8', errors='replace')[-3000:])
                raise RuntimeError('Local try-on inference failed.')
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
