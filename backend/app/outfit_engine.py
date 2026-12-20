from collections import Counter
from colorsys import rgb_to_hsv
from itertools import combinations, product


STYLES = ('Casual', 'Smart casual', 'Minimalist', 'Streetwear', 'Old money', 'Formal', 'Business casual', 'Sporty')
OCCASIONS = ('Everyday', 'Dinner', 'Weekend', 'Work', 'Event')
NEUTRALS = {'black', 'white', 'ivory', 'gray', 'grey', 'charcoal', 'beige', 'tan', 'brown', 'navy', 'cream', 'sand', 'olive'}
SLOT_LIMIT = 18


def normalized(values):
    return {str(value).strip().lower() for value in (values or []) if str(value).strip()}


def inferred_styles(item):
    name = item['name'].lower()
    category = item['category']
    if category == 'Formalwear' or any(word in name for word in ('tuxedo', 'blazer', 'dress shoe', 'oxford shoe')):
        return {'formal', 'business casual', 'smart casual', 'old money'}
    if any(word in name for word in ('sneaker', 'trainer', 'running', 'jogger', 'hoodie', 'track', 'gym')):
        return {'casual', 'streetwear', 'sporty', 'minimalist'}
    if any(word in name for word in ('tee', 't-shirt', 'jeans', 'denim', 'shorts')):
        return {'casual', 'streetwear', 'minimalist'}
    if any(word in name for word in ('linen', 'button-up', 'polo', 'trouser', 'chino', 'loafer')):
        return {'casual', 'smart casual', 'minimalist', 'old money', 'business casual'}
    return set()


def matches(item, style, occasion):
    if style:
        tags = normalized(item.get('styles')) or inferred_styles(item)
        if tags and style.lower() not in tags:
            return False
    if occasion:
        tags = normalized(item.get('occasions'))
        if tags and occasion.lower() not in tags:
            return False
    return True


def color_values(item):
    value = item.get('swatch', '#858585')
    try:
        return rgb_to_hsv(*(int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)))
    except (ValueError, TypeError):
        return 0, 0, 0.5


def neutral(item):
    _, saturation, brightness = color_values(item)
    return item.get('color', '').lower() in NEUTRALS or saturation < 0.16 or brightness < 0.14


def harmony(left, right):
    if neutral(left) or neutral(right):
        return 1.0
    left_hue, _, _ = color_values(left)
    right_hue, _, _ = color_values(right)
    distance = abs(left_hue - right_hue)
    distance = min(distance, 1 - distance)
    if distance <= 0.10:
        return 1.0
    if distance >= 0.38:
        return 0.8
    if distance <= 0.20:
        return 0.65
    return -0.4


def garment_score(item, style, occasion, profile):
    tags = normalized(item.get('styles'))
    occasions = normalized(item.get('occasions'))
    preferred_styles = normalized(profile.get('preferred_styles'))
    preferred_colors = normalized(profile.get('preferred_colors'))
    score = 0.5 if item.get('image_status') == 'ready' else 0
    if style and style.lower() in tags:
        score += 2.0
    elif style and style.lower() in inferred_styles(item):
        score += 0.8
    if occasion and occasion.lower() in occasions:
        score += 1.5
    if preferred_styles & (tags or inferred_styles(item)):
        score += 0.7
    if item.get('color', '').lower() in preferred_colors:
        score += 0.8
    return score


def outfit_signature(items):
    return ','.join(sorted(item['id'] for item in items))


def suit_set(item):
    name = item['name'].lower()
    return item['category'] == 'Formalwear' and any(word in name for word in ('suit', 'tuxedo')) and not any(word in name for word in ('jacket', 'blazer', 'trouser', 'pants'))


