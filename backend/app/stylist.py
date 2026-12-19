from typing import Literal

from fastapi import APIRouter, Header
from pydantic import BaseModel

from .outfit_engine import harmony, rank_outfits
from .outfits import load_context


router = APIRouter(prefix='/v1/stylist', tags=['personal style assistant'])


class StylistRequest(BaseModel):
    style: Literal['Casual', 'Smart casual', 'Minimalist', 'Streetwear', 'Old money', 'Formal', 'Business casual', 'Sporty'] | None = None
    occasion: Literal['Everyday', 'Dinner', 'Weekend', 'Work', 'Event'] | None = None
    focus: Literal['outfits', 'colors'] = 'outfits'


@router.post('')
def advise(request: StylistRequest, authorization: str | None = Header(default=None)):
    items, profile, feedback = load_context(authorization)
    result = rank_outfits(items, profile, request.style, request.occasion, limit=8, feedback=feedback)
    looks = result['results']
    likes = sum(row['reaction'] == 'like' for row in feedback)
    dislikes = sum(row['reaction'] == 'dislike' for row in feedback)
    favorites = sum(row['reaction'] == 'favorite' for row in feedback)
    palettes = []
    seen = set()
    for look in looks:
        pieces = look['items']
        colors = {}
        for piece in pieces:
            color = piece['color'].strip()
            if color:
                colors.setdefault(color.lower(), {'name': color, 'swatch': piece['swatch']})
        key = tuple(sorted(colors))
        if len(key) < 2 or key in seen:
            continue
        seen.add(key)
        coordinated = all(harmony(a, b) >= 0.65 for a in pieces for b in pieces if a['id'] != b['id'])
        palettes.append({
            'colors': list(colors.values()),
            'outfit_signature': look['signature'],
            'description': 'A coordinated palette from your wardrobe.' if coordinated else 'A contrasting palette to experiment with.',
        })

    advice = []
    if looks:
        first = looks[0]
        advice.append(first['rationale'])
        if request.focus == 'colors':
            advice.append('Explore the palettes below. Each one comes from an outfit you can make with your own clothing.' if palettes else 'Add pieces in different colors or complete more color tags to discover additional palettes.')
        if likes or dislikes or favorites:
            advice.append('Your reactions and favorite outfits influence the ranking. Try another combination and give feedback to refine future suggestions.')
        else:
            advice.append('Like or dislike the looks below to help personalize future recommendations.')
    else:
        advice.append(result['message'] or 'Add more clothing to discover personalized looks.')
    return {
        'advice': advice, 'outfits': looks, 'palettes': palettes[:4],
        'preferred_styles': profile.get('preferred_styles', []),
        'preferred_colors': profile.get('preferred_colors', []),
        'likes': likes, 'dislikes': dislikes, 'favorites': favorites,
        'wardrobe_count': len(items),
    }
