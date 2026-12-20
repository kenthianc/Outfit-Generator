from colorsys import rgb_to_hsv
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from threading import Lock

import numpy as np
from PIL import Image, ImageOps
from rembg import new_session, remove

from .fashion_similarity import fingerprint


MODEL_LOCK = Lock()
CLIP_DIR = Path(__file__).resolve().parents[1] / 'local-data' / 'clip'
LABELS = {
    'Tops': 'a shirt, t-shirt, polo, blouse or sweater',
    'Bottoms': 'a pair of pants, jeans, shorts, trousers or a skirt',
    'Shoes': 'a pair of shoes, sneakers, loafers, sandals or boots',
    'Outerwear': 'a jacket, coat, hoodie or overcoat',
    'Accessories': 'a belt, watch, bag, hat, scarf or jewelry',
    'Formalwear': 'a formal suit, tuxedo or tailored blazer',
    'One-piece': 'a dress, jumpsuit or romper',
    'Uncategorized': 'an unrelated object or a scene with multiple garments',
}
PALETTE = {
    'Black': '#242424', 'White': '#F8F8F8', 'Ivory': '#EAE4D5',
    'Gray': '#888888', 'Charcoal': '#464646', 'Beige': '#C3AC8D',
    'Brown': '#805336', 'Tan': '#AE805D', 'Olive': '#686B40',
    'Green': '#3E8247', 'Navy': '#263651', 'Blue': '#3B72AD',
    'Light blue': '#A7C9E1', 'Red': '#B83E39', 'Burgundy': '#752D3E',
    'Pink': '#D78CA7', 'Purple': '#8060A0', 'Yellow': '#D9C04D',
    'Orange': '#DF8138', 'Teal': '#428989',
}


@lru_cache(maxsize=1)
def segmentation_session():
    return new_session('u2netp', providers=['CPUExecutionProvider'])


@lru_cache(maxsize=1)
def classifier():
    from huggingface_hub import hf_hub_download
    from onnxruntime import InferenceSession, SessionOptions
    from tokenizers import Tokenizer

    def model_file(path: str) -> str:
        local = CLIP_DIR / Path(path).name
        if local.is_file():
            return str(local)
        return hf_hub_download('Xenova/clip-vit-base-patch32', path)

    options = SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    vision = InferenceSession(model_file('onnx/vision_model_quantized.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
    language = InferenceSession(model_file('onnx/text_model_quantized.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
    tokenizer = Tokenizer.from_file(model_file('tokenizer.json'))
    tokenizer.enable_padding(length=77, pad_id=49407, pad_token='<|endoftext|>')
    tokenizer.enable_truncation(max_length=77)
    tokens = tokenizer.encode_batch([f'A product photo of {label}.' for label in LABELS.values()])
    inputs = {
        'input_ids': np.asarray([token.ids for token in tokens], dtype=np.int64),
        'attention_mask': np.asarray([token.attention_mask for token in tokens], dtype=np.int64),
    }
    text = language.run(['text_embeds'], {item.name: inputs[item.name] for item in language.get_inputs()})[0]
    text /= np.linalg.norm(text, axis=-1, keepdims=True)
    return vision, text


def classify(image: Image.Image) -> str:
    model, text = classifier()
    background = Image.new('RGB', image.size, (240, 240, 240))
    background.paste(image, mask=image.getchannel('A'))
    sample = ImageOps.contain(background, (224, 224), Image.Resampling.BICUBIC)
    canvas = Image.new('RGB', (224, 224), (240, 240, 240))
    canvas.paste(sample, ((224 - sample.width) // 2, (224 - sample.height) // 2))
    pixels = np.asarray(canvas, dtype=np.float32) / 255
    pixels = (pixels - np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)) / np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
    embeddings = model.run(['image_embeds'], {'pixel_values': pixels.transpose(2, 0, 1)[None]})[0]
    embeddings /= np.linalg.norm(embeddings, axis=-1, keepdims=True)
    return list(LABELS)[int(np.argmax(embeddings @ text.T))]


def dominant_color(image: Image.Image) -> tuple[str, str]:
    sample = ImageOps.contain(image, (192, 192))
    pixels = np.asarray(sample)
    foreground = pixels[pixels[:, :, 3] >= 180, :3]
    if not len(foreground):
        raise ValueError('The image did not contain a detectable clothing item.')
    quantized = (foreground // 32).astype(np.int32)
    bins, counts = np.unique(quantized, axis=0, return_counts=True)
    dominant = foreground[np.all(quantized == bins[counts.argmax()], axis=1)].mean(axis=0)
    def distance(value: str) -> float:
        rgb = np.array([int(value[i:i + 2], 16) for i in (1, 3, 5)])
        return float(np.linalg.norm(dominant - rgb))
    hue, saturation, brightness = rgb_to_hsv(*(dominant / 255))
    name = 'Olive' if 42 <= hue * 360 <= 95 and saturation >= 0.16 and 0.16 <= brightness <= 0.65 else min(PALETTE, key=lambda label: distance(PALETTE[label]))
    return name, '#' + ''.join(f'{int(component):02X}' for component in dominant)


def png_bytes(image: Image.Image) -> bytes:
    output = BytesIO()
    image.save(output, format='PNG', optimize=True)
    return output.getvalue()


def process_clothing(content: bytes) -> dict:
    with MODEL_LOCK:
        with Image.open(BytesIO(content)) as original:
            if original.width * original.height > 30_000_000:
                raise ValueError('Choose an image smaller than 30 megapixels.')
            image = ImageOps.exif_transpose(original).convert('RGB')
            image.thumbnail((1000, 1000))
        cutout = remove(image, session=segmentation_session()).convert('RGBA')
        bounds = cutout.getchannel('A').point(lambda value: 255 if value >= 96 else 0).getbbox()
        if not bounds:
            raise ValueError('No clothing foreground detected. Choose a clearer photo.')
        cutout = cutout.crop(bounds)
        color, swatch = dominant_color(cutout)
        category = 'Uncategorized'
        warning = None
        try:
            category = classify(cutout)
        except Exception:
            # Background removal and color recognition remain usable if classification is unavailable.
            warning = 'Category suggestion unavailable. Choose the category manually or retry.'
        thumbnail = cutout.copy()
        thumbnail.thumbnail((300, 300))
        return {'processed': png_bytes(cutout), 'thumbnail': png_bytes(thumbnail), 'category': category, 'color': color, 'swatch': swatch, 'warning': warning, 'fingerprint': fingerprint(content, thumbnail)}
