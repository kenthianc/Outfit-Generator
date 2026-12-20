from decimal import Decimal
from io import BytesIO
from time import monotonic
from uuid import UUID

import httpx
from fastapi import APIRouter, Header
from PIL import Image
from pydantic import BaseModel

from .fashion_similarity import fingerprint, metadata_similarity, potential_duplicate
from .outfit_engine import rank_outfits
from .outfits import load_context
from .wardrobe import patch_item, supabase_client


router = APIRouter(prefix='/v1/shopping', tags=['shopping assistant'])
PHOTO_BACKFILL_LIMIT = 24
PHOTO_BACKFILL_SECONDS = 8


class CompareRequest(BaseModel):
    prospective_id: UUID


def ensure_fingerprint(client, item):
    if item.get('image_fingerprint'):
        return
    try:
        original = client.get(f'/storage/v1/object/authenticated/wardrobe/{item["original_image_path"]}')
        original.raise_for_status()
        thumbnail = None
        if item['image_status'] == 'ready':
            response = client.get(f'/storage/v1/object/authenticated/wardrobe/{item["thumbnail_path"]}')
            if response.is_success:
                with Image.open(BytesIO(response.content)) as image:
                    thumbnail = image.convert('RGBA')
        value = fingerprint(original.content, thumbnail)
        item['image_fingerprint'] = value
        # A processing job may finish while the comparison is reading the original.
        # Do not overwrite the more recent fingerprint in that case.
        if item['image_status'] != 'processing':
            patch_item(client, item['id'], {'image_fingerprint': value}, {
                'image_status': f'eq.{item["image_status"]}', 'image_fingerprint': 'is.null',
            })
    except (httpx.HTTPError, OSError, ValueError):
        # Metadata comparison still works when a photo cannot be read.
        return


@router.post('/compare')
def compare_purchase(request: CompareRequest, authorization: str | None = Header(default=None)):
    items, profile, feedback = load_context(authorization, request.prospective_id, shopping_details=True)
    product_id = str(request.prospective_id)
    product = next(item for item in items if item['id'] == product_id)
    owned = [item for item in items if item['id'] != product_id]
    same_category = [item for item in owned if item['category'] == product['category']]
    # Process previously uploaded photos lazily, prioritizing likely metadata matches.
    uncached = sorted((item for item in same_category if not item.get('image_fingerprint')),
                      key=lambda item: (-metadata_similarity(product, item)[0], item['id']))
    with supabase_client(authorization) as client:
        client.timeout = httpx.Timeout(5)
        deadline = monotonic() + PHOTO_BACKFILL_SECONDS
        ensure_fingerprint(client, product)
        for item in uncached[:PHOTO_BACKFILL_LIMIT]:
            if monotonic() >= deadline:
                break
            ensure_fingerprint(client, item)

    duplicates = []
    for item in owned:
        match = potential_duplicate(product, item)
        if match:
            score, reasons = match
            duplicates.append({'id': item['id'], 'name': item['name'], 'category': item['category'],
                               'color': item['color'], 'score': score, 'reasons': reasons})
    duplicates.sort(key=lambda match: (-match['score'], match['id']))

    ranked = rank_outfits(items, profile, required_id=product_id, limit=6, feedback=feedback, summarize=True)
    stats = ranked['shopping_stats']
    count = stats['coordinated_count']
    price = Decimal(str(product['price'])) if product['price'] is not None else None
    per_combination = str((price / count).quantize(Decimal('0.01'))) if price is not None and count else None
    if duplicates:
        advice = 'Review the similar owned pieces before purchasing. You may already have clothing that serves the same purpose.'
    elif count:
        advice = 'This item forms coordinated looks with your wardrobe. Review the combinations and decide whether they add variety.'
    else:
        advice = 'Your current wardrobe has limited coordinated combinations with this item. Check the matching pieces before purchasing.'
    checked = sum(bool(item.get('image_fingerprint')) and bool(product.get('image_fingerprint')) for item in same_category)
    return {
        'item_id': product_id, 'item_name': product['name'], 'currency': product['currency'],
        'price': str(price) if price is not None else None,
        'price_per_combination': per_combination, 'advice': advice,
        'stats': stats, 'duplicate_count': len(duplicates), 'duplicates': duplicates[:8],
        'photo_checked': checked, 'photo_candidates': len(same_category),
        'outfits': ranked['results'], 'message': ranked['message'],
    }
