from hashlib import sha256
from io import BytesIO
from math import dist
import re

from PIL import Image, ImageOps


def fingerprint(original: bytes, thumbnail: Image.Image | None = None) -> dict:
    if thumbnail is None:
        with Image.open(BytesIO(original)) as image:
            if image.width * image.height > 30_000_000:
                raise ValueError('Image is too large to compare.')
            sample = ImageOps.exif_transpose(image).convert('RGBA')
        source = 'original'
    else:
        sample = thumbnail.convert('RGBA')
        source = 'cutout'
    canvas = Image.new('RGB', sample.size, 'white')
    canvas.paste(sample, mask=sample.getchannel('A'))
    pixels = list(canvas.convert('L').resize((9, 8), Image.Resampling.BILINEAR).getdata())
    bits = 0
    for row in range(8):
        for column in range(8):
            index = row * 9 + column
            bits = (bits << 1) | int(pixels[index] > pixels[index + 1])
    return {'sha256': sha256(original).hexdigest(), 'dhash': f'{bits:016x}', 'source': source, 'aspect': sample.width / sample.height}


def words(name):
    ignored = {'owned', 'wishlist', 'new', 'purchase', 'prospective', 'my', 'the', 'a'}
    return set(re.findall(r'\w+', name.casefold())) - ignored


def equal_text(left, right):
    return bool(left and right and left.strip().casefold() == right.strip().casefold())


def close_color(left, right):
    if equal_text(left.get('color'), right.get('color')):
        return True
    if not left.get('color') or not right.get('color'):
        return False
    try:
        rgb = lambda item: [int(item['swatch'][i:i + 2], 16) for i in (1, 3, 5)]
        return dist(rgb(left), rgb(right)) <= 45
    except (ValueError, TypeError, KeyError):
        return False


def metadata_similarity(product, item):
    if product['category'] != item['category']:
        return 0, []
    a, b = words(product['name']), words(item['name'])
    overlap = len(a & b) / len(a | b) if a | b else 0
    score = 45 * overlap
    reasons = []
    if overlap >= 0.5:
        reasons.append('Similar garment description')
    if close_color(product, item):
        score += 25
        reasons.append('Similar color')
    for field, weight in [('brand', 15), ('material', 10), ('size', 5)]:
        if equal_text(product.get(field), item.get(field)):
            score += weight
            reasons.append(f'Same {field}')
    return round(score), reasons


def potential_duplicate(product, item):
    score, reasons = metadata_similarity(product, item)
    left, right = product.get('image_fingerprint'), item.get('image_fingerprint')
    if isinstance(left, dict) and isinstance(right, dict):
        if left.get('sha256') and left.get('sha256') == right.get('sha256'):
            return 100, ['Same uploaded photo', *reasons]
        try:
            if (product['category'] == item['category'] and left['source'] == right['source']
                    and close_color(product, item)
                    and abs(left['aspect'] - right['aspect']) / max(left['aspect'], right['aspect']) <= 0.2):
                distance = (int(left['dhash'], 16) ^ int(right['dhash'], 16)).bit_count()
                if distance <= 5:
                    return max(score, 90 if distance <= 2 else 82), ['Similar photo shape and color', *reasons]
        except (KeyError, ValueError, TypeError, ZeroDivisionError):
            pass
    if score >= 60 and 'Similar garment description' in reasons:
        return score, reasons
    return None