def feedback_weights(feedback):
    # Explicit reactions take precedence over favorites for the same composition.
    reactions = {row['signature']: row for row in feedback if row['reaction'] == 'favorite'}
    reactions.update((row['signature'], row) for row in feedback if row['reaction'] != 'favorite')
    totals = Counter()
    counts = Counter()
    exact = {}
    for signature, row in reactions.items():
        value = {'like': 1.0, 'dislike': -1.0, 'favorite': 0.5}[row['reaction']]
        exact[signature] = value * 2.0
        for item_id in row['item_ids']:
            totals[item_id] += value
            counts[item_id] += 1
    return {item_id: 1.5 * total / (counts[item_id] + 2) for item_id, total in totals.items()}, exact


def rank_outfits(items, profile, style=None, occasion=None, limit=6, exclude=(), required_id=None, feedback=(), summarize=False):
    eligible = [item for item in items if matches(item, style, occasion)]
    learned, exact = feedback_weights(feedback)
    scores = {item['id']: garment_score(item, style, occasion, profile) + learned.get(item['id'], 0) for item in eligible}
    def slot(category):
        return sorted((item for item in eligible if item['category'] == category), key=lambda item: (item['id'] != required_id, -scores[item['id']], item['id']))[:SLOT_LIMIT]

    tops, bottoms, one_piece = slot('Tops'), slot('Bottoms'), slot('One-piece')
    formalwear = slot('Formalwear')
    suits = [item for item in formalwear if suit_set(item)]
    layers = slot('Outerwear') + [item for item in formalwear if not suit_set(item)]
    shoes, accessories = slot('Shoes'), slot('Accessories')
    bases = [list(pair) for pair in product(tops, bottoms)] + [[item] for item in one_piece] + [list(pair) for pair in product(tops, suits)]
    if not bases:
        message = 'Add a top and bottom, a one-piece outfit, or a top and suit set to generate a look.'
        if style or occasion:
            message = 'There is no complete look matching these filters. Try a different style or occasion, or review your clothing tags.'
        result = {'results': [], 'has_more': False, 'message': message}
        if summarize:
            result['shopping_stats'] = {'candidate_count': 0, 'coordinated_count': 0, 'unknown_color_count': 0, 'compatible_item_ids': [], 'score': 0}
        return result

    def compatible_options(pieces, options, count):
        return sorted(options, key=lambda candidate: (candidate['id'] != required_id, -(scores[candidate['id']] + 1.5 * sum(harmony(candidate, item) for item in pieces) / len(pieces)), candidate['id']))[:count]

    def rank(pieces):
        pairs = list(combinations(pieces, 2))
        harmony_score = sum(harmony(a, b) for a, b in pairs) / len(pairs) if pairs else 0
        color_count = len({item.get('color', '').lower() for item in pieces if not neutral(item)})
        complete = any(item['category'] == 'Shoes' for item in pieces)
        return sum(scores[item['id']] for item in pieces) / len(pieces) + 2.2 * harmony_score + (1.5 if complete else 0) + min(len(pieces) - 1, 4) * 0.18 - max(0, color_count - 2) * 0.55

    candidates = {}
    excluded = set(exclude)
    for base in bases:
        shoes_options = compatible_options(base, shoes, 3) if shoes else [None]
        for shoe in shoes_options:
            foundation = [*base, shoe] if shoe else base
            layer_options = [None, *compatible_options(foundation, layers, 1)] if not any(suit_set(item) for item in foundation) else [None]
            for layer in layer_options:
                # Put layers before footwear so the visual order remains natural.
                dressed = [*base, *([layer] if layer else []), *([shoe] if shoe else [])]
                for accessory in [None, *compatible_options(dressed, accessories, 1)]:
                    pieces = dressed + ([accessory] if accessory else [])
                    signature = outfit_signature(pieces)
                    if required_id and (len(pieces) < 2 or not any(item['id'] == required_id for item in pieces)):
                        continue
                    if signature not in excluded:
                        candidates[signature] = (rank(pieces) + exact.get(signature, 0), pieces)

    stats = None
    if summarize:
        known_colors = [pieces for _, pieces in candidates.values() if all(item.get('color', '').strip() for item in pieces)]
        coordinated = [pieces for pieces in known_colors if all(harmony(a, b) >= 0.65 for a, b in combinations(pieces, 2))]
        compatible_ids = {item['id'] for pieces in coordinated for item in pieces if item['id'] != required_id}
        stats = {'candidate_count': len(candidates), 'coordinated_count': len(coordinated),
                 'unknown_color_count': len(candidates) - len(known_colors),
                 'compatible_item_ids': sorted(compatible_ids),
                 'score': round(100 * len(coordinated) / len(candidates)) if candidates else 0}

    selected = []
    while candidates and len(selected) < limit:
        # Prefer high scores while reducing repeated pairings in the same result page.
        def selection_key(signature):
            score, pieces = candidates[signature]
            ids = {item['id'] for item in pieces}
            overlap = max((len(ids & previous) / len(ids | previous) for _, _, previous in selected), default=0)
            return (-score + 1.1 * overlap, signature)
        signature = min(candidates, key=selection_key)
        _, pieces = candidates.pop(signature)
        selected.append((signature, pieces, {item['id'] for item in pieces}))

    result = {
        'results': [describe(signature, pieces, profile, style, occasion, learned, exact) for signature, pieces, _ in selected],
        'has_more': bool(candidates),
        'message': ('No compatible owned pieces form a complete look with this wishlist item. Try changing the filters or adding clothing.' if required_id else 'No more combinations match these filters.') if not selected else None,
    }
    if stats is not None:
        result['shopping_stats'] = stats
    return result


