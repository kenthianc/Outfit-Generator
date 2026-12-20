import logging
import os
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Header, HTTPException

from .image_processing import process_clothing


router = APIRouter(prefix='/v1/wardrobe', tags=['wardrobe'])
logger = logging.getLogger(__name__)


def supabase_client(authorization: str | None) -> httpx.Client:
    if not authorization or not authorization.startswith('Bearer '):
        raise HTTPException(401, 'Sign in to access your wardrobe.')
    url = os.environ.get('SUPABASE_URL')
    key = os.environ.get('SUPABASE_PUBLISHABLE_KEY')
    if not url or not key:
        raise HTTPException(503, 'The wardrobe service is not configured.')
    return httpx.Client(base_url=url, headers={'apikey': key, 'Authorization': authorization}, timeout=30)


def patch_item(client: httpx.Client, item_id: UUID, values: dict, filters: dict | None = None) -> list:
    response = client.patch('/rest/v1/clothing_items', params={'id': f'eq.{item_id}', **(filters or {})}, json=values, headers={'Prefer': 'return=representation'})
    response.raise_for_status()
    return response.json()


@router.post('/{item_id}/process')
def process_item(item_id: UUID, authorization: str | None = Header(default=None)):
    with supabase_client(authorization) as client:
        user = client.get('/auth/v1/user')
        if user.status_code != 200:
            raise HTTPException(401, 'Your session has expired.')
        token = str(uuid4())
        now = datetime.now(timezone.utc)
        stale = (now - timedelta(minutes=5)).isoformat()
        try:
            claimed = patch_item(client, item_id, {'image_status': 'processing', 'processing_token': token, 'processing_started_at': now.isoformat(), 'processing_error': None}, {
                'user_id': f'eq.{user.json()["id"]}',
                'or': f'(image_status.in.(pending,failed),and(image_status.eq.ready,processing_error.not.is.null),and(image_status.eq.processing,processing_started_at.lt.{stale}))',
            })
        except httpx.HTTPError as error:
            logger.exception('Unable to claim image processing')
            raise HTTPException(502, 'Could not start processing. Try again.') from error
        if not claimed:
            raise HTTPException(409, 'This item could not be queued. If processing is running, retry after five minutes.')
        item = claimed[0]
        own_job = {'image_status': 'eq.processing', 'processing_token': f'eq.{token}'}
        try:
            original = client.get(f'/storage/v1/object/authenticated/wardrobe/{item["original_image_path"]}')
            original.raise_for_status()
            result = process_clothing(original.content)
            # Check the job is still current before uploading generated assets.
            current = client.get('/rest/v1/clothing_items', params={'id': f'eq.{item_id}', **own_job})
            current.raise_for_status()
            if not current.json():
                raise HTTPException(409, 'The item changed while processing.')
            for path, image in [(item['processed_image_path'], result['processed']), (item['thumbnail_path'], result['thumbnail'])]:
                upload = client.post(f'/storage/v1/object/wardrobe/{path}', content=image, headers={'Content-Type': 'image/png', 'x-upsert': 'true'})
                upload.raise_for_status()
            patch_item(client, item_id, {'category': result['category']}, {**own_job, 'category': 'eq.Uncategorized'})
            patch_item(client, item_id, {'color': result['color'], 'swatch': result['swatch']}, {**own_job, 'color': 'eq.'})
            completed = patch_item(client, item_id, {'image_status': 'ready', 'processing_token': None, 'processing_error': result['warning'], 'image_fingerprint': result['fingerprint']}, own_job)
            if not completed:
                raise HTTPException(409, 'The item changed while processing.')
            return completed[0]
        except HTTPException:
            raise
        except Exception as error:
            logger.exception('Clothing processing failed')
            message = str(error) if isinstance(error, ValueError) else 'Image processing failed. You can retry or edit the tags manually.'
            try:
                patch_item(client, item_id, {'image_status': 'failed', 'processing_token': None, 'processing_error': message}, own_job)
            except httpx.HTTPError:
                logger.exception('Unable to record processing failure')
            raise HTTPException(422, message) from error
