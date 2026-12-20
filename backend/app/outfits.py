from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from .outfit_engine import rank_outfits
from .wardrobe import supabase_client


router = APIRouter(prefix='/v1/outfits', tags=['outfits'])


class GenerateRequest(BaseModel):
    style: Literal['Casual', 'Smart casual', 'Minimalist', 'Streetwear', 'Old money', 'Formal', 'Business casual', 'Sporty'] | None = None
    occasion: Literal['Everyday', 'Dinner', 'Weekend', 'Work', 'Event'] | None = None
    prospective_id: UUID | None = None
    limit: int = Field(default=6, ge=1, le=8)
    exclude: list[str] = Field(default_factory=list, max_length=100)


@router.post('/generate')
def generate(request: GenerateRequest, authorization: str | None = Header(default=None)):
    items, profile, feedback = load_context(authorization, request.prospective_id)
    return rank_outfits(items, profile, request.style, request.occasion, request.limit, request.exclude, str(request.prospective_id) if request.prospective_id else None, feedback)


def load_context(authorization, prospective_id=None, shopping_details=False):
    fields = 'id,name,category,color,swatch,styles,occasions,image_status'
    if shopping_details:
        fields += ',brand,size,material,price,currency,image_fingerprint,original_image_path,thumbnail_path'
    with supabase_client(authorization) as client:
        try:
            user = client.get('/auth/v1/user')
            if user.status_code != 200:
                raise HTTPException(401, 'Your session has expired.')
            user_id = user.json()['id']
            profile_response = client.get('/rest/v1/profiles', params={'user_id': f'eq.{user_id}', 'select': 'preferred_styles,preferred_colors'})
            profile_response.raise_for_status()
            profile = next(iter(profile_response.json()), {})
            items = []
            offset = 0
            page_size = 200
            while True:
                response = client.get('/rest/v1/clothing_items', params={
                    'user_id': f'eq.{user_id}', 'ownership': 'eq.owned',
                    'image_status': 'in.(pending,processing,ready,failed)', 'category': 'neq.Uncategorized',
                    'select': fields,
                    'order': 'id', 'limit': page_size, 'offset': offset,
                })
                response.raise_for_status()
                page = response.json()
                items.extend(page)
                if len(page) < page_size:
                    break
                offset += page_size
            feedback = []
            for table, select, filters in (
                ('outfit_feedback', 'signature,item_ids,reaction', {}),
                ('outfits', 'signature', {'favorite': 'eq.true'}),
            ):
                offset = 0
                while True:
                    response = client.get(f'/rest/v1/{table}', params={
                        'user_id': f'eq.{user_id}', 'select': select, **filters,
                        'order': 'signature', 'limit': page_size, 'offset': offset,
                    })
                    response.raise_for_status()
                    page = response.json()
                    if table == 'outfits':
                        feedback.extend({'signature': row['signature'], 'item_ids': row['signature'].split(','), 'reaction': 'favorite'} for row in page)
                    else:
                        feedback.extend(page)
                    if len(page) < page_size:
                        break
                    offset += page_size
            if prospective_id:
                product = client.get('/rest/v1/clothing_items', params={
                    'id': f'eq.{prospective_id}', 'user_id': f'eq.{user_id}',
                    'ownership': 'eq.prospective', 'image_status': 'in.(pending,processing,ready,failed)',
                    'category': 'neq.Uncategorized',
                    'select': fields,
                })
                product.raise_for_status()
                if not product.json():
                    raise HTTPException(404, 'Wishlist item is unavailable or needs categorization.')
                items.extend(product.json())
        except httpx.HTTPError as failure:
            raise HTTPException(503, 'Unable to load your wardrobe. Try again.') from failure
        return items, profile, feedback