def describe(signature, pieces, profile, style, occasion, learned=None, exact=None):
    def choose_label(options, field, preferences=()):
        supported = Counter(value for item in pieces for value in (normalized(item.get(field)) or (inferred_styles(item) if field == 'styles' else set())))
        preferred = normalized(preferences)
        return max(options, key=lambda value: (supported[value.lower()], value.lower() in preferred))

    selected_style = style or choose_label(STYLES, 'styles', profile.get('preferred_styles'))
    selected_occasion = occasion or choose_label(OCCASIONS, 'occasions')
    colors = list(dict.fromkeys(item.get('color', '').strip() for item in pieces if item.get('color', '').strip()))
    palette = ' and '.join(colors) if len(colors) <= 2 else ', '.join(colors[:-1]) + ' and ' + colors[-1]
    name = f'{selected_style} · {" & ".join(colors[:2])}' if colors else f'{selected_style} outfit'
    pairs = list(combinations(pieces, 2))
    harmonious = all(harmony(a, b) >= 0.65 for a, b in pairs)
    rationale = f'{pieces[0]["name"]} anchors this look'
    if len(pieces) > 1:
        rationale += f', paired with {pieces[1]["name"]}'
    rationale += '.'
    if palette:
        rationale += f' The {palette} palette ' + ('keeps the pieces coordinated.' if harmonious else 'offers a more contrasting combination.')
    preferred_colors = normalized(profile.get('preferred_colors'))
    matching_colors = [color for color in colors if color.lower() in preferred_colors]
    if matching_colors:
        rationale += f' Includes your preferred {", ".join(matching_colors)} tones.'
    if style and any(style.lower() in normalized(item.get('styles')) for item in pieces):
        rationale += f' Includes clothing tagged {style.lower()}.'
    if exact and exact.get(signature, 0) > 0:
        rationale += ' You previously liked or favorited this combination.'
    elif learned and sum(learned.get(item['id'], 0) for item in pieces) > 0.3:
        rationale += ' Includes pieces from looks you responded positively to.'
    missing = [] if any(item['category'] == 'Shoes' for item in pieces) else ['Shoes']
    if missing:
        rationale += ' Add suitable shoes to complete this look.'
    return {
        'signature': signature, 'name': name[:120], 'style': selected_style, 'occasion': selected_occasion,
        'rationale': rationale[:2000], 'missing': missing,
        'items': [{key: item.get(key, '') for key in ('id', 'name', 'category', 'color', 'swatch')} for item in pieces],
    }
